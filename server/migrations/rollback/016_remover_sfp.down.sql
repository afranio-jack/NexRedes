-- Rollback da migração 016 (remoção dos slots SFP e dos uplinks legados).
--
-- Uso: npm run db:rollback
--
-- ATENÇÃO: esta migração recria estruturas e restaura os dados gravados em
-- nexredes_backup_016 pela migração 016. Faça um backup do banco antes de
-- executar. O arquivo roda inteiro em uma única transação pelo runner
-- server/rollback.js: se qualquer passo falhar, nada é aplicado.
--
-- Portas/equipamentos criados depois da 016 não existem no backup e recebem os
-- defaults originais. Vínculos criados depois da 016 com portas que voltam a
-- ser SFP não são restaurados.

-- ---------------------------------------------------------------------------
-- 0. Só faz sentido desfazer se o backup da 016 existir
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regclass('public.nexredes_backup_016') IS NULL THEN
    RAISE EXCEPTION 'Backup nexredes_backup_016 não encontrado: a migração 016 não foi aplicada ou o rollback já foi executado.';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Recriação das colunas
-- ---------------------------------------------------------------------------

ALTER TABLE switches
  ADD COLUMN IF NOT EXISTS quantidade_slots_sfp integer NOT NULL DEFAULT 0;

ALTER TABLE switch_portas
  ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS uplink_ativo boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS uplink_destino text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS padrao_slot text NOT NULL DEFAULT 'sfp',
  ADD COLUMN IF NOT EXISTS modulo_estado text NOT NULL DEFAULT 'vazio',
  ADD COLUMN IF NOT EXISTS modulo_tipo text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS modulo_velocidade text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS modulo_conector text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS modulo_alcance text NOT NULL DEFAULT '';

-- ---------------------------------------------------------------------------
-- 2. Restauração dos dados
-- ---------------------------------------------------------------------------

-- O índice (switch_id, numero) da 016 impediria o retorno da numeração
-- original dos slots; ele é recriado ao final no formato (switch_id, tipo,
-- numero).
DROP INDEX IF EXISTS switch_portas_switch_numero_idx;

UPDATE switches s
SET quantidade_slots_sfp = (e.item->>'quantidade_slots_sfp')::integer
FROM nexredes_backup_016 b
CROSS JOIN LATERAL jsonb_array_elements(b.dados) AS e(item)
WHERE b.origem = '016_switches'
  AND s.id = (e.item->>'id')::uuid;

UPDATE switch_portas p
SET numero = (e.item->>'numero')::integer,
    tipo = e.item->>'tipo',
    padrao_slot = e.item->>'padrao_slot',
    modulo_estado = e.item->>'modulo_estado',
    modulo_tipo = e.item->>'modulo_tipo',
    modulo_velocidade = e.item->>'modulo_velocidade',
    modulo_conector = e.item->>'modulo_conector',
    modulo_alcance = e.item->>'modulo_alcance',
    uplink_ativo = coalesce((e.item->>'uplink_ativo')::boolean, false),
    uplink_destino = coalesce(e.item->>'uplink_destino', '')
FROM nexredes_backup_016 b
CROSS JOIN LATERAL jsonb_array_elements(b.dados) AS e(item)
WHERE b.origem = '016_switch_portas'
  AND p.id = (e.item->>'id')::uuid;

-- ---------------------------------------------------------------------------
-- 3. Recriação das tabelas exclusivas de SFP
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

-- Só restaura registros cujas portas ainda existem (portas criadas/excluídas
-- depois da 016 não fazem parte do backup).
INSERT INTO sfp_slots
  (id, usuario_id, porta_id, padrao, estado, modulo_tipo, velocidade,
   conector, alcance, criado_em, atualizado_em)
