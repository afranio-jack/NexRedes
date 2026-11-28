-- 006 — padronização de restrições e documentação do esquema.
-- Adiciona CHECKs em sessoes/configuracoes e comentários em todas as colunas
-- que ainda não tinham descrição, gerados a partir do information_schema.
-- Não altera migrações anteriores nem a chave primária de migracoes.

-- Integridade das sessões: o token é sha256 em hexadecimal (64 caracteres),
-- o user_agent é limitado a 500 caracteres pela API e a sessão expira após o início.
ALTER TABLE sessoes
  ADD CONSTRAINT sessoes_expira_apos_criacao CHECK (expira_em > criado_em),
  ADD CONSTRAINT sessoes_atualizado_apos_criacao CHECK (atualizado_em >= criado_em),
  ADD CONSTRAINT sessoes_token_hash_formato CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT sessoes_user_agent_tamanho CHECK (length(user_agent) <= 500);

-- Preferências: prefixo curto e seguro; o JSON deve ser um objeto.
ALTER TABLE configuracoes
  ADD CONSTRAINT configuracoes_prefixo_formato CHECK (prefixo_etiqueta ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$'),
  ADD CONSTRAINT configuracoes_preferencias_objeto CHECK (jsonb_typeof(preferencias) = 'object'),
  ADD CONSTRAINT configuracoes_atualizado_apos_criacao CHECK (atualizado_em >= criado_em);

COMMENT ON TABLE migracoes IS 'Histórico de migrações já aplicadas; a chave é o nome do arquivo SQL.';

COMMENT ON COLUMN configuracoes.id IS 'Identificador único da linha de preferências do usuário.';
COMMENT ON COLUMN configuracoes.usuario_id IS 'Conta dona dessas preferências.';
COMMENT ON COLUMN configuracoes.criado_em IS 'Data e hora em que as preferências foram criadas.';
COMMENT ON COLUMN configuracoes.atualizado_em IS 'Data e hora da última alteração das preferências.';
COMMENT ON COLUMN equipamentos_sala.id IS 'Identificador único do equipamento da sala.';
COMMENT ON COLUMN equipamentos_sala.usuario_id IS 'Conta dona do equipamento.';
COMMENT ON COLUMN equipamentos_sala.sala_id IS 'Sala à qual o equipamento pertence.';
COMMENT ON COLUMN equipamentos_sala.nome IS 'Nome do equipamento exibido na listagem.';
COMMENT ON COLUMN equipamentos_sala.fabricante IS 'Fabricante do equipamento.';
COMMENT ON COLUMN equipamentos_sala.modelo IS 'Modelo do equipamento.';
COMMENT ON COLUMN equipamentos_sala.vlan IS 'VLAN associada ao equipamento.';
COMMENT ON COLUMN equipamentos_sala.criado_em IS 'Data e hora do cadastro do equipamento.';
COMMENT ON COLUMN equipamentos_sala.atualizado_em IS 'Data e hora da última alteração do equipamento.';
COMMENT ON COLUMN falhas.id IS 'Identificador único da falha registrada.';
COMMENT ON COLUMN falhas.usuario_id IS 'Conta dona do registro de falha.';
COMMENT ON COLUMN falhas.sala_id IS 'Sala onde a falha foi identificada.';
COMMENT ON COLUMN falhas.descricao IS 'Descrição do problema encontrado.';
COMMENT ON COLUMN falhas.data_identificacao IS 'Data em que o problema foi identificado.';
COMMENT ON COLUMN falhas.criado_em IS 'Data e hora do registro da falha.';
COMMENT ON COLUMN falhas.atualizado_em IS 'Data e hora da última alteração da falha.';
COMMENT ON COLUMN legado_nexredes_config.dono IS 'Identificação da conta dona no modelo antigo (jsonb).';
COMMENT ON COLUMN legado_nexredes_config.dados IS 'Preferências completas em JSON no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_config.criado_em IS 'Data de criação do registro no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_config.atualizado_em IS 'Data da última alteração no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_migracoes.versao IS 'Nome da migração registrada no controle antigo.';
COMMENT ON COLUMN legado_nexredes_migracoes.aplicada_em IS 'Data de aplicação registrada no controle antigo.';
COMMENT ON COLUMN legado_nexredes_modelos_etiqueta.dono IS 'Identificação da conta dona no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_modelos_etiqueta.id IS 'Identificador do modelo no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_modelos_etiqueta.dados IS 'Configuração completa do modelo em JSON no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_modelos_etiqueta.criado_em IS 'Data de criação do modelo no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_modelos_etiqueta.atualizado_em IS 'Data da última alteração no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_salas.dono IS 'Identificação da conta dona no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_salas.id IS 'Identificador da sala no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_salas.dados IS 'Dados completos da sala em JSON no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_salas.criado_em IS 'Data de criação da sala no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_salas.atualizado_em IS 'Data da última alteração no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_sessoes.token_hash IS 'Hash do token da sessão no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_sessoes.username IS 'Login associado à sessão antiga.';
COMMENT ON COLUMN legado_nexredes_sessoes.criado_em IS 'Data de criação da sessão antiga.';
COMMENT ON COLUMN legado_nexredes_sessoes.expira_em IS 'Data de expiração da sessão antiga.';
COMMENT ON COLUMN legado_nexredes_testes.dono IS 'Identificação da conta dona no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_testes.id IS 'Identificador do teste no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_testes.sala_id IS 'Identificador da sala no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_testes.dados IS 'Dados completos do teste em JSON no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_testes.criado_em IS 'Data de criação do teste no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_testes.atualizado_em IS 'Data da última alteração no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_usuarios.username IS 'Login da conta no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_usuarios.name IS 'Nome de exibição no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_usuarios.email IS 'E-mail da conta no modelo antigo.';
COMMENT ON COLUMN legado_nexredes_usuarios.password_hash IS 'Hash da senha no modelo antigo; não é usado pelo aplicativo atual.';
COMMENT ON COLUMN legado_nexredes_usuarios.criado_em IS 'Data de criação da conta no modelo antigo.';
COMMENT ON COLUMN migracoes.nome IS 'Nome do arquivo da migração aplicada. É a chave primária em text, exceção ao padrão uuid: o controle é um histórico imutável identificado pelo nome do arquivo, não uma entidade do negócio.';
COMMENT ON COLUMN migracoes.aplicada_em IS 'Data e hora em que a migração foi aplicada ao banco.';
COMMENT ON COLUMN modelos_etiqueta.id IS 'Identificador único do modelo de etiqueta.';
COMMENT ON COLUMN modelos_etiqueta.usuario_id IS 'Conta dona do modelo de etiqueta.';
COMMENT ON COLUMN modelos_etiqueta.nome IS 'Nome do modelo exibido ao usuário.';
COMMENT ON COLUMN modelos_etiqueta.criado_em IS 'Data e hora da criação do modelo.';
COMMENT ON COLUMN modelos_etiqueta.atualizado_em IS 'Data e hora da última alteração do modelo.';
COMMENT ON COLUMN patch_panel_portas.id IS 'Identificador único da porta do patch panel.';
COMMENT ON COLUMN patch_panel_portas.usuario_id IS 'Conta dona da porta do painel.';
COMMENT ON COLUMN patch_panel_portas.patch_panel_id IS 'Patch panel ao qual a porta pertence.';
COMMENT ON COLUMN patch_panel_portas.numero IS 'Número da porta no patch panel.';
COMMENT ON COLUMN patch_panel_portas.nome IS 'Nome/apelido dado à porta do painel.';
COMMENT ON COLUMN patch_panel_portas.dispositivo_tipo IS 'Tipo de equipamento ligado à porta do painel.';
COMMENT ON COLUMN patch_panel_portas.dispositivo_nome IS 'Nome do equipamento ligado à porta do painel.';
COMMENT ON COLUMN patch_panel_portas.dispositivo_mac IS 'Endereço MAC do equipamento ligado à porta.';
COMMENT ON COLUMN patch_panel_portas.dispositivo_ip IS 'Endereço IP do equipamento ligado à porta.';
COMMENT ON COLUMN patch_panel_portas.categoria_cabo IS 'Categoria do cabo ligado à porta do painel.';
COMMENT ON COLUMN patch_panel_portas.comprimento_m IS 'Comprimento do cabo em metros, em texto.';
COMMENT ON COLUMN patch_panel_portas.velocidade IS 'Velocidade configurada da porta do painel.';
COMMENT ON COLUMN patch_panel_portas.poe IS 'Estado do Power over Ethernet da porta do painel.';
COMMENT ON COLUMN patch_panel_portas.vlan_nativa IS 'VLAN nativa da porta do painel.';
COMMENT ON COLUMN patch_panel_portas.vlans_permitidas IS 'VLANs permitidas na porta do painel.';
COMMENT ON COLUMN patch_panel_portas.ultimo_teste IS 'Resultado do último teste de certificação da porta.';
COMMENT ON COLUMN patch_panel_portas.data_ultimo_teste IS 'Data e hora do último teste feito nesta porta.';
COMMENT ON COLUMN patch_panel_portas.falha_id IS 'Falha ativa vinculada à porta do painel; fica nula quando a falha é excluída.';
COMMENT ON COLUMN patch_panel_portas.observacao IS 'Observações sobre a porta do painel.';
COMMENT ON COLUMN patch_panel_portas.historico IS 'Lista em JSON de eventos da porta, do mais recente para o mais antigo.';
COMMENT ON COLUMN patch_panel_portas.criado_em IS 'Data e hora da criação da porta do painel.';
COMMENT ON COLUMN patch_panel_portas.atualizado_em IS 'Data e hora da última alteração da porta do painel.';
COMMENT ON COLUMN patch_panels.id IS 'Identificador único do patch panel.';
COMMENT ON COLUMN patch_panels.usuario_id IS 'Conta dona do patch panel.';
COMMENT ON COLUMN patch_panels.rack_id IS 'Rack onde o patch panel está instalado.';
COMMENT ON COLUMN patch_panels.nome IS 'Nome do patch panel dentro do rack.';
COMMENT ON COLUMN patch_panels.modelo IS 'Modelo do patch panel.';
COMMENT ON COLUMN patch_panels.posicao_u IS 'Posição do painel no rack, em unidades U.';
COMMENT ON COLUMN patch_panels.observacoes IS 'Observações sobre o patch panel.';
COMMENT ON COLUMN patch_panels.criado_em IS 'Data e hora do cadastro do patch panel.';
COMMENT ON COLUMN patch_panels.atualizado_em IS 'Data e hora da última alteração do patch panel.';
COMMENT ON COLUMN pontos_rede.id IS 'Identificador único do ponto de rede.';
COMMENT ON COLUMN pontos_rede.usuario_id IS 'Conta dona do ponto de rede.';
COMMENT ON COLUMN pontos_rede.sala_id IS 'Sala onde o ponto de rede está instalado.';
COMMENT ON COLUMN pontos_rede.observacoes IS 'Observações sobre o ponto de rede.';
COMMENT ON COLUMN pontos_rede.categoria_cabo IS 'Categoria do cabo do ponto de rede.';
COMMENT ON COLUMN pontos_rede.criado_em IS 'Data e hora do cadastro do ponto.';
COMMENT ON COLUMN pontos_rede.atualizado_em IS 'Data e hora da última alteração do ponto.';
COMMENT ON COLUMN racks.id IS 'Identificador único do rack.';
COMMENT ON COLUMN racks.usuario_id IS 'Conta dona do rack.';
COMMENT ON COLUMN racks.sala_id IS 'Sala onde o rack está instalado.';
COMMENT ON COLUMN racks.nome IS 'Nome do rack dentro da sala.';
COMMENT ON COLUMN racks.observacoes IS 'Observações sobre o rack.';
COMMENT ON COLUMN racks.criado_em IS 'Data e hora do cadastro do rack.';
COMMENT ON COLUMN racks.atualizado_em IS 'Data e hora da última alteração do rack.';
COMMENT ON COLUMN salas.id IS 'Identificador único da sala.';
COMMENT ON COLUMN salas.usuario_id IS 'Conta dona da sala.';
COMMENT ON COLUMN salas.nome IS 'Nome da sala exibido nos cartões e nas listas.';
COMMENT ON COLUMN salas.responsavel IS 'Pessoa responsável pela sala.';
COMMENT ON COLUMN salas.predio IS 'Prédio onde a sala fica.';
COMMENT ON COLUMN salas.andar IS 'Andar onde a sala fica.';
COMMENT ON COLUMN salas.descricao_localizacao IS 'Descrição livre da localização da sala.';
COMMENT ON COLUMN salas.tipos_maquinas IS 'Tipos de máquinas presentes na sala, em texto livre.';
COMMENT ON COLUMN salas.observacoes IS 'Observações gerais sobre a sala.';
COMMENT ON COLUMN salas.criado_em IS 'Data e hora do cadastro da sala.';
COMMENT ON COLUMN salas.atualizado_em IS 'Data e hora da última alteração da sala.';
COMMENT ON COLUMN sessoes.id IS 'Identificador único da sessão.';
COMMENT ON COLUMN sessoes.usuario_id IS 'Conta que iniciou a sessão.';
COMMENT ON COLUMN sessoes.criado_em IS 'Data e hora do início da sessão.';
COMMENT ON COLUMN sessoes.atualizado_em IS 'Data e hora da última alteração do registro da sessão.';
COMMENT ON COLUMN switch_portas.id IS 'Identificador único da porta do switch.';
COMMENT ON COLUMN switch_portas.usuario_id IS 'Conta dona da porta do switch.';
COMMENT ON COLUMN switch_portas.switch_id IS 'Switch ao qual a porta pertence.';
COMMENT ON COLUMN switch_portas.numero IS 'Número da porta no switch.';
COMMENT ON COLUMN switch_portas.nome IS 'Nome/apelido dado à porta.';
COMMENT ON COLUMN switch_portas.dispositivo_tipo IS 'Tipo de equipamento conectado à porta.';
COMMENT ON COLUMN switch_portas.dispositivo_nome IS 'Nome do equipamento conectado à porta.';
COMMENT ON COLUMN switch_portas.dispositivo_mac IS 'Endereço MAC do equipamento conectado à porta.';
COMMENT ON COLUMN switch_portas.dispositivo_ip IS 'Endereço IP do equipamento conectado à porta.';
COMMENT ON COLUMN switch_portas.categoria_cabo IS 'Categoria do cabo usado na porta.';
COMMENT ON COLUMN switch_portas.comprimento_m IS 'Comprimento do cabo em metros, em texto.';
COMMENT ON COLUMN switch_portas.velocidade IS 'Velocidade configurada da porta.';
COMMENT ON COLUMN switch_portas.poe IS 'Estado do Power over Ethernet da porta.';
COMMENT ON COLUMN switch_portas.vlan_nativa IS 'VLAN nativa da porta.';
COMMENT ON COLUMN switch_portas.vlans_permitidas IS 'VLANs permitidas na porta.';
COMMENT ON COLUMN switch_portas.uplink_ativo IS 'Indica se a porta é um uplink ativo.';
COMMENT ON COLUMN switch_portas.uplink_destino IS 'Destino do uplink da porta.';
COMMENT ON COLUMN switch_portas.data_ultimo_teste IS 'Data e hora do último teste feito nesta porta.';
COMMENT ON COLUMN switch_portas.observacao IS 'Observações sobre a porta.';
COMMENT ON COLUMN switch_portas.criado_em IS 'Data e hora da criação da porta.';
COMMENT ON COLUMN switch_portas.atualizado_em IS 'Data e hora da última alteração da porta.';
COMMENT ON COLUMN switches.id IS 'Identificador único do switch.';
COMMENT ON COLUMN switches.usuario_id IS 'Conta dona do switch.';
COMMENT ON COLUMN switches.rack_id IS 'Rack onde o switch está instalado.';
COMMENT ON COLUMN switches.nome IS 'Nome do switch dentro do rack.';
COMMENT ON COLUMN switches.marca IS 'Marca do switch.';
COMMENT ON COLUMN switches.modelo IS 'Modelo do switch.';
COMMENT ON COLUMN switches.observacoes IS 'Observações sobre o switch.';
COMMENT ON COLUMN switches.criado_em IS 'Data e hora do cadastro do switch.';
COMMENT ON COLUMN switches.atualizado_em IS 'Data e hora da última alteração do switch.';
COMMENT ON COLUMN testes_certificacao.id IS 'Identificador único do teste de certificação.';
COMMENT ON COLUMN testes_certificacao.usuario_id IS 'Conta que registrou o teste.';
COMMENT ON COLUMN testes_certificacao.categoria_cabo IS 'Categoria do cabo testado.';
COMMENT ON COLUMN testes_certificacao.testado_em IS 'Data e hora em que o teste foi feito.';
COMMENT ON COLUMN testes_certificacao.tecnico IS 'Técnico que executou o teste.';
COMMENT ON COLUMN testes_certificacao.norma IS 'Norma técnica usada como referência no teste.';
COMMENT ON COLUMN testes_certificacao.comprimento_m IS 'Comprimento do cabo testado, em metros, em texto.';
COMMENT ON COLUMN testes_certificacao.mapa_fios IS 'Resultado do mapa de fios: vazio, OK ou Falha.';
COMMENT ON COLUMN testes_certificacao.atenuacao IS 'Medição de atenuação do cabo.';
COMMENT ON COLUMN testes_certificacao.next IS 'Medição de NEXT (diafonia) do cabo.';
COMMENT ON COLUMN testes_certificacao.perda_retorno IS 'Medição de perda de retorno do cabo.';
COMMENT ON COLUMN testes_certificacao.motivo_falha IS 'Motivo registrado quando o teste falha.';
COMMENT ON COLUMN testes_certificacao.observacoes IS 'Observações sobre o teste.';
COMMENT ON COLUMN testes_certificacao.criado_em IS 'Data e hora do registro do teste no histórico.';
COMMENT ON COLUMN testes_certificacao.atualizado_em IS 'Data e hora da última alteração do registro do teste.';
COMMENT ON COLUMN usuarios.id IS 'Identificador único da conta.';
COMMENT ON COLUMN usuarios.criado_em IS 'Data e hora da criação da conta.';
COMMENT ON COLUMN usuarios.atualizado_em IS 'Data e hora da última alteração da conta.';
