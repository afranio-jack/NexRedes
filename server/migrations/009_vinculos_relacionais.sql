-- 009 — vínculos relacionais das portas.
-- Nenhuma tabela existente é recriada e nenhum dado é apagado. As colunas de
-- texto livre antigas são preservadas; os novos vínculos passam a usar ids.

-- ---------------------------------------------------------------------------
-- 1. Pontos de rede: local do ponto e vínculo por id nas portas
-- ---------------------------------------------------------------------------

ALTER TABLE pontos_rede
  ADD COLUMN IF NOT EXISTS local text NOT NULL DEFAULT '';

ALTER TABLE switch_portas
  ADD COLUMN IF NOT EXISTS ponto_id uuid;
ALTER TABLE patch_panel_portas
  ADD COLUMN IF NOT EXISTS ponto_id uuid;

ALTER TABLE switch_portas
  DROP CONSTRAINT IF EXISTS switch_portas_ponto_usuario_fk;
ALTER TABLE switch_portas
  ADD CONSTRAINT switch_portas_ponto_usuario_fk
  FOREIGN KEY (ponto_id, usuario_id)
  REFERENCES pontos_rede (id, usuario_id)
  ON DELETE SET NULL (ponto_id);

ALTER TABLE patch_panel_portas
  DROP CONSTRAINT IF EXISTS patch_panel_portas_ponto_usuario_fk;
ALTER TABLE patch_panel_portas
  ADD CONSTRAINT patch_panel_portas_ponto_usuario_fk
  FOREIGN KEY (ponto_id, usuario_id)
  REFERENCES pontos_rede (id, usuario_id)
  ON DELETE SET NULL (ponto_id);

-- Um ponto de rede só pode estar ligado a uma porta.
CREATE UNIQUE INDEX IF NOT EXISTS switch_portas_ponto_id_uniq
  ON switch_portas (ponto_id) WHERE ponto_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS patch_panel_portas_ponto_id_uniq
  ON patch_panel_portas (ponto_id) WHERE ponto_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS switch_portas_ponto_idx ON switch_portas (ponto_id);
CREATE INDEX IF NOT EXISTS patch_panel_portas_ponto_idx
  ON patch_panel_portas (ponto_id);

COMMENT ON COLUMN pontos_rede.local IS
  'Local físico do ponto (ex.: Secretaria, parede 2).';
COMMENT ON COLUMN switch_portas.ponto_id IS
  'Ponto de rede vinculado à porta RJ45; nunca usado em slots SFP.';
COMMENT ON COLUMN patch_panel_portas.ponto_id IS
  'Ponto de rede vinculado à porta (normalmente no lado verso).';

-- Texto livre antigo → registro em pontos_rede (quando ainda não existir).
WITH candidatos AS (
  SELECT p.usuario_id, r.sala_id,
    btrim(p.ponto_rede_identificacao) AS identificacao,
    max(btrim(p.ponto_rede_local)) AS local,
    max(NULLIF(btrim(p.categoria_cabo), '')) AS categoria_cabo
  FROM switch_portas p
  JOIN switches s ON s.id = p.switch_id AND s.usuario_id = p.usuario_id
  JOIN racks r ON r.id = s.rack_id AND r.usuario_id = s.usuario_id
  WHERE btrim(p.ponto_rede_identificacao) <> ''
  GROUP BY p.usuario_id, r.sala_id, btrim(p.ponto_rede_identificacao)
  UNION
  SELECT p.usuario_id, r.sala_id,
    btrim(p.ponto_rede_identificacao),
    max(btrim(p.ponto_rede_local)),
    max(NULLIF(btrim(p.categoria_cabo), ''))
  FROM patch_panel_portas p
  JOIN patch_panels pp ON pp.id = p.patch_panel_id AND pp.usuario_id = p.usuario_id
  JOIN racks r ON r.id = pp.rack_id AND r.usuario_id = pp.usuario_id
  WHERE btrim(p.ponto_rede_identificacao) <> ''
  GROUP BY p.usuario_id, r.sala_id, btrim(p.ponto_rede_identificacao)
)
INSERT INTO pontos_rede (usuario_id, sala_id, identificacao, local, categoria_cabo, observacoes)
SELECT c.usuario_id, c.sala_id, c.identificacao, c.local,
  coalesce(c.categoria_cabo, ''), ''
