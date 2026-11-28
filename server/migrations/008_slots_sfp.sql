-- Slots SFP são slots padronizados e removíveis, não "portas de uplink".
-- Nenhuma tabela existente é recriada: a coluna de quantidade é renomeada
-- (preservando os valores) e as portas antigas são convertidas/completadas.

-- 1. Quantidade de slots do switch: 0, 2, 4, 6 ou 8 (legados 1 e 3 seguem válidos
--    até o usuário editar o equipamento; a tela só oferece as opções pares).
ALTER TABLE switches DROP CONSTRAINT IF EXISTS switches_uplinks_check;
ALTER TABLE switches RENAME COLUMN quantidade_uplinks TO quantidade_slots_sfp;
ALTER TABLE switches ADD CONSTRAINT switches_slots_sfp_check
  CHECK (quantidade_slots_sfp BETWEEN 0 AND 8);
COMMENT ON COLUMN switches.quantidade_slots_sfp IS
  'Quantidade de slots SFP removíveis (0, 2, 4, 6 ou 8). Numeração independente das portas RJ45.';
COMMENT ON COLUMN switches.quantidade_portas IS
  'Quantidade de portas RJ45 comuns, de 1 a 96.';

-- 2. Colunas do slot/módulo na porta do switch. `velocidade` (já existente)
--    continua sendo a velocidade da porta RJ45; o módulo tem coluna própria.
ALTER TABLE switch_portas
  ADD COLUMN IF NOT EXISTS padrao_slot text NOT NULL DEFAULT 'sfp',
  ADD COLUMN IF NOT EXISTS modulo_estado text NOT NULL DEFAULT 'vazio',
  ADD COLUMN IF NOT EXISTS modulo_tipo text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS modulo_velocidade text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS modulo_conector text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS modulo_alcance text NOT NULL DEFAULT '';

-- 3. Portas de uplink/SFP antigas viram slots SFP. Vínculos já gravados
--    (patch panel, pontos de rede, destino) são mantidos: nenhuma coluna de
--    vínculo é alterada. O módulo recebe valores mínimos coerentes quando há
--    vínculo, para não perder o registro.
ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_tipo_check;
UPDATE switch_portas SET tipo = 'sfp' WHERE tipo = 'uplink';
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_tipo_check
  CHECK (tipo IN ('normal', 'sfp'));

WITH ligadas AS (
  SELECT p.id,
    (p.uplink_ativo
      OR btrim(p.uplink_destino) <> ''
      OR btrim(p.ponto_rede_identificacao) <> ''
      OR EXISTS (SELECT 1 FROM patch_panel_portas pp WHERE pp.switch_porta_id = p.id)
      OR EXISTS (SELECT 1 FROM pontos_rede pr WHERE pr.switch_porta_id = p.id)
    ) AS tem_vinculo
  FROM switch_portas p
  WHERE p.tipo = 'sfp'
)
UPDATE switch_portas p
SET
  padrao_slot = 'sfp',
  modulo_estado = CASE WHEN l.tem_vinculo THEN 'com_modulo' ELSE 'vazio' END,
  modulo_tipo = CASE WHEN l.tem_vinculo THEN 'cobre_rj45' ELSE '' END,
  modulo_velocidade = CASE WHEN l.tem_vinculo THEN '1gbps' ELSE '' END
FROM ligadas l
WHERE p.id = l.id;

-- 4. Restrições do slot e do módulo (valores permitidos + coerência).
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_padrao_slot_check
  CHECK (padrao_slot IN ('sfp', 'sfp_plus', 'sfp28'));
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_estado_check
  CHECK (modulo_estado IN ('vazio', 'com_modulo'));
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_tipo_check
  CHECK (modulo_tipo IN (
    '', 'fibra_multimodo_sx', 'fibra_monomodo_lx_lr', 'cobre_rj45', 'dac', 'aoc'
  ));
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_velocidade_check
  CHECK (modulo_velocidade IN ('', '1gbps', '10gbps', '25gbps'));
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_conector_check
  CHECK (modulo_conector IN ('', 'LC', 'LC Duplex', 'SC'));
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_completo_check
  CHECK (
    modulo_estado = 'vazio'
    OR (btrim(modulo_tipo) <> '' AND btrim(modulo_velocidade) <> '')
  );
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_velocidade_slot_check
  CHECK (
    modulo_estado = 'vazio'
    OR modulo_velocidade = ''
    OR (padrao_slot = 'sfp' AND modulo_velocidade = '1gbps')
    OR (padrao_slot = 'sfp_plus' AND modulo_velocidade IN ('1gbps', '10gbps'))
    OR (padrao_slot = 'sfp28' AND modulo_velocidade IN ('1gbps', '10gbps', '25gbps'))
  );
