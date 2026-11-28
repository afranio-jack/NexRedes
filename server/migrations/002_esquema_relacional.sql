-- 002 — esquema relacional do NexRedes.
-- Substitui as tabelas jsonb por tabelas normalizadas, com dono explícito
-- (usuario_id), chaves estrangeiras, CHECKs, índices e comentários.
-- Esta migração é ADITIVA: não remove nem renomeia as tabelas antigas.

-- ---------------------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION atualizar_atualizado_em()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.atualizado_em = now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION atualizar_atualizado_em() IS
  'Atualiza automaticamente a coluna atualizado_em antes de cada UPDATE.';

-- Impede dois equipamentos na mesma posição U, mesmo estando em tabelas
-- diferentes (switches e patch_panels).
CREATE OR REPLACE FUNCTION validar_posicao_rack()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  altura integer;
  conflito integer;
BEGIN
  SELECT altura_u INTO altura FROM racks WHERE id = NEW.rack_id;
  IF altura IS NULL THEN
    RAISE EXCEPTION 'Rack % não encontrado', NEW.rack_id;
  END IF;

  IF NEW.posicao_u < 1 OR NEW.posicao_u > altura THEN
    RAISE EXCEPTION 'Posição U% fora do rack (1 a U%)', NEW.posicao_u, altura;
  END IF;

  IF TG_TABLE_NAME = 'switches' THEN
    SELECT count(*) INTO conflito
      FROM patch_panels
     WHERE rack_id = NEW.rack_id AND posicao_u = NEW.posicao_u AND id <> NEW.id;
  ELSE
    SELECT count(*) INTO conflito
      FROM switches
     WHERE rack_id = NEW.rack_id AND posicao_u = NEW.posicao_u AND id <> NEW.id;
  END IF;

  IF conflito > 0 THEN
    RAISE EXCEPTION 'Já existe um equipamento na posição U% deste rack', NEW.posicao_u;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION validar_posicao_rack() IS
  'Valida a posição U e impede sobreposição entre switches e patch panels do mesmo rack.';

