# AGENTS.md — NexRedes

SPA React 18 + Vite 5, JS puro; sem TS, Tailwind, testes, lint, CI ou backend.
UI e textos de commit em pt-BR.

## Comandos

- `npm run dev` — dev server (verificação manual das telas).
- `npm run build` — produção; o script chama `node ./node_modules/vite/bin/vite.js build` de propósito, não "corrigir".
- `npm run preview` — serve o `dist/`.
- `npm run db:migrate` / `db:status` / `db:dry-run` — migrations do Neon. `npm run db:rollback` executa explicitamente um `.down.sql` de `server/migrations/rollback/` em transação; fazer backup antes.
- Não há lint/typecheck/testes: verificar com build + dev server.
- `.gitignore` cobre só `.env`; `node_modules/` e `dist/` continuam commitados (problema conhecido). Não rodar `npm install`/`npm update` sem necessidade; não commitar artefatos de build sem pedir.

## Git

- Branches em português (ex.: `Tela-de-Login`, `Tela-Controle-de-Redes`); padrão `main`. Commits curtos em pt-BR (ex.: `IA-2`).

## Entrypoints e navegação

- `src/main.jsx` monta `App`; `src/App.jsx` controla só o ciclo de auth (`login|signup|forgot|success`, logout/sessão), rota desconhecida (`NaoEncontrada`) e renderiza `Dashboard` quando autenticado.
- Existe mini-router sem biblioteca: `src/utils/rotas.js` (`analisarRota`, `navegar` com `pushState`/`popstate`); `Dashboard` deriva a vista da URL. Rotas: `/`, `/redes`|`/redes/pontos`[`/:id`], `/redes/testes`, `/redes/etiquetas`, `/equipamentos`, `/relatorios`, `/configuracoes`. Não instalar react-router.
- `Dashboard` detém `salaAbertaId`, `focoSala` (rack→equipamento→porta vindos de pontos/equipamentos) e `presetEtiquetas`; passa `onDadosAlterados` aos filhos para recarregar após mutações. `SalaDetalhe` guarda aba/rack/equipamento em estado interno (sem URL).
- Aparência: `config.aparencia` (tema/acento/fonte/densidade) é aplicada como classes/variáveis em `<html>`; `telaInicial` redireciona só no mount em `/` — depois a URL é soberana.

## Auth e isolamento por usuário

- `utils/storage.js`: usuários em `localStorage.nexredes_users`; username/email em minúsculas; senha em texto puro (demo intencional). `utils/sessao.js`: marcador em `sessionStorage.nexredes_sessao` (por aba), válido só se o usuário existir; `iniciarSessao`/`encerrarSessao` apenas em `App.jsx`.
- Dono SEMPRE derivado da sessão na camada de dados (`usuarioDaSessao`/`chaveDeUsuario`), nunca de parâmetro do front. Sem sessão: leitura vazia, gravação lança. Carimbo `usuario` é revalidado na leitura; filhos (racks, portas, pontos, falhas) herdam o dono da sala. Chaves legadas sem sufixo migram para o 1º usuário (`utils/migracao.js`). Não criar `user_id` em formulário nem chave global de dados.

## Camadas de dados (trocar backend = trocar só a camada)

- `utils/salas.js`: `nexredes_salas:<user>`, começa vazio; exporta `carregarSalas`/`salvarSalas` para as outras camadas. `editarSala` preserva `racks` e `pontos` — não incluí-los em `normalizarItens`.
- `utils/racks.js`: racks/equipamentos/portas aninhados em `sala.racks` (mesma chave das salas). Consultas são puras sobre a sala; mutações recarregam, aplicam e salvam de uma vez.
- `utils/pontos.js`: pontos em `sala.pontos`; ao salvar, marca portas do PP/switch e espelha o vínculo frente do PP ↔ porta do switch quando ambos os lados estão livres.
- `utils/testes.js`: `nexredes_testes:<user>`; histórico imutável (novo teste nunca sobrescreve, guarda snapshot do ponto/sala e sobrevive à exclusão do ponto).
- `utils/etiquetas.js`: `nexredes_modelos_etiqueta:<user>` + `nexredes_config:<user>`; `obterConfig` mescla o salvo sobre `CONFIG_PADRAO` — toda chave nova de config deve entrar no default.
- Status da sala é derivado de `calcularStatus(falhas)` (crítica ativa → crítico; qualquer ativa → atenção; senão operacional); nunca salvo ou digitado.
- Relatórios/exportação usam `utils/exportacao.js` (CSV/XLSX/JSON); importação de pontos, `utils/importacao.js`; backup/restore em Configurações → Dados.

