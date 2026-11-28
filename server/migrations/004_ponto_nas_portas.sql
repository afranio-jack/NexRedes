-- 004 — identificação/local do ponto nas portas.
-- O painel da porta permite anotar a identificação e o local do ponto de rede
-- diretamente na porta (além do vínculo com pontos_rede). Esses campos são
-- texto livre e existiam no modelo antigo em jsonb; agora ficam em colunas.

ALTER TABLE switch_portas
  ADD COLUMN IF NOT EXISTS ponto_rede_identificacao text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ponto_rede_local text NOT NULL DEFAULT '';

ALTER TABLE patch_panel_portas
  ADD COLUMN IF NOT EXISTS ponto_rede_identificacao text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ponto_rede_local text NOT NULL DEFAULT '';

COMMENT ON COLUMN switch_portas.ponto_rede_identificacao IS
  'Identificação do ponto de rede anotada na porta (texto livre).';
COMMENT ON COLUMN switch_portas.ponto_rede_local IS
  'Local do ponto de rede anotado na porta (texto livre).';
COMMENT ON COLUMN patch_panel_portas.ponto_rede_identificacao IS
  'Identificação do ponto de rede anotada na porta (texto livre).';
COMMENT ON COLUMN patch_panel_portas.ponto_rede_local IS
  'Local do ponto de rede anotado na porta (texto livre).';
