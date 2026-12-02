-- 016 — remoção completa dos slots SFP e dos uplinks legados.
--
-- O modelo deixa de ter "tipo" de porta: toda porta de switch é RJ45 e a
-- numeração é única por switch. As tabelas sfp_slots e conexoes_switch e as
-- funções/gatilhos exclusivos de SFP são removidos; vinculos_patch continua
-- existindo (só a frente do patch panel liga a uma porta do switch).
--
-- Antes de qualquer alteração, os dados afetados são copiados para
-- nexredes_backup_016. O rollback fica em
-- server/migrations/rollback/016_remover_sfp.down.sql e é executado por
-- `npm run db:rollback`, que restaura exatamente esses dados.

-- ---------------------------------------------------------------------------
-- 1. Backup dos dados que serão removidos ou renumerados
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS nexredes_backup_016 (
  id bigserial PRIMARY KEY,
  origem text NOT NULL,
  dados jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE nexredes_backup_016 IS
  'Backup temporário da migração 016, usado pelo rollback (npm run db:rollback).';

DELETE FROM nexredes_backup_016 WHERE origem LIKE '016_%';

INSERT INTO nexredes_backup_016 (origem, dados)
SELECT '016_switches', coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
FROM (
  SELECT id, quantidade_slots_sfp FROM switches
) s;

INSERT INTO nexredes_backup_016 (origem, dados)
SELECT '016_switch_portas', coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb)
FROM (
  SELECT id, switch_id, numero, tipo, padrao_slot, modulo_estado,
         modulo_tipo, modulo_velocidade, modulo_conector, modulo_alcance,
         uplink_ativo, uplink_destino
  FROM switch_portas
) p;

INSERT INTO nexredes_backup_016 (origem, dados)
SELECT '016_sfp_slots', coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
FROM sfp_slots s;

INSERT INTO nexredes_backup_016 (origem, dados)
SELECT '016_conexoes_switch', coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb)
FROM conexoes_switch c;

-- ---------------------------------------------------------------------------
-- 2. Renumeração das portas não RJ45
-- ---------------------------------------------------------------------------
-- Os slots SFP tinham numeração própria (1..N). Como o novo índice único é
-- (switch_id, numero), eles precisam ir para depois da maior porta do switch.
-- O número original fica guardado no backup e o rollback o restaura.

WITH limites AS (
  SELECT switch_id, max(numero) AS maior
  FROM switch_portas
  GROUP BY switch_id
), renumeradas AS (
  SELECT p.id,
         l.maior + row_number() OVER (
           PARTITION BY p.switch_id ORDER BY p.numero, p.criado_em, p.id
         ) AS novo_numero
  FROM switch_portas p
  JOIN limites l ON l.switch_id = p.switch_id
  WHERE p.tipo <> 'normal'
)
UPDATE switch_portas p
SET numero = r.novo_numero
FROM renumeradas r
WHERE p.id = r.id;

-- ---------------------------------------------------------------------------
-- 3. Remoção das estruturas exclusivas de SFP/uplink
-- ---------------------------------------------------------------------------

DROP TRIGGER IF EXISTS conexoes_switch_validar_bi ON conexoes_switch;
DROP TRIGGER IF EXISTS sfp_slots_desconectar_au ON sfp_slots;
DROP FUNCTION IF EXISTS validar_conexao_switch();
DROP FUNCTION IF EXISTS desconectar_slot_sem_modulo();
DROP TABLE IF EXISTS conexoes_switch;
DROP TABLE IF EXISTS sfp_slots;

DROP TRIGGER IF EXISTS vinculos_patch_validar_bi ON vinculos_patch;
DROP FUNCTION IF EXISTS validar_vinculo_patch();

ALTER TABLE switch_portas
  DROP CONSTRAINT IF EXISTS switch_portas_tipo_check,
  DROP CONSTRAINT IF EXISTS switch_portas_padrao_slot_check,
  DROP CONSTRAINT IF EXISTS switch_portas_modulo_estado_check,
  DROP CONSTRAINT IF EXISTS switch_portas_modulo_tipo_check,
  DROP CONSTRAINT IF EXISTS switch_portas_modulo_velocidade_check,
  DROP CONSTRAINT IF EXISTS switch_portas_modulo_conector_check,
  DROP CONSTRAINT IF EXISTS switch_portas_modulo_completo_check,
  DROP CONSTRAINT IF EXISTS switch_portas_modulo_velocidade_slot_check,
  DROP CONSTRAINT IF EXISTS switch_portas_modulo_tipo_equipamento_check,
  DROP CONSTRAINT IF EXISTS switch_portas_ponto_nao_sfp_check;

ALTER TABLE switches
  DROP CONSTRAINT IF EXISTS switches_slots_sfp_check;
ALTER TABLE switches
  DROP COLUMN IF EXISTS quantidade_slots_sfp;

ALTER TABLE switch_portas
  DROP COLUMN IF EXISTS tipo,
  DROP COLUMN IF EXISTS uplink_ativo,
  DROP COLUMN IF EXISTS uplink_destino,
  DROP COLUMN IF EXISTS padrao_slot,
  DROP COLUMN IF EXISTS modulo_estado,
  DROP COLUMN IF EXISTS modulo_tipo,
  DROP COLUMN IF EXISTS modulo_velocidade,
  DROP COLUMN IF EXISTS modulo_conector,
  DROP COLUMN IF EXISTS modulo_alcance;

DROP INDEX IF EXISTS switch_portas_switch_tipo_numero_idx;
DROP INDEX IF EXISTS switch_portas_switch_tipo_idx;

-- ---------------------------------------------------------------------------
-- 4. Estruturas remanescentes
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS switch_portas_switch_numero_idx
  ON switch_portas (switch_id, numero);
COMMENT ON INDEX switch_portas_switch_numero_idx IS
  'O número da porta é único dentro do switch.';

-- O vínculo do patch panel valida apenas o lado da frente e a existência da
-- porta do switch; não há mais tipo de porta a conferir.
CREATE OR REPLACE FUNCTION validar_vinculo_patch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_lado text;
  v_porta_switch uuid;
BEGIN
  SELECT p.lado INTO v_lado FROM patch_panel_portas p
    WHERE p.id = NEW.porta_patch_id AND p.usuario_id = NEW.usuario_id;
  SELECT sp.id INTO v_porta_switch FROM switch_portas sp
    WHERE sp.id = NEW.porta_switch_id AND sp.usuario_id = NEW.usuario_id;

  IF v_lado IS NULL OR v_porta_switch IS NULL THEN
    RAISE EXCEPTION 'Vínculo de patch panel com porta inválida'
      USING ERRCODE = '23503';
  END IF;
  IF v_lado <> 'frente' THEN
    RAISE EXCEPTION 'Somente a frente do patch panel liga a portas do switch'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS vinculos_patch_validar_bi ON vinculos_patch;
CREATE TRIGGER vinculos_patch_validar_bi
  BEFORE INSERT OR UPDATE ON vinculos_patch
  FOR EACH ROW EXECUTE FUNCTION validar_vinculo_patch();

COMMENT ON TABLE switch_portas IS
  'Portas de um switch. O estado visual (livre, em uso etc.) é calculado.';
COMMENT ON COLUMN switch_portas.ponto_id IS
  'Ponto de rede vinculado à porta do switch.';
COMMENT ON COLUMN switches.quantidade_portas IS
  'Quantidade de portas RJ45 do switch, de 1 a 96.';