FROM candidatos c
WHERE NOT EXISTS (
  SELECT 1 FROM pontos_rede pr
  WHERE pr.usuario_id = c.usuario_id
    AND pr.sala_id = c.sala_id
    AND lower(pr.identificacao) = lower(c.identificacao)
);

-- Liga cada porta ao ponto correspondente. Quando mais de uma porta anotou o
-- mesmo ponto, prioriza o vínculo já existente em pontos_rede e depois a porta
-- mais antiga — o índice único parcial impede duplicidade.
WITH vinculos AS (
  SELECT pr.id AS ponto_id, p.id AS porta_id, 'switch' AS origem, 0 AS prioridade,
    p.criado_em, p.id AS ordenador
  FROM pontos_rede pr
  JOIN switch_portas p ON p.id = pr.switch_porta_id AND p.usuario_id = pr.usuario_id
  UNION ALL
  SELECT pr.id, p.id, 'patch', 0, p.criado_em, p.id
  FROM pontos_rede pr
  JOIN patch_panel_portas p ON p.id = pr.patch_panel_porta_id AND p.usuario_id = pr.usuario_id
  UNION ALL
  SELECT pr.id, p.id, 'switch', 1, p.criado_em, p.id
  FROM switch_portas p
  JOIN switches s ON s.id = p.switch_id AND s.usuario_id = p.usuario_id
  JOIN racks r ON r.id = s.rack_id AND r.usuario_id = s.usuario_id
  JOIN pontos_rede pr ON pr.usuario_id = p.usuario_id AND pr.sala_id = r.sala_id
    AND lower(pr.identificacao) = lower(btrim(p.ponto_rede_identificacao))
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
  UNION ALL
  SELECT pr.id, p.id, 'patch', 1, p.criado_em, p.id
  FROM patch_panel_portas p
  JOIN patch_panels pp ON pp.id = p.patch_panel_id AND pp.usuario_id = p.usuario_id
  JOIN racks r ON r.id = pp.rack_id AND r.usuario_id = pp.usuario_id
  JOIN pontos_rede pr ON pr.usuario_id = p.usuario_id AND pr.sala_id = r.sala_id
    AND lower(pr.identificacao) = lower(btrim(p.ponto_rede_identificacao))
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
), escolhidos AS (
  SELECT DISTINCT ON (ponto_id) ponto_id, porta_id, origem
  FROM vinculos
  ORDER BY ponto_id, prioridade, criado_em, ordenador
)
UPDATE switch_portas p
SET ponto_id = e.ponto_id
FROM escolhidos e
WHERE p.id = e.porta_id AND e.origem = 'switch' AND p.ponto_id IS NULL;

WITH vinculos AS (
  SELECT pr.id AS ponto_id, p.id AS porta_id, 'switch' AS origem, 0 AS prioridade,
    p.criado_em, p.id AS ordenador
  FROM pontos_rede pr
  JOIN switch_portas p ON p.id = pr.switch_porta_id AND p.usuario_id = pr.usuario_id
  UNION ALL
  SELECT pr.id, p.id, 'patch', 0, p.criado_em, p.id
  FROM pontos_rede pr
  JOIN patch_panel_portas p ON p.id = pr.patch_panel_porta_id AND p.usuario_id = pr.usuario_id
  UNION ALL
  SELECT pr.id, p.id, 'switch', 1, p.criado_em, p.id
  FROM switch_portas p
  JOIN switches s ON s.id = p.switch_id AND s.usuario_id = p.usuario_id
  JOIN racks r ON r.id = s.rack_id AND r.usuario_id = s.usuario_id
  JOIN pontos_rede pr ON pr.usuario_id = p.usuario_id AND pr.sala_id = r.sala_id
    AND lower(pr.identificacao) = lower(btrim(p.ponto_rede_identificacao))
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
  UNION ALL
  SELECT pr.id, p.id, 'patch', 1, p.criado_em, p.id
  FROM patch_panel_portas p
  JOIN patch_panels pp ON pp.id = p.patch_panel_id AND pp.usuario_id = p.usuario_id
  JOIN racks r ON r.id = pp.rack_id AND r.usuario_id = pp.usuario_id
  JOIN pontos_rede pr ON pr.usuario_id = p.usuario_id AND pr.sala_id = r.sala_id
    AND lower(pr.identificacao) = lower(btrim(p.ponto_rede_identificacao))
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
), escolhidos AS (
  SELECT DISTINCT ON (ponto_id) ponto_id, porta_id, origem
  FROM vinculos
  ORDER BY ponto_id, prioridade, criado_em, ordenador
)
UPDATE patch_panel_portas p
SET ponto_id = e.ponto_id
FROM escolhidos e
WHERE p.id = e.porta_id AND e.origem = 'patch' AND p.ponto_id IS NULL;