SELECT (e.item->>'id')::uuid,
       (e.item->>'usuario_id')::uuid,
       (e.item->>'porta_id')::uuid,
       e.item->>'padrao',
       e.item->>'estado',
       e.item->>'modulo_tipo',
       e.item->>'velocidade',
       e.item->>'conector',
       e.item->>'alcance',
       (e.item->>'criado_em')::timestamptz,
       (e.item->>'atualizado_em')::timestamptz
FROM nexredes_backup_016 b
CROSS JOIN LATERAL jsonb_array_elements(b.dados) AS e(item)
JOIN switch_portas p
  ON p.id = (e.item->>'porta_id')::uuid
 AND p.usuario_id = (e.item->>'usuario_id')::uuid
WHERE b.origem = '016_sfp_slots'
ON CONFLICT DO NOTHING;

INSERT INTO conexoes_switch (id, usuario_id, porta_a_id, porta_b_id, criado_em)
SELECT (e.item->>'id')::uuid,
       (e.item->>'usuario_id')::uuid,
       (e.item->>'porta_a_id')::uuid,
       (e.item->>'porta_b_id')::uuid,
       (e.item->>'criado_em')::timestamptz
FROM nexredes_backup_016 b
CROSS JOIN LATERAL jsonb_array_elements(b.dados) AS e(item)
JOIN switch_portas pa
  ON pa.id = (e.item->>'porta_a_id')::uuid
 AND pa.usuario_id = (e.item->>'usuario_id')::uuid
JOIN switch_portas pb
  ON pb.id = (e.item->>'porta_b_id')::uuid
 AND pb.usuario_id = (e.item->>'usuario_id')::uuid
WHERE b.origem = '016_conexoes_switch'
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Constraints originais (008/013)
-- ---------------------------------------------------------------------------

ALTER TABLE switches DROP CONSTRAINT IF EXISTS switches_slots_sfp_check;
ALTER TABLE switches ADD CONSTRAINT switches_slots_sfp_check
  CHECK (quantidade_slots_sfp BETWEEN 0 AND 8);

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_tipo_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_tipo_check
  CHECK (tipo IN ('normal', 'sfp'));

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_padrao_slot_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_padrao_slot_check
  CHECK (padrao_slot IN ('sfp', 'sfp_plus', 'sfp28'));

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_modulo_estado_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_estado_check
  CHECK (modulo_estado IN ('vazio', 'com_modulo'));

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_modulo_tipo_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_tipo_check
  CHECK (modulo_tipo IN (
    '', 'fibra_multimodo_sx', 'fibra_monomodo_lx_lr', 'cobre_rj45', 'dac', 'aoc'
  ));

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_modulo_velocidade_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_velocidade_check
  CHECK (modulo_velocidade IN ('', '1gbps', '10gbps', '25gbps'));

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_modulo_conector_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_conector_check
  CHECK (modulo_conector IN ('', 'LC', 'LC Duplex', 'SC'));

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_modulo_completo_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_completo_check
  CHECK (
    modulo_estado = 'vazio'
    OR (btrim(modulo_tipo) <> '' AND btrim(modulo_velocidade) <> '')
  );

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_modulo_velocidade_slot_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_modulo_velocidade_slot_check
  CHECK (
    modulo_estado = 'vazio'
    OR modulo_velocidade = ''
    OR (padrao_slot = 'sfp' AND modulo_velocidade = '1gbps')
    OR (padrao_slot = 'sfp_plus' AND modulo_velocidade IN ('1gbps', '10gbps'))
    OR (padrao_slot = 'sfp28' AND modulo_velocidade IN ('1gbps', '10gbps', '25gbps'))
  );

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_modulo_tipo_equipamento_check;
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

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_ponto_nao_sfp_check;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_ponto_nao_sfp_check
  CHECK (tipo <> 'sfp' OR ponto_id IS NULL) NOT VALID;
