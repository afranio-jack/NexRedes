-- 003 — complementos para preservar todo o comportamento atual do app.
-- Adiciona a tabela de equipamentos associados à sala (máquinas, roteadores,
-- servidores etc.), os campos extras usados pela tela Equipamentos e o
-- vínculo explícito do ponto de rede com a porta do switch.

CREATE TABLE IF NOT EXISTS equipamentos_sala (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  sala_id uuid NOT NULL REFERENCES salas (id) ON DELETE CASCADE,
  tipo text NOT NULL DEFAULT 'Outro',
  nome text NOT NULL,
  fabricante text NOT NULL DEFAULT '',
  modelo text NOT NULL DEFAULT '',
  numero_serie text NOT NULL DEFAULT '',
  ip text NOT NULL DEFAULT '',
  mac text NOT NULL DEFAULT '',
  vlan text NOT NULL DEFAULT '',
  data_aquisicao date,
  garantia date,
  observacao text NOT NULL DEFAULT '',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT equipamentos_sala_nome_nao_vazio CHECK (btrim(nome) <> ''),
  CONSTRAINT equipamentos_sala_tipo_check CHECK (tipo IN (
    'Máquina', 'Roteador', 'Access point', 'Servidor', 'Outro',
    'Switch', 'Patch panel', 'Rack'
  ))
);

CREATE INDEX IF NOT EXISTS equipamentos_sala_sala_idx
  ON equipamentos_sala (sala_id);
CREATE INDEX IF NOT EXISTS equipamentos_sala_usuario_idx
  ON equipamentos_sala (usuario_id);

COMMENT ON TABLE equipamentos_sala IS
  'Equipamentos associados à sala que não vivem em um rack (máquinas, roteadores, servidores, acess points etc.).';
COMMENT ON COLUMN equipamentos_sala.tipo IS
  'Tipo do equipamento; os valores de rack são aceitos apenas para compatibilidade.';
COMMENT ON COLUMN equipamentos_sala.numero_serie IS 'Número de série do equipamento.';
COMMENT ON COLUMN equipamentos_sala.ip IS 'Endereço IP do equipamento (texto livre para aceitar vazio).';
COMMENT ON COLUMN equipamentos_sala.mac IS 'Endereço MAC do equipamento.';
COMMENT ON COLUMN equipamentos_sala.data_aquisicao IS 'Data de aquisição do equipamento.';
COMMENT ON COLUMN equipamentos_sala.garantia IS 'Data de fim da garantia.';
COMMENT ON COLUMN equipamentos_sala.observacao IS 'Observações livres sobre o equipamento.';

-- Campos extras usados pela tela Equipamentos para switches e patch panels.
ALTER TABLE switches
  ADD COLUMN IF NOT EXISTS fabricante text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS numero_serie text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS mac text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS data_aquisicao date,
  ADD COLUMN IF NOT EXISTS garantia date;

ALTER TABLE patch_panels
  ADD COLUMN IF NOT EXISTS fabricante text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS numero_serie text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS mac text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS data_aquisicao date,
  ADD COLUMN IF NOT EXISTS garantia date;

COMMENT ON COLUMN switches.fabricante IS 'Fabricante do switch.';
COMMENT ON COLUMN switches.numero_serie IS 'Número de série do switch.';
COMMENT ON COLUMN switches.mac IS 'Endereço MAC do switch.';
COMMENT ON COLUMN switches.data_aquisicao IS 'Data de aquisição do switch.';
COMMENT ON COLUMN switches.garantia IS 'Data de fim da garantia do switch.';

COMMENT ON COLUMN patch_panels.fabricante IS 'Fabricante do patch panel.';
COMMENT ON COLUMN patch_panels.numero_serie IS 'Número de série do patch panel.';
COMMENT ON COLUMN patch_panels.mac IS 'Endereço MAC do patch panel.';
COMMENT ON COLUMN patch_panels.data_aquisicao IS 'Data de aquisição do patch panel.';
COMMENT ON COLUMN patch_panels.garantia IS 'Data de fim da garantia do patch panel.';

-- O ponto guarda explicitamente a porta do switch escolhida no formulário.
-- O vínculo físico frente do patch panel ↔ switch continua em
-- patch_panel_portas.switch_porta_id.
ALTER TABLE pontos_rede
  ADD COLUMN IF NOT EXISTS switch_porta_id uuid REFERENCES switch_portas (id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS pontos_rede_switch_porta_idx
  ON pontos_rede (switch_porta_id) WHERE switch_porta_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS pontos_rede_switch_porta_fk_idx
  ON pontos_rede (switch_porta_id);

COMMENT ON COLUMN pontos_rede.switch_porta_id IS
  'Porta do switch escolhida para o ponto; única e opcional.';

-- Trigger de atualizado_em para a nova tabela.
DROP TRIGGER IF EXISTS equipamentos_sala_atualizado_em ON equipamentos_sala;
CREATE TRIGGER equipamentos_sala_atualizado_em BEFORE UPDATE ON equipamentos_sala
  FOR EACH ROW EXECUTE FUNCTION atualizar_atualizado_em();