## Módulos e convenções de UI

- `components/sala/`: `SalaModal` (6 seções), `SalaDetalhe` (abas Visão geral/Racks), `SalaVisaoGeral`, listas de pontos/equipamentos/falhas, `ConfirmDialog`, `Campo` (`CampoSelect` aceita strings ou `{valor,label,desabilitada}`; desabilitada aparece "(ocupada)"), `opcoes.js`.
- Cartão tracejado "Criar mais uma sala"/"Criar sua primeira sala" sempre por último; menu `⋮` com Editar/Excluir (exclusão pede confirmação). Busca: nome, código, prédio, nome de equipamento; ordenação `localeCompare(..., 'pt-BR')`.
- `components/rack/`: `ListaRacks`, `RackModal`, `RackDetalhe`/`RackVista`, `EquipamentoModal`, `FaixaPortas`, `LegendaPortas`, `ResumoPortas`, `FiltrosPortas`, `TabelaPortas`/`TabelaPortasPP`, `PainelPorta`, `PaginaSwitch`/`PaginaPatchPanel`, `Trilha`, `SeletorVinculo`, `opcoes.js`.
- `components/redes/` (Pontos/Testes/Etiquetas com URL própria), `components/equipamentos/`, `components/relatorios/`, `components/configuracoes/` (seções), `Notificacoes.jsx`, `Toast.jsx`.
- Ícones: SVG inline em `components/icons.jsx` — não instalar biblioteca de ícones.
- CSS por módulo, importado por quem usa: `App.css` (auth, vem de `main.jsx`), `Dashboard.css`, `Notificacoes.css`, `aparencia.css`, `sala/*.css`, `rack/rack.css`, `redes/redes.css`, `equipamentos/equipamentos.css`, `relatorios/relatorios.css`, `Toast.css`.

## Racks — regras que não são óbvias

- Modelo: Rack `{id,salaId,nome,alturaU,localizacao,observacoes,equipamentos}`; Equipamento `{id,rackId,tipo switch|patch_panel,nome,modelo,quantidadePortas,posicaoU,ipGerencia,categoriaCaboPadrao,observacoes,portas}` (1U fixo); Porta `{id,numero,lado frente|verso (PP: 2N registros),nome,estado,dispositivoConectado,pontoRede,vinculo{equipamentoId,portaId,lado},categoriaCabo,comprimentoM,velocidade,poe,vlanNativa,vlansPermitidas,ultimoTeste,falhaId,observacao}`. Cor/estado VISUAL nunca é salvo.
- `calcularEstadoPorta` (prioridade real): bloqueada > critica > atencao > livre > certificada > aguardando. Cores/ícones em `rack/opcoes.js` (`ESTADOS_PORTA`).
- Vínculos são bidirecionais e espelhados (`salvarPorta` desfaz o antigo dos dois lados e sincroniza categoria de cabo); dropdowns só oferecem portas livres.
- "Registrar falha nesta porta" cria em `sala.falhas` (alvo `EQUIP / porta N`) + `porta.falhaId`; resolver na aba Falhas normaliza a porta. Excluir equipamento/rack desfaz vínculos e remove falhas ATIVAS de porta (resolvidas ficam como histórico).
- Reduzir a quantidade de portas é bloqueado se houver dados acima do novo limite (`portaBloqueanteReducao`, validado em `validarEquipamento` apenas para `quantidadePortas`). Teclado: setas navegam na faixa (roving tabindex), Enter abre painel, Esc fecha painel/modais.

## Cores e logo

- Auth e dashboard têm acentos diferentes de propósito — não unificar. Auth: variáveis de `App.css` (`--primary: #4f46e5`, etc.); dashboard: azul `#2563eb` (foco), CTA roxo `#7c3aed`, badge `#ef4444`. Status da sala: `.st-ok` `#15803d`/`#ecfdf5`, `.st-warn` `#b45309`/`#fffbeb`, `.st-crit` `#b91c1c`/`#fef2f2`.
- Cor por sala: `room.color` (paleta `#2563EB`, `#7C3AED`, `#F59E0B`, `#EF4444`, `#16A34A`) aplicada em `--room-color` no `RoomCard`.
- Logo idêntico em auth/dashboard: `NetworkIcon` + "NexRedes", `#2563eb`, Poppins 800 20px, sem gradiente; fontes Inter (UI) e Poppins (logo) via `index.html`.