-- Somente slots SFP podem ter dados de módulo; RJ45 fica com os Defaults.
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_tipo_equipamento_check
  CHECK (
    tipo = 'sfp'
    OR (
      padrao_slot = 'sfp'
      AND modulo_estado = 'vazio'
      AND modulo_tipo = ''
      AND modulo_velocidade = ''
      AND modulo_conector = ''
      AND modulo_alcance = ''
    )
  );

COMMENT ON COLUMN switch_portas.tipo IS
  'normal para RJ45; sfp para slot removível (a numeração dos slots é independente).';
COMMENT ON COLUMN switch_portas.padrao_slot IS
  'Padrão do slot SFP: sfp (1G), sfp_plus (10G) ou sfp28 (25G).';
COMMENT ON COLUMN switch_portas.modulo_estado IS
  'vazio (sem transceptor) ou com_modulo (transceptor instalado).';
COMMENT ON COLUMN switch_portas.modulo_tipo IS
  'Tipo do transceptor instalado: fibra multimodo SX, monomodo LX/LR, cobre RJ45, DAC ou AOC.';
COMMENT ON COLUMN switch_portas.modulo_velocidade IS
  'Velocidade do módulo; nunca superior ao padrão do slot.';

-- 5. Numeração única por tipo: RJ45 e slots SFP começam em 1, sem colisão.
DROP INDEX IF EXISTS switch_portas_switch_numero_idx;
CREATE UNIQUE INDEX IF NOT EXISTS switch_portas_switch_tipo_numero_idx
  ON switch_portas (switch_id, tipo, numero);
CREATE INDEX IF NOT EXISTS switch_portas_switch_tipo_idx
  ON switch_portas (switch_id, tipo);

-- Slots legados vinham numerados depois das RJ45 (25, 26...). Renumerar 1..M
-- preserva id, vínculos e módulo (a restrição única passa a ser por tipo).
WITH numerados AS (
  SELECT id,
    row_number() OVER (PARTITION BY switch_id ORDER BY numero, criado_em, id) AS novo_numero
  FROM switch_portas
  WHERE tipo = 'sfp'
)
UPDATE switch_portas p
SET numero = n.novo_numero
FROM numerados n
WHERE p.id = n.id AND p.numero <> n.novo_numero;

-- 6. Completa portas faltantes de equipamentos antigos (bug da quantidade),
--    sem tocar nas portas que já existem.
INSERT INTO switch_portas (usuario_id, switch_id, numero, tipo, historico)
SELECT s.usuario_id, s.id, g.numero, 'normal', '[]'::jsonb
FROM switches s
CROSS JOIN LATERAL generate_series(1, s.quantidade_portas) AS g(numero)
WHERE NOT EXISTS (
  SELECT 1 FROM switch_portas p
  WHERE p.switch_id = s.id AND p.tipo = 'normal' AND p.numero = g.numero
)
ON CONFLICT (switch_id, tipo, numero) DO NOTHING;

INSERT INTO switch_portas (usuario_id, switch_id, numero, tipo, historico)
SELECT s.usuario_id, s.id, g.numero, 'sfp', '[]'::jsonb
FROM switches s
CROSS JOIN LATERAL generate_series(1, s.quantidade_slots_sfp) AS g(numero)
WHERE NOT EXISTS (
  SELECT 1 FROM switch_portas p
  WHERE p.switch_id = s.id AND p.tipo = 'sfp' AND p.numero = g.numero
)
ON CONFLICT (switch_id, tipo, numero) DO NOTHING;

INSERT INTO patch_panel_portas (usuario_id, patch_panel_id, numero, lado, categoria_cabo, historico)
SELECT pp.usuario_id, pp.id, g.numero, l.lado, pp.categoria_cabo, '[]'::jsonb
FROM patch_panels pp
CROSS JOIN LATERAL generate_series(1, pp.quantidade_portas) AS g(numero)
CROSS JOIN (VALUES ('frente'), ('verso')) AS l(lado)
WHERE NOT EXISTS (
  SELECT 1 FROM patch_panel_portas p
  WHERE p.patch_panel_id = pp.id AND p.lado = l.lado AND p.numero = g.numero
)
ON CONFLICT (patch_panel_id, lado, numero) DO NOTHING;

COMMENT ON TABLE switch_portas IS
  'Portas de um switch: RJ45 (normal) e slots SFP removíveis. Estado visual é calculado.';