-- O validate é tentado: se alguma porta virou SFP com ponto vinculado depois
-- da 016, o rollback continua e avisa em NOTICE (a constraint segue ativa
-- para novos registros).
DO $$
BEGIN
  BEGIN
    ALTER TABLE switch_portas VALIDATE CONSTRAINT switch_portas_ponto_nao_sfp_check;
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'Rollback 016: há pontos vinculados a portas que voltaram a ser SFP; a constraint switch_portas_ponto_nao_sfp_check ficou NOT VALID.';
  END;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Índices originais (008)
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS switch_portas_switch_tipo_numero_idx
  ON switch_portas (switch_id, tipo, numero);
CREATE INDEX IF NOT EXISTS switch_portas_switch_tipo_idx
  ON switch_portas (switch_id, tipo);

-- ---------------------------------------------------------------------------
-- 6. Funções e gatilhos originais (009/011/012)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION validar_conexao_switch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  porta_a switch_portas%ROWTYPE;
  porta_b switch_portas%ROWTYPE;
  slot_a sfp_slots%ROWTYPE;
  slot_b sfp_slots%ROWTYPE;
  velocidade_max integer;
  velocidade_modulo integer;
BEGIN
  SELECT * INTO porta_a FROM switch_portas
    WHERE id = NEW.porta_a_id AND usuario_id = NEW.usuario_id;
  SELECT * INTO porta_b FROM switch_portas
    WHERE id = NEW.porta_b_id AND usuario_id = NEW.usuario_id;

  IF porta_a.id IS NULL OR porta_b.id IS NULL THEN
    RAISE EXCEPTION 'Porta de conexão não encontrada'
      USING ERRCODE = '23503';
  END IF;

  IF porta_a.switch_id = porta_b.switch_id THEN
    RAISE EXCEPTION 'A conexão deve ser entre switches diferentes'
      USING ERRCODE = '23514';
  END IF;

  IF porta_a.tipo = 'sfp' AND porta_b.tipo = 'sfp' THEN
    SELECT * INTO slot_a FROM sfp_slots
      WHERE porta_id = porta_a.id AND usuario_id = NEW.usuario_id;
    SELECT * INTO slot_b FROM sfp_slots
      WHERE porta_id = porta_b.id AND usuario_id = NEW.usuario_id;
    IF slot_a.id IS NULL OR slot_b.id IS NULL OR
       slot_a.estado <> 'com_modulo' OR slot_b.estado <> 'com_modulo' THEN
      RAISE EXCEPTION 'Slot sem módulo não pode ser conectado'
        USING ERRCODE = '23514';
    END IF;

    velocidade_max := CASE slot_a.padrao WHEN 'sfp28' THEN 25 WHEN 'sfp_plus' THEN 10 ELSE 1 END;
    velocidade_modulo := CASE slot_b.velocidade WHEN '25gbps' THEN 25 WHEN '10gbps' THEN 10 ELSE 1 END;
    IF velocidade_modulo > velocidade_max THEN
      RAISE EXCEPTION 'Módulos incompatíveis com o padrão do slot de destino'
        USING ERRCODE = '23514';
    END IF;
    velocidade_max := CASE slot_b.padrao WHEN 'sfp28' THEN 25 WHEN 'sfp_plus' THEN 10 ELSE 1 END;
    velocidade_modulo := CASE slot_a.velocidade WHEN '25gbps' THEN 25 WHEN '10gbps' THEN 10 ELSE 1 END;
    IF velocidade_modulo > velocidade_max THEN
      RAISE EXCEPTION 'Módulos incompatíveis com o padrão do slot de destino'
        USING ERRCODE = '23514';
    END IF;
  ELSIF porta_a.tipo = 'sfp' AND porta_b.tipo = 'normal' THEN
    SELECT * INTO slot_a FROM sfp_slots
      WHERE porta_id = porta_a.id AND usuario_id = NEW.usuario_id;
    IF slot_a.id IS NULL OR slot_a.estado <> 'com_modulo'
       OR slot_a.modulo_tipo IS DISTINCT FROM 'cobre_rj45' THEN
      RAISE EXCEPTION 'Somente módulo Cobre RJ45 pode ligar a uma porta RJ45'
        USING ERRCODE = '23514';
    END IF;
    IF porta_b.ponto_id IS NOT NULL OR porta_b.dispositivo_tipo <> ''
       OR EXISTS (
          SELECT 1 FROM vinculos_patch v
          WHERE v.usuario_id = NEW.usuario_id AND v.porta_switch_id = porta_b.id
       ) THEN
      RAISE EXCEPTION 'Destino já ocupado'
        USING ERRCODE = '23505';
    END IF;
  ELSIF porta_a.tipo = 'normal' AND porta_b.tipo = 'sfp' THEN
    SELECT * INTO slot_b FROM sfp_slots
      WHERE porta_id = porta_b.id AND usuario_id = NEW.usuario_id;
    IF slot_b.id IS NULL OR slot_b.estado <> 'com_modulo'
       OR slot_b.modulo_tipo IS DISTINCT FROM 'cobre_rj45' THEN
      RAISE EXCEPTION 'Somente módulo Cobre RJ45 pode ligar a uma porta RJ45'
        USING ERRCODE = '23514';
    END IF;
    IF porta_a.ponto_id IS NOT NULL OR porta_a.dispositivo_tipo <> ''
       OR EXISTS (
          SELECT 1 FROM vinculos_patch v
          WHERE v.usuario_id = NEW.usuario_id AND v.porta_switch_id = porta_a.id
       ) THEN
      RAISE EXCEPTION 'Destino já ocupado'
        USING ERRCODE = '23505';
    END IF;
  ELSE
    RAISE EXCEPTION 'A conexão deve sair de um slot SFP'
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

