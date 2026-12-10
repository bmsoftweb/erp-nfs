import React, { useCallback, useEffect, useState } from 'react';
import { CertificadoInfo, Painel, Prestador, StatusBanco, Usuario } from './types';
import * as api from './services/api';
import { ThemeMode, applyTheme, getInitialTheme } from './utils/theme';
import { lerSessao, limparSessao, salvarSessao } from './utils/session';
import { limparConfigListas } from './utils/configListas';
import { MENU, Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { LoginView } from './components/LoginView';
import { Dashboard } from './components/Dashboard';
import { NotasView } from './components/NotasView';
import { ConfiguracoesView } from './components/ConfiguracoesView';
import { LogView } from './components/LogView';
import { TabelasView } from './components/TabelasView';

const SUBTITULOS: Record<string, string> = {
  painel: 'Indicadores da emissão, certificado e últimas falhas',
  notas: 'Emissão, consulta, DANFSe e cancelamento de NFS-e no Padrão Nacional',
  tabelas: 'Códigos de tributação nacional e municipal e NBS, baixados da fonte oficial',
  configuracoes: 'Certificado, prestador, ambiente e padrões da emissão',
  log: 'Histórico de comunicação com a Sefin Nacional',
};

/**
 * Link vindo de outro app (erp-vendas: menu "NFS-e"): #sso=<token de 5 min>.
 * O token vira uma sessão normal, a tela abre em Notas e o hash sai da barra de endereço na hora.
 */
function lerLink() {
  const h = new URLSearchParams(window.location.hash.slice(1));
  const sso = h.get('sso');
  if (sso) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  // Do BM-Master (/api/entrar): &tela=<aba do menu> (card de tela do organograma)
  const tela = h.get('tela');
  // Só grava quando veio (o React pode chamar duas vezes, e na segunda o hash já saiu da barra)
  if (tela && tela in SUBTITULOS) telaPedida = tela;
  return sso;
}
let telaPedida: string | null = null;

export default function App() {
  const [sso] = useState(lerLink);
  // ---------------------------------------------------------------
  // Tema
  // ---------------------------------------------------------------
  const [tema, setTema] = useState<ThemeMode>(() => getInitialTheme());
  useEffect(() => { applyTheme(tema); }, [tema]);
  const alternarTema = useCallback(() => setTema((t) => (t === 'dark' ? 'light' : 'dark')), []);

  // ---------------------------------------------------------------
  // Sessão
  // ---------------------------------------------------------------
  const [sessaoSalva] = useState(() => {
    const salva = lerSessao();
    // O token precisa estar no cliente HTTP antes das primeiras chamadas do painel
    api.definirToken(salva.token);
    return salva;
  });
  const [usuario, setUsuario] = useState<Usuario | null>(sessaoSalva.usuario);
  const [prestador, setPrestador] = useState<Prestador | null>(sessaoSalva.empresa);
  /** Motivo mostrado na tela de login quando a sessão expira ou é revogada */
  const [avisoLogin, setAvisoLogin] = useState<string | null>(null);
  const [entrandoPorLink, setEntrandoPorLink] = useState(!!sso);

  // ---------------------------------------------------------------
  // Estado geral
  // ---------------------------------------------------------------
  // Aberto pelo erp-vendas: começa direto em Notas
  const [abaAtiva, setAbaAtiva] = useState(telaPedida ?? (sso ? 'notas' : 'painel'));
  const [menuMobile, setMenuMobile] = useState(false);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [statusBanco, setStatusBanco] = useState<StatusBanco | null>(null);
  const [certificado, setCertificado] = useState<CertificadoInfo | null>(null);
  const [ambiente, setAmbiente] = useState(2);

  const recarregar = useCallback(async () => {
    if (!prestador) return;

    api.buscarStatusBanco().then(setStatusBanco).catch(() => setStatusBanco(null));
    api.buscarPainel().then(setPainel).catch(() => setPainel(null));

    try {
      const dados = await api.buscarConfig();
      setCertificado(dados.certificado);
      setAmbiente(dados.config.webservice.ambiente);
      setPrestador((atual) => (atual ? { ...atual, ...dados.prestador } : atual));
    } catch {
      // Banco sem as tabelas ou sessão inválida: o painel mostra o aviso
    }
  }, [prestador?.id]);

  useEffect(() => { recarregar(); }, [recarregar]);

  const sair = useCallback(() => {
    setUsuario(null);
    setPrestador(null);
    setPainel(null);
    setCertificado(null);
    setAbaAtiva('painel');
    api.definirToken(null);
    // As preferências das grades são do usuário que saiu
    limparConfigListas();
    limparSessao();
  }, []);

  // Token vencido (12 h) ou acesso revogado: o servidor responde 401 e volta ao login
  useEffect(() => {
    api.aoExpirarSessao((mensagem) => {
      sair();
      setAvisoLogin(mensagem);
    });
  }, [sair]);

  // Entrada pelo link do erp-vendas: troca o token curto por uma sessão (fica só nesta aba)
  useEffect(() => {
    if (!sso) return;
    api.definirToken(sso);
    api.renovarSessao()
      .then((r) => {
        api.definirToken(r.token);
        limparConfigListas();
        salvarSessao(r.usuario, r.empresa, r.token, false);
        setUsuario(r.usuario);
        setPrestador(r.empresa);
      })
      .catch((e) => {
        // Link vencido ou usuário sem acesso: segue a sessão salva, se houver
        api.definirToken(sessaoSalva.token);
        setAvisoLogin(e.message);
      })
      .finally(() => setEntrandoPorLink(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (entrandoPorLink) {
    return <div className="h-screen flex items-center justify-center text-sm text-stone-500 bg-stone-100/70 dark:bg-stone-950">Entrando…</div>;
  }

  if (!usuario || !prestador) {
    return (
      <LoginView
        tema={tema}
        onAlternarTema={alternarTema}
        avisoInicial={avisoLogin}
        onEntrou={(novoUsuario, novaEmpresa, token, lembrar) => {
          api.definirToken(token);
          setUsuario(novoUsuario);
          setPrestador(novaEmpresa);
          salvarSessao(novoUsuario, novaEmpresa, token, lembrar);
          setAvisoLogin(null);
          setAbaAtiva('painel');
        }}
      />
    );
  }

  // Menu do perfil do operador (Master): opção não liberada some; aba não liberada cai na primeira liberada
  const opcoes = painel?.opcoes ?? null;
  const menuLiberado = opcoes ? MENU.filter((m) => opcoes.includes('/' + m.id)) : MENU;
  const aba = menuLiberado.some((m) => m.id === abaAtiva) ? abaAtiva : (menuLiberado[0]?.id ?? '');

  const item = MENU.find((m) => m.id === aba);
  const contagens: Record<string, number> = { notas: painel?.contagens?.notas ?? 0 };

  return (
    <div className="h-screen overflow-hidden bg-stone-100/70 dark:bg-stone-950 text-stone-900 dark:text-stone-100
      flex font-sans antialiased selection:bg-blue-600 selection:text-white">
      <Sidebar
        abaAtiva={aba}
        onTrocarAba={setAbaAtiva}
        menu={menuLiberado}
        contagens={contagens}
        usuario={usuario}
        razaoSocial={prestador.nome_fantasia || prestador.razao_social}
        onSair={sair}
        abertaNoMobile={menuMobile}
        onFecharMobile={() => setMenuMobile(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <Header
          titulo={item?.rotulo || 'BMNFs'}
          subtitulo={SUBTITULOS[aba]}
          prestador={prestador}
          certificado={certificado}
          statusBanco={statusBanco}
          ambiente={ambiente}
          tema={tema}
          onAlternarTema={alternarTema}
          onAtualizar={recarregar}
          onAbrirMenuMobile={() => setMenuMobile(true)}
        />

        {aba === '' ? (
          <main className="flex-1 flex items-center justify-center text-sm text-stone-500 bg-white dark:bg-stone-900">
            Nenhuma opção deste módulo liberada para o seu perfil.
          </main>
        ) : aba === 'painel' ? (
          // O painel é o único com margem e cartões
          <main className="flex-1 overflow-y-auto min-h-0">
            <div className="px-4 sm:px-6 py-5">
              <Dashboard painel={painel} statusBanco={statusBanco} onNavegar={setAbaAtiva} />
            </div>
          </main>
        ) : (
          // As demais telas seguem o b2b admin: ocupam toda a área útil, chapadas, sem margem
          <main className="flex-1 flex flex-col overflow-y-auto min-h-0 bg-white dark:bg-stone-900">
            {aba === 'notas' && <NotasView ambiente={ambiente} onMudou={recarregar} />}
            {aba === 'configuracoes' && <ConfiguracoesView onSalvou={recarregar} />}
            {aba === 'tabelas' && <TabelasView />}
            {aba === 'log' && <LogView />}
          </main>
        )}
      </div>
    </div>
  );
}