-- ---------------------------------------------------------------------------
-- 2. Slots SFP — um registro por porta do tipo sfp
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sfp_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  porta_id uuid NOT NULL,
  padrao text NOT NULL DEFAULT 'sfp',
  estado text NOT NULL DEFAULT 'vazio',
  modulo_tipo text,
  velocidade text,
  conector text,
  alcance text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sfp_slots_porta_id_usuario_uniq UNIQUE (porta_id, usuario_id),
  CONSTRAINT sfp_slots_porta_usuario_fk
    FOREIGN KEY (porta_id, usuario_id)
    REFERENCES switch_portas (id, usuario_id) ON DELETE CASCADE,
  CONSTRAINT sfp_slots_padrao_check CHECK (padrao IN ('sfp', 'sfp_plus', 'sfp28')),
  CONSTRAINT sfp_slots_estado_check CHECK (estado IN ('vazio', 'com_modulo')),
  CONSTRAINT sfp_slots_modulo_tipo_check CHECK (modulo_tipo IS NULL OR modulo_tipo IN (
    'fibra_multimodo_sx', 'fibra_monomodo_lx_lr', 'cobre_rj45', 'dac', 'aoc'
  )),
  CONSTRAINT sfp_slots_velocidade_check CHECK (velocidade IS NULL OR velocidade IN (
    '1gbps', '10gbps', '25gbps'
  )),
  CONSTRAINT sfp_slots_conector_check CHECK (conector IS NULL OR conector IN (
    'LC', 'LC Duplex', 'SC'
  )),
  CONSTRAINT sfp_slots_modulo_completo_check CHECK (
    (estado = 'vazio' AND modulo_tipo IS NULL AND velocidade IS NULL
      AND conector IS NULL AND alcance IS NULL)
    OR (estado = 'com_modulo' AND modulo_tipo IS NOT NULL AND velocidade IS NOT NULL)
  ),
  CONSTRAINT sfp_slots_velocidade_padrao_check CHECK (
    velocidade IS NULL
    OR (padrao = 'sfp' AND velocidade = '1gbps')
    OR (padrao = 'sfp_plus' AND velocidade IN ('1gbps', '10gbps'))
    OR (padrao = 'sfp28' AND velocidade IN ('1gbps', '10gbps', '25gbps'))
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS sfp_slots_porta_idx ON sfp_slots (porta_id);
CREATE INDEX IF NOT EXISTS sfp_slots_usuario_idx ON sfp_slots (usuario_id);
CREATE INDEX IF NOT EXISTS sfp_slots_estado_idx ON sfp_slots (estado);

INSERT INTO sfp_slots (usuario_id, porta_id, padrao, estado, modulo_tipo, velocidade, conector, alcance)
SELECT p.usuario_id, p.id, p.padrao_slot, p.modulo_estado,
  NULLIF(p.modulo_tipo, ''), NULLIF(p.modulo_velocidade, ''),
  NULLIF(p.modulo_conector, ''), NULLIF(p.modulo_alcance, '')
FROM switch_portas p
WHERE p.tipo = 'sfp'
ON CONFLICT (porta_id, usuario_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Conexões entre switches — UM registro por conexão, visível nos dois lados
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS conexoes_switch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  porta_a_id uuid NOT NULL,
  porta_b_id uuid NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conexoes_switch_portas_diferentes_check CHECK (porta_a_id <> porta_b_id),
  CONSTRAINT conexoes_switch_porta_a_usuario_fk
    FOREIGN KEY (porta_a_id, usuario_id)
    REFERENCES switch_portas (id, usuario_id) ON DELETE CASCADE,
  CONSTRAINT conexoes_switch_porta_b_usuario_fk
    FOREIGN KEY (porta_b_id, usuario_id)
    REFERENCES switch_portas (id, usuario_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS conexoes_switch_porta_a_idx
  ON conexoes_switch (porta_a_id);
CREATE UNIQUE INDEX IF NOT EXISTS conexoes_switch_porta_b_idx
  ON conexoes_switch (porta_b_id);
CREATE INDEX IF NOT EXISTS conexoes_switch_usuario_idx ON conexoes_switch (usuario_id);

-- Validação no banco: só slots SFP com módulo, de switches diferentes,
-- compatíveis e livres. A restrição única de cada porta é reforçada aqui para
-- impedir que a mesma porta apareça em colunas diferentes de duas conexões.
CREATE OR REPLACE FUNCTION validar_conexao_switch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  porta_a switch_portas%ROWTYPE;
  porta_b switch_portas%ROWTYPE;
  slot_a sfp_slots%ROWTYPE;
  slot_b sfp_slots%ROWTYPE;
  velocidade_max_a integer;
  velocidade_max_b integer;
BEGIN
  SELECT * INTO porta_a FROM switch_portas
    WHERE id = NEW.porta_a_id AND usuario_id = NEW.usuario_id;
  SELECT * INTO porta_b FROM switch_portas
    WHERE id = NEW.porta_b_id AND usuario_id = NEW.usuario_id;

  IF porta_a.id IS NULL OR porta_b.id IS NULL THEN
    RAISE EXCEPTION 'Porta de conexão não encontrada'
      USING ERRCODE = '23503';
  END IF;
  IF porta_a.tipo <> 'sfp' OR porta_b.tipo <> 'sfp' THEN
    RAISE EXCEPTION 'Somente slots SFP podem ser conectados entre switches'
      USING ERRCODE = '23514';
  END IF;
  IF porta_a.switch_id = porta_b.switch_id THEN
    RAISE EXCEPTION 'A conexão deve ser entre switches diferentes'
      USING ERRCODE = '23514';
  END IF;

  SELECT * INTO slot_a FROM sfp_slots WHERE porta_id = porta_a.id AND usuario_id = NEW.usuario_id;
  SELECT * INTO slot_b FROM sfp_slots WHERE porta_id = porta_b.id AND usuario_id = NEW.usuario_id;
  IF slot_a.id IS NULL OR slot_b.id IS NULL OR
     slot_a.estado <> 'com_modulo' OR slot_b.estado <> 'com_modulo' THEN
    RAISE EXCEPTION 'Slot sem módulo não pode ser conectado'
      USING ERRCODE = '23514';
  END IF;

  velocidade_max_a := CASE slot_a.padrao WHEN 'sfp28' THEN 25 WHEN 'sfp_plus' THEN 10 ELSE 1 END;
  velocidade_max_b := CASE slot_b.padrao WHEN 'sfp28' THEN 25 WHEN 'sfp_plus' THEN 10 ELSE 1 END;
  IF (CASE slot_b.velocidade WHEN '25gbps' THEN 25 WHEN '10gbps' THEN 10 ELSE 1 END) > velocidade_max_a
     OR (CASE slot_a.velocidade WHEN '25gbps' THEN 25 WHEN '10gbps' THEN 10 ELSE 1 END) > velocidade_max_b THEN
    RAISE EXCEPTION 'Módulos incompatíveis com o padrão do slot de destino'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM conexoes_switch c
    WHERE c.id <> NEW.id
      AND (c.porta_a_id IN (NEW.porta_a_id, NEW.porta_b_id)
        OR c.porta_b_id IN (NEW.porta_a_id, NEW.porta_b_id))
  ) THEN
    RAISE EXCEPTION 'Destino já ocupado'
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS conexoes_switch_validar_bi ON conexoes_switch;
CREATE TRIGGER conexoes_switch_validar_bi
  BEFORE INSERT OR UPDATE ON conexoes_switch
  FOR EACH ROW EXECUTE FUNCTION validar_conexao_switch();

-- Sem módulo, a conexão é automaticamente desfeita (sempre na mesma transação).
CREATE OR REPLACE FUNCTION desconectar_slot_sem_modulo()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.estado = 'vazio' THEN
    DELETE FROM conexoes_switch
    WHERE porta_a_id = NEW.porta_id OR porta_b_id = NEW.porta_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sfp_slots_desconectar_au ON sfp_slots;
CREATE TRIGGER sfp_slots_desconectar_au
  AFTER UPDATE OF estado ON sfp_slots
  FOR EACH ROW EXECUTE FUNCTION desconectar_slot_sem_modulo();

-- ---------------------------------------------------------------------------
-- 4. Vínculos do patch panel (Frente ↔ porta RJ45 do switch)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS vinculos_patch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  porta_patch_id uuid NOT NULL,
  porta_switch_id uuid NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vinculos_patch_porta_patch_usuario_uniq UNIQUE (porta_patch_id, usuario_id),
  CONSTRAINT vinculos_patch_porta_switch_usuario_uniq UNIQUE (porta_switch_id, usuario_id),
  CONSTRAINT vinculos_patch_porta_patch_usuario_fk
    FOREIGN KEY (porta_patch_id, usuario_id)
    REFERENCES patch_panel_portas (id, usuario_id) ON DELETE CASCADE,
  CONSTRAINT vinculos_patch_porta_switch_usuario_fk
    FOREIGN KEY (porta_switch_id, usuario_id)
    REFERENCES switch_portas (id, usuario_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS vinculos_patch_porta_patch_idx
  ON vinculos_patch (porta_patch_id);
CREATE UNIQUE INDEX IF NOT EXISTS vinculos_patch_porta_switch_idx
  ON vinculos_patch (porta_switch_id);
CREATE INDEX IF NOT EXISTS vinculos_patch_usuario_idx ON vinculos_patch (usuario_id);

INSERT INTO vinculos_patch (usuario_id, porta_patch_id, porta_switch_id)
SELECT p.usuario_id, p.id, p.switch_porta_id
FROM patch_panel_portas p
WHERE p.lado = 'frente' AND p.switch_porta_id IS NOT NULL
ON CONFLICT (porta_patch_id, usuario_id) DO NOTHING;

CREATE OR REPLACE FUNCTION validar_vinculo_patch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_lado text;
  v_tipo_porta text;
BEGIN
  SELECT p.lado INTO v_lado FROM patch_panel_portas p
    WHERE p.id = NEW.porta_patch_id AND p.usuario_id = NEW.usuario_id;
  SELECT sp.tipo INTO v_tipo_porta FROM switch_portas sp
    WHERE sp.id = NEW.porta_switch_id AND sp.usuario_id = NEW.usuario_id;

  IF v_lado IS NULL OR v_tipo_porta IS NULL THEN
    RAISE EXCEPTION 'Vínculo de patch panel com porta inválida'
      USING ERRCODE = '23503';
  END IF;
  IF v_lado <> 'frente' THEN
    RAISE EXCEPTION 'Somente a frente do patch panel liga a portas do switch'
      USING ERRCODE = '23514';
  END IF;
  IF v_tipo_porta <> 'normal' THEN
    RAISE EXCEPTION 'Patch panel não liga a slots SFP'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS vinculos_patch_validar_bi ON vinculos_patch;
CREATE TRIGGER vinculos_patch_validar_bi
  BEFORE INSERT OR UPDATE ON vinculos_patch
  FOR EACH ROW EXECUTE FUNCTION validar_vinculo_patch();

COMMENT ON TABLE sfp_slots IS
  'Um registro por slot SFP removível; o módulo fica nulo quando o slot está vazio.';
COMMENT ON TABLE conexoes_switch IS
  'Conexão única entre slots SFP de switches diferentes; aparece nos dois lados.';
COMMENT ON TABLE vinculos_patch IS
  'Patch cord entre a frente do patch panel e uma porta RJ45 livre do switch.';