-- ---------------------------------------------------------------------------
-- 7. Comentários originais
-- ---------------------------------------------------------------------------

COMMENT ON COLUMN switches.quantidade_slots_sfp IS
  'Quantidade de slots SFP removíveis (0, 2, 4, 6 ou 8). Numeração independente das portas RJ45.';
COMMENT ON COLUMN switches.quantidade_portas IS
  'Quantidade de portas RJ45 comuns, de 1 a 96.';
COMMENT ON TABLE switch_portas IS
  'Portas de um switch: RJ45 (normal) e slots SFP removíveis. Estado visual é calculado.';
COMMENT ON COLUMN switch_portas.tipo IS
  'normal para RJ45; sfp para slot removível (a numeração dos slots é independente).';
COMMENT ON COLUMN switch_portas.uplink_ativo IS
  'Indica se a porta é um uplink ativo.';
COMMENT ON COLUMN switch_portas.uplink_destino IS
  'Destino do uplink da porta.';
COMMENT ON COLUMN switch_portas.padrao_slot IS
  'Padrão do slot SFP: sfp (1G), sfp_plus (10G) ou sfp28 (25G).';
COMMENT ON COLUMN switch_portas.modulo_estado IS
  'vazio (sem transceptor) ou com_modulo (transceptor instalado).';
COMMENT ON COLUMN switch_portas.modulo_tipo IS
  'Tipo do transceptor instalado: fibra multimodo SX, monomodo LX/LR, cobre RJ45, DAC ou AOC.';
COMMENT ON COLUMN switch_portas.modulo_velocidade IS
  'Velocidade do módulo; nunca superior ao padrão do slot.';
COMMENT ON COLUMN switch_portas.ponto_id IS
  'Ponto de rede vinculado à porta RJ45; nunca usado em slots SFP (migração 013).';
COMMENT ON TABLE sfp_slots IS
  'Um registro por slot SFP removível; o módulo fica nulo quando o slot está vazio.';
COMMENT ON TABLE conexoes_switch IS
  'Conexão única entre slots SFP de switches diferentes; aparece nos dois lados.';

-- ---------------------------------------------------------------------------
-- 8. Encerramento do rollback
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS nexredes_backup_016;

DELETE FROM migracoes WHERE nome = '016_remover_sfp';
