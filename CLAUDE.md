# erp-nfs

- Perfil do Master (`sys_perfis.acessos`, só para `nivel = 'user'`): `server/perfilOpcoes.ts` (sigla NFS) devolve as opções do menu liberadas (chaves do `TELAS_MODULOS.NFS` do Master, ex.: `/painel`; null = todas). O front recebe `opcoes` em `/api/painel`, esconde as opções não liberadas do menu e abre na primeira liberada. Só menu e tela inicial: as APIs de emissão não mudam.