-- ---------------------------------------------------------------------------
-- Usuários, sessões e configurações
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  nome_usuario text NOT NULL,
  email text NOT NULL,
  senha_hash text NOT NULL,
  ultimo_login_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usuarios_nome_nao_vazio CHECK (btrim(nome) <> ''),
  CONSTRAINT usuarios_nome_usuario_formato CHECK (nome_usuario ~ '^[a-z0-9_.]{3,30}$'),
  CONSTRAINT usuarios_email_formato CHECK (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

CREATE UNIQUE INDEX IF NOT EXISTS usuarios_nome_usuario_lower_idx
  ON usuarios (lower(nome_usuario));
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_email_lower_idx
  ON usuarios (lower(email));

COMMENT ON TABLE usuarios IS
  'Contas do NexRedes. O nome de usuário é o login; o e-mail serve para recuperação de senha.';
COMMENT ON COLUMN usuarios.nome IS 'Nome de exibição da pessoa.';
COMMENT ON COLUMN usuarios.nome_usuario IS
  'Login único, sempre em minúsculas; letras, números, ponto e underline (3 a 30).';
COMMENT ON COLUMN usuarios.email IS 'E-mail único, comparado em minúsculas.';
COMMENT ON COLUMN usuarios.senha_hash IS
  'Hash bcrypt da senha. Nunca deve ser retornado pela API nem gravado em log.';
COMMENT ON COLUMN usuarios.ultimo_login_em IS 'Data/hora do último login bem-sucedido.';

CREATE TABLE IF NOT EXISTS sessoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expira_em timestamptz NOT NULL,
  ip inet,
  user_agent text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessoes_usuario_idx ON sessoes (usuario_id);
CREATE INDEX IF NOT EXISTS sessoes_expira_idx ON sessoes (expira_em);

COMMENT ON TABLE sessoes IS
  'Sessões ativas. O cookie do navegador guarda o token puro; aqui fica apenas o hash.';
COMMENT ON COLUMN sessoes.token_hash IS
  'SHA-256 do token aleatório entregue no cookie httpOnly.';
COMMENT ON COLUMN sessoes.expira_em IS 'Momento em que a sessão deixa de ser válida.';
COMMENT ON COLUMN sessoes.ip IS 'IP de origem da sessão (auditoria e rate limit).';
COMMENT ON COLUMN sessoes.user_agent IS 'Navegador/dispositivo que criou a sessão.';

CREATE TABLE IF NOT EXISTS configuracoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL UNIQUE REFERENCES usuarios (id) ON DELETE CASCADE,
  prefixo_etiqueta text NOT NULL DEFAULT 'CO-P',
  preferencias jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE configuracoes IS
  'Uma linha por usuário com as preferências do aplicativo (aparência, notificações, rede etc.).';
COMMENT ON COLUMN configuracoes.prefixo_etiqueta IS
  'Prefixo padrão das identificações de pontos (ex.: CO-P).';
COMMENT ON COLUMN configuracoes.preferencias IS
  'Demais preferências em JSON: organizacao, nomenclatura, etiquetas, rede, equipamentos, testes, notificacoes, aparencia e conta.';

-- ---------------------------------------------------------------------------
-- Salas, racks e equipamentos
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS salas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  nome text NOT NULL,
  identificacao text NOT NULL,
  tipo text NOT NULL DEFAULT 'Administrativo',
  cor text NOT NULL DEFAULT 'azul',
  icone text NOT NULL DEFAULT 'predio',
  responsavel text NOT NULL DEFAULT '',
  predio text NOT NULL DEFAULT '',
  andar text NOT NULL DEFAULT '',
  descricao_localizacao text NOT NULL DEFAULT '',
  quantidade_maquinas integer NOT NULL DEFAULT 0,
  tipos_maquinas text NOT NULL DEFAULT '',
  observacoes text NOT NULL DEFAULT '',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT salas_nome_nao_vazio CHECK (btrim(nome) <> ''),
  CONSTRAINT salas_identificacao_nao_vazia CHECK (btrim(identificacao) <> ''),
  CONSTRAINT salas_tipo_check CHECK (tipo IN (
    'Administrativo', 'Sala de aula', 'Laboratório',
    'Sala de hardware/CPD', 'Outro'
  )),
  CONSTRAINT salas_cor_check CHECK (cor IN ('azul', 'roxo', 'verde', 'laranja', 'vermelho')),
  CONSTRAINT salas_icone_check CHECK (icone IN (
    'predio', 'servidor', 'usuarios', 'equipe', 'financas', 'rede', 'casa', 'grafico'
  )),
  CONSTRAINT salas_quantidade_maquinas_check CHECK (quantidade_maquinas >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS salas_usuario_nome_lower_idx
  ON salas (usuario_id, lower(nome));
CREATE UNIQUE INDEX IF NOT EXISTS salas_usuario_identificacao_lower_idx
  ON salas (usuario_id, lower(identificacao));
CREATE INDEX IF NOT EXISTS salas_usuario_idx ON salas (usuario_id);

COMMENT ON TABLE salas IS
  'Salas/setores do usuário. O status é derivado das falhas, não é gravado.';
COMMENT ON COLUMN salas.identificacao IS 'Código único da sala dentro da conta (ex.: SALA-01).';
COMMENT ON COLUMN salas.tipo IS 'Finalidade da sala; valores fixos usados no formulário.';
COMMENT ON COLUMN salas.cor IS 'Identificador da cor do cartão (azul, roxo, verde, laranja, vermelho).';
COMMENT ON COLUMN salas.icone IS 'Identificador do ícone do cartão.';
COMMENT ON COLUMN salas.quantidade_maquinas IS 'Quantidade de máquinas cadastrada para a sala.';

CREATE TABLE IF NOT EXISTS racks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  sala_id uuid NOT NULL REFERENCES salas (id) ON DELETE CASCADE,
  nome text NOT NULL,
  altura_u integer NOT NULL,
  localizacao_na_sala text NOT NULL DEFAULT '',
  observacoes text NOT NULL DEFAULT '',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT racks_nome_nao_vazio CHECK (btrim(nome) <> ''),
  CONSTRAINT racks_altura_check CHECK (altura_u > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS racks_sala_nome_lower_idx
  ON racks (sala_id, lower(nome));
CREATE INDEX IF NOT EXISTS racks_sala_idx ON racks (sala_id);
CREATE INDEX IF NOT EXISTS racks_usuario_idx ON racks (usuario_id);

COMMENT ON TABLE racks IS 'Racks dentro de uma sala; cada rack tem altura em U.';
COMMENT ON COLUMN racks.altura_u IS 'Altura do rack em unidades U.';
COMMENT ON COLUMN racks.localizacao_na_sala IS 'Posição física do rack dentro da sala.';

CREATE TABLE IF NOT EXISTS switches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  rack_id uuid NOT NULL REFERENCES racks (id) ON DELETE CASCADE,
  nome text NOT NULL,
  marca text NOT NULL DEFAULT '',
  modelo text NOT NULL DEFAULT '',
  quantidade_portas integer NOT NULL,
  quantidade_uplinks integer NOT NULL DEFAULT 0,
  posicao_u integer NOT NULL,
  endereco_ip text NOT NULL DEFAULT '',
  observacoes text NOT NULL DEFAULT '',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT switches_nome_nao_vazio CHECK (btrim(nome) <> ''),
  CONSTRAINT switches_portas_check CHECK (quantidade_portas BETWEEN 1 AND 96),
  CONSTRAINT switches_uplinks_check CHECK (quantidade_uplinks BETWEEN 0 AND 4),
  CONSTRAINT switches_posicao_check CHECK (posicao_u > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS switches_rack_nome_lower_idx
  ON switches (rack_id, lower(nome));
CREATE UNIQUE INDEX IF NOT EXISTS switches_rack_posicao_idx
  ON switches (rack_id, posicao_u);
CREATE INDEX IF NOT EXISTS switches_rack_idx ON switches (rack_id);
CREATE INDEX IF NOT EXISTS switches_usuario_idx ON switches (usuario_id);

COMMENT ON TABLE switches IS 'Switches instalados em um rack.';
COMMENT ON COLUMN switches.quantidade_portas IS 'Portas comuns (não uplink), de 1 a 96.';
COMMENT ON COLUMN switches.quantidade_uplinks IS 'Portas de uplink/SFP, de 0 a 4.';
COMMENT ON COLUMN switches.posicao_u IS 'Posição do equipamento no rack, em U.';
COMMENT ON COLUMN switches.endereco_ip IS 'IP de gerência (opcional).';

CREATE TABLE IF NOT EXISTS patch_panels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  rack_id uuid NOT NULL REFERENCES racks (id) ON DELETE CASCADE,
  nome text NOT NULL,
  modelo text NOT NULL DEFAULT '',
  quantidade_portas integer NOT NULL DEFAULT 24,
  categoria_cabo text NOT NULL DEFAULT '',
  posicao_u integer NOT NULL,
  observacoes text NOT NULL DEFAULT '',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patch_panels_nome_nao_vazio CHECK (btrim(nome) <> ''),
  CONSTRAINT patch_panels_portas_check CHECK (quantidade_portas BETWEEN 1 AND 96),
  CONSTRAINT patch_panels_posicao_check CHECK (posicao_u > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS patch_panels_rack_nome_lower_idx
  ON patch_panels (rack_id, lower(nome));
CREATE UNIQUE INDEX IF NOT EXISTS patch_panels_rack_posicao_idx
  ON patch_panels (rack_id, posicao_u);
CREATE INDEX IF NOT EXISTS patch_panels_rack_idx ON patch_panels (rack_id);
CREATE INDEX IF NOT EXISTS patch_panels_usuario_idx ON patch_panels (usuario_id);

COMMENT ON TABLE patch_panels IS
  'Patch panels instalados em um rack. Cada porta possui lado frente e verso.';
COMMENT ON COLUMN patch_panels.quantidade_portas IS 'Quantidade de linhas (frente + verso = 2x este valor).';
COMMENT ON COLUMN patch_panels.categoria_cabo IS 'Categoria de cabo padrão do painel.';

-- ---------------------------------------------------------------------------
-- Falhas (usadas pelo status da sala e pelas portas)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS falhas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  sala_id uuid NOT NULL REFERENCES salas (id) ON DELETE CASCADE,
  alvo text NOT NULL,
  descricao text NOT NULL,
  data_identificacao date NOT NULL,
  gravidade text NOT NULL DEFAULT 'baixa',
  status text NOT NULL DEFAULT 'aberta',
  historico_manutencao jsonb NOT NULL DEFAULT '[]'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT falhas_alvo_nao_vazio CHECK (btrim(alvo) <> ''),
  CONSTRAINT falhas_descricao_nao_vazia CHECK (btrim(descricao) <> ''),
  CONSTRAINT falhas_gravidade_check CHECK (gravidade IN ('baixa', 'atencao', 'critica')),
  CONSTRAINT falhas_status_check CHECK (status IN ('aberta', 'em_andamento', 'resolvida'))
);

CREATE INDEX IF NOT EXISTS falhas_sala_idx ON falhas (sala_id);
CREATE INDEX IF NOT EXISTS falhas_usuario_idx ON falhas (usuario_id);
CREATE INDEX IF NOT EXISTS falhas_sala_status_idx ON falhas (sala_id, status);

COMMENT ON TABLE falhas IS
  'Falhas/manutenções de uma sala. O status da sala é derivado das falhas ativas.';
COMMENT ON COLUMN falhas.alvo IS 'Ponto, equipamento ou texto livre afetado.';
COMMENT ON COLUMN falhas.gravidade IS 'baixa, atencao ou critica.';
COMMENT ON COLUMN falhas.status IS 'aberta, em_andamento ou resolvida.';
COMMENT ON COLUMN falhas.historico_manutencao IS
  'Lista JSON de registros {id, data, texto} do histórico de manutenção.';

-- ---------------------------------------------------------------------------
-- Portas
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS switch_portas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  switch_id uuid NOT NULL REFERENCES switches (id) ON DELETE CASCADE,
  numero integer NOT NULL,
  tipo text NOT NULL DEFAULT 'normal',
  nome text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT 'ativa',
  dispositivo_tipo text NOT NULL DEFAULT '',
  dispositivo_nome text NOT NULL DEFAULT '',
  dispositivo_mac text NOT NULL DEFAULT '',
  dispositivo_ip text NOT NULL DEFAULT '',
  categoria_cabo text NOT NULL DEFAULT '',
  comprimento_m text NOT NULL DEFAULT '',
  velocidade text NOT NULL DEFAULT 'auto',
  poe text NOT NULL DEFAULT 'desligado',
  vlan_nativa text NOT NULL DEFAULT '',
  vlans_permitidas text NOT NULL DEFAULT '',
  uplink_ativo boolean NOT NULL DEFAULT false,
  uplink_destino text NOT NULL DEFAULT '',
  ultimo_teste text NOT NULL DEFAULT 'SEM_TESTE',
  data_ultimo_teste timestamptz,
  falha_id uuid REFERENCES falhas (id) ON DELETE SET NULL,
  observacao text NOT NULL DEFAULT '',
  historico jsonb NOT NULL DEFAULT '[]'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT switch_portas_numero_check CHECK (numero > 0),
  CONSTRAINT switch_portas_tipo_check CHECK (tipo IN ('normal', 'uplink')),
  CONSTRAINT switch_portas_estado_check CHECK (estado IN ('ativa', 'desativada', 'reservada')),
  CONSTRAINT switch_portas_dispositivo_check CHECK (dispositivo_tipo IN (
    '', 'computador', 'impressora', 'access_point', 'camera', 'telefone', 'outro'
  )),
  CONSTRAINT switch_portas_velocidade_check CHECK (velocidade IN (
    'auto', '10/100', '1gbps', '2.5gbps', '10gbps'
  )),
  CONSTRAINT switch_portas_poe_check CHECK (poe IN ('desligado', 'poe', 'poe+', 'poe++')),
  CONSTRAINT switch_portas_teste_check CHECK (ultimo_teste IN ('SEM_TESTE', 'PASS', 'FAIL'))
);

CREATE UNIQUE INDEX IF NOT EXISTS switch_portas_switch_numero_idx
  ON switch_portas (switch_id, numero);
CREATE INDEX IF NOT EXISTS switch_portas_switch_idx ON switch_portas (switch_id);
CREATE INDEX IF NOT EXISTS switch_portas_usuario_idx ON switch_portas (usuario_id);
CREATE INDEX IF NOT EXISTS switch_portas_falha_idx ON switch_portas (falha_id);

COMMENT ON TABLE switch_portas IS
  'Portas de um switch, incluindo uplinks/SFP. O estado visual (livre, em uso etc.) é calculado.';
COMMENT ON COLUMN switch_portas.tipo IS 'normal para portas comuns; uplink para SFP/uplink.';
COMMENT ON COLUMN switch_portas.estado IS
  'Estado do campo: ativa, desativada ou reservada. O estado visual é derivado.';
COMMENT ON COLUMN switch_portas.ultimo_teste IS
  'Resultado do último teste de certificação: SEM_TESTE, PASS ou FAIL.';
COMMENT ON COLUMN switch_portas.historico IS
  'Lista JSON de eventos da porta (mais recente primeiro, limitada pelo app).';
COMMENT ON COLUMN switch_portas.falha_id IS
  'Falha ativa vinculada à porta; ao excluir a falha, o vínculo é limpo.';

CREATE TABLE IF NOT EXISTS patch_panel_portas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  patch_panel_id uuid NOT NULL REFERENCES patch_panels (id) ON DELETE CASCADE,
  numero integer NOT NULL,
  lado text NOT NULL,
  nome text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT 'ativa',
  dispositivo_tipo text NOT NULL DEFAULT '',
  dispositivo_nome text NOT NULL DEFAULT '',
  dispositivo_mac text NOT NULL DEFAULT '',
  dispositivo_ip text NOT NULL DEFAULT '',
  switch_porta_id uuid REFERENCES switch_portas (id) ON DELETE SET NULL,
  categoria_cabo text NOT NULL DEFAULT '',
  comprimento_m text NOT NULL DEFAULT '',
  velocidade text NOT NULL DEFAULT 'auto',
  poe text NOT NULL DEFAULT 'desligado',
  vlan_nativa text NOT NULL DEFAULT '',
  vlans_permitidas text NOT NULL DEFAULT '',
  ultimo_teste text NOT NULL DEFAULT 'SEM_TESTE',
  data_ultimo_teste timestamptz,
  falha_id uuid REFERENCES falhas (id) ON DELETE SET NULL,
  observacao text NOT NULL DEFAULT '',
  historico jsonb NOT NULL DEFAULT '[]'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patch_panel_portas_numero_check CHECK (numero > 0),
  CONSTRAINT patch_panel_portas_lado_check CHECK (lado IN ('frente', 'verso')),
  CONSTRAINT patch_panel_portas_vinculo_frente_check CHECK (lado = 'frente' OR switch_porta_id IS NULL),
  CONSTRAINT patch_panel_portas_estado_check CHECK (estado IN ('ativa', 'desativada', 'reservada')),
  CONSTRAINT patch_panel_portas_dispositivo_check CHECK (dispositivo_tipo IN (
    '', 'computador', 'impressora', 'access_point', 'camera', 'telefone', 'outro'
  )),
  CONSTRAINT patch_panel_portas_velocidade_check CHECK (velocidade IN (
    'auto', '10/100', '1gbps', '2.5gbps', '10gbps'
  )),
  CONSTRAINT patch_panel_portas_poe_check CHECK (poe IN ('desligado', 'poe', 'poe+', 'poe++')),
  CONSTRAINT patch_panel_portas_teste_check CHECK (ultimo_teste IN ('SEM_TESTE', 'PASS', 'FAIL'))
);

CREATE UNIQUE INDEX IF NOT EXISTS patch_panel_portas_painel_lado_numero_idx
  ON patch_panel_portas (patch_panel_id, lado, numero);
CREATE UNIQUE INDEX IF NOT EXISTS patch_panel_portas_switch_porta_idx
  ON patch_panel_portas (switch_porta_id) WHERE switch_porta_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS patch_panel_portas_painel_idx
  ON patch_panel_portas (patch_panel_id);
CREATE INDEX IF NOT EXISTS patch_panel_portas_usuario_idx
  ON patch_panel_portas (usuario_id);
CREATE INDEX IF NOT EXISTS patch_panel_portas_falha_idx
  ON patch_panel_portas (falha_id);

COMMENT ON TABLE patch_panel_portas IS
  'Portas do patch panel. Frente liga ao switch; verso liga ao ponto de rede.';
COMMENT ON COLUMN patch_panel_portas.lado IS
  'frente (lado do switch) ou verso (lado do ponto de rede/cabo horizontal).';
COMMENT ON COLUMN patch_panel_portas.switch_porta_id IS
  'Vínculo da frente com uma porta de switch; único e apenas no lado frente.';
COMMENT ON COLUMN patch_panel_portas.estado IS
  'Estado do campo: ativa, desativada ou reservada. O estado visual é derivado.';

-- ---------------------------------------------------------------------------
-- Pontos, testes e modelos de etiqueta
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS pontos_rede (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  sala_id uuid NOT NULL REFERENCES salas (id) ON DELETE CASCADE,
  identificacao text NOT NULL,
  observacoes text NOT NULL DEFAULT '',
  categoria_cabo text NOT NULL DEFAULT '',
  patch_panel_porta_id uuid UNIQUE REFERENCES patch_panel_portas (id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pontos_rede_identificacao_nao_vazia CHECK (btrim(identificacao) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS pontos_rede_sala_identificacao_lower_idx
  ON pontos_rede (sala_id, lower(identificacao));
CREATE INDEX IF NOT EXISTS pontos_rede_sala_idx ON pontos_rede (sala_id);
CREATE INDEX IF NOT EXISTS pontos_rede_usuario_idx ON pontos_rede (usuario_id);
CREATE INDEX IF NOT EXISTS pontos_rede_patch_panel_porta_idx
  ON pontos_rede (patch_panel_porta_id);

COMMENT ON TABLE pontos_rede IS
  'Pontos de rede de uma sala. O vínculo com o switch é derivado da frente do patch panel.';
COMMENT ON COLUMN pontos_rede.identificacao IS 'Identificação única dentro da sala (ex.: CO-P01).';
COMMENT ON COLUMN pontos_rede.patch_panel_porta_id IS
  'Porta do verso do patch panel ligada a este ponto; única e opcional.';

CREATE TABLE IF NOT EXISTS testes_certificacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  ponto_rede_id uuid REFERENCES pontos_rede (id) ON DELETE SET NULL,
  sala_id uuid REFERENCES salas (id) ON DELETE SET NULL,
  ponto_identificacao text NOT NULL,
  sala_nome text NOT NULL DEFAULT '',
  categoria_cabo text NOT NULL DEFAULT '',
  resultado text NOT NULL,
  testado_em timestamptz NOT NULL DEFAULT now(),
  tecnico text NOT NULL DEFAULT '',
  norma text NOT NULL DEFAULT '',
  comprimento_m text NOT NULL DEFAULT '',
  mapa_fios text NOT NULL DEFAULT '',
  atenuacao text NOT NULL DEFAULT '',
  next text NOT NULL DEFAULT '',
  perda_retorno text NOT NULL DEFAULT '',
  motivo_falha text NOT NULL DEFAULT '',
  observacoes text NOT NULL DEFAULT '',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT testes_certificacao_resultado_check CHECK (resultado IN ('PASS', 'FAIL')),
  CONSTRAINT testes_certificacao_mapa_fios_check CHECK (mapa_fios IN ('', 'OK', 'Falha')),
  CONSTRAINT testes_certificacao_ponto_nao_vazio CHECK (btrim(ponto_identificacao) <> '')
);

CREATE INDEX IF NOT EXISTS testes_certificacao_ponto_idx
  ON testes_certificacao (ponto_rede_id);
CREATE INDEX IF NOT EXISTS testes_certificacao_usuario_idx
  ON testes_certificacao (usuario_id);
CREATE INDEX IF NOT EXISTS testes_certificacao_data_idx
  ON testes_certificacao (usuario_id, testado_em DESC);

COMMENT ON TABLE testes_certificacao IS
  'Histórico imutável de testes de certificação. Guarda snapshot do ponto e da sala.';
COMMENT ON COLUMN testes_certificacao.ponto_rede_id IS
  'Ponto testado; fica nulo se o ponto for excluído (o snapshot permanece).';
COMMENT ON COLUMN testes_certificacao.sala_id IS
  'Sala do teste; fica nula se a sala for excluída (o snapshot permanece).';
COMMENT ON COLUMN testes_certificacao.ponto_identificacao IS
  'Identificação do ponto no momento do teste (snapshot).';
COMMENT ON COLUMN testes_certificacao.sala_nome IS
  'Nome da sala no momento do teste (snapshot).';
COMMENT ON COLUMN testes_certificacao.resultado IS 'PASS ou FAIL.';

CREATE TABLE IF NOT EXISTS modelos_etiqueta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  nome text NOT NULL,
  largura_mm numeric(6, 1) NOT NULL,
  altura_mm numeric(6, 1) NOT NULL,
  configuracao jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT modelos_etiqueta_nome_nao_vazio CHECK (btrim(nome) <> ''),
  CONSTRAINT modelos_etiqueta_largura_check CHECK (largura_mm > 0),
  CONSTRAINT modelos_etiqueta_altura_check CHECK (altura_mm > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS modelos_etiqueta_usuario_nome_lower_idx
  ON modelos_etiqueta (usuario_id, lower(nome));
CREATE INDEX IF NOT EXISTS modelos_etiqueta_usuario_idx
  ON modelos_etiqueta (usuario_id);

COMMENT ON TABLE modelos_etiqueta IS
  'Modelos de etiqueta do gerador (dimensões em milímetros).';
COMMENT ON COLUMN modelos_etiqueta.largura_mm IS 'Largura da etiqueta em milímetros.';
COMMENT ON COLUMN modelos_etiqueta.altura_mm IS 'Altura da etiqueta em milímetros.';
COMMENT ON COLUMN modelos_etiqueta.configuracao IS
  'Configuração extra do modelo (conteúdo, fontes, margens) em JSON.';

-- ---------------------------------------------------------------------------
-- Triggers de atualizado_em
-- ---------------------------------------------------------------------------

DROP TRIGGER IF EXISTS usuarios_atualizado_em ON usuarios;
CREATE TRIGGER usuarios_atualizado_em BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS sessoes_atualizado_em ON sessoes;
CREATE TRIGGER sessoes_atualizado_em BEFORE UPDATE ON sessoes
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS configuracoes_atualizado_em ON configuracoes;
CREATE TRIGGER configuracoes_atualizado_em BEFORE UPDATE ON configuracoes
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS salas_atualizado_em ON salas;
CREATE TRIGGER salas_atualizado_em BEFORE UPDATE ON salas
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS racks_atualizado_em ON racks;
CREATE TRIGGER racks_atualizado_em BEFORE UPDATE ON racks
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS switches_atualizado_em ON switches;
CREATE TRIGGER switches_atualizado_em BEFORE UPDATE ON switches
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS patch_panels_atualizado_em ON patch_panels;
CREATE TRIGGER patch_panels_atualizado_em BEFORE UPDATE ON patch_panels
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS falhas_atualizado_em ON falhas;
CREATE TRIGGER falhas_atualizado_em BEFORE UPDATE ON falhas
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS switch_portas_atualizado_em ON switch_portas;
CREATE TRIGGER switch_portas_atualizado_em BEFORE UPDATE ON switch_portas
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS patch_panel_portas_atualizado_em ON patch_panel_portas;
CREATE TRIGGER patch_panel_portas_atualizado_em BEFORE UPDATE ON patch_panel_portas
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS pontos_rede_atualizado_em ON pontos_rede;
CREATE TRIGGER pontos_rede_atualizado_em BEFORE UPDATE ON pontos_rede
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS testes_certificacao_atualizado_em ON testes_certificacao;
CREATE TRIGGER testes_certificacao_atualizado_em BEFORE UPDATE ON testes_certificacao
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

DROP TRIGGER IF EXISTS modelos_etiqueta_atualizado_em ON modelos_etiqueta;
CREATE TRIGGER modelos_etiqueta_atualizado_em BEFORE UPDATE ON modelos_etiqueta
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();

-- ---------------------------------------------------------------------------
-- Triggers de posição no rack
-- ---------------------------------------------------------------------------

DROP TRIGGER IF EXISTS switches_validar_posicao ON switches;
CREATE TRIGGER switches_validar_posicao
  BEFORE INSERT OR UPDATE OF rack_id, posicao_u ON switches
  FOR EACH ROW EXECUTE FUNCTION validar_posicao_rack();

DROP TRIGGER IF EXISTS patch_panels_validar_posicao ON patch_panels;
CREATE TRIGGER patch_panels_validar_posicao
  BEFORE INSERT OR UPDATE OF rack_id, posicao_u ON patch_panels
  FOR EACH ROW EXECUTE FUNCTION validar_posicao_rack();

-- ---------------------------------------------------------------------------
-- Configuração inicial para usuários que já existirem
-- ---------------------------------------------------------------------------

INSERT INTO configuracoes (usuario_id, prefixo_etiqueta)
SELECT id, 'CO-P' FROM usuarios
ON CONFLICT (usuario_id) DO NOTHING;
