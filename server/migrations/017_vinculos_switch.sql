-- 017 — cabo direto entre portas de switches diferentes.
--
-- O modelo passa a permitir que uma porta de switch seja ligada diretamente a
-- outra porta de switch (uplink), sem patch panel no meio. O vínculo é único
-- e aparece nos dois lados, como em vinculos_patch:
--   porta_a_id ↔ porta_b_id  (switches diferentes, mesmo usuário)
--
-- A frente do patch panel continua usando vinculos_patch (trigger da 016).
-- Nenhum dado existente é apagado por esta migração.

CREATE TABLE IF NOT EXISTS vinculos_switch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  porta_a_id uuid NOT NULL,
  porta_b_id uuid NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vinculos_switch_portas_diferentes_check
    CHECK (porta_a_id <> porta_b_id),
  CONSTRAINT vinculos_switch_porta_a_usuario_uniq
    UNIQUE (porta_a_id, usuario_id),
  CONSTRAINT vinculos_switch_porta_b_usuario_uniq
    UNIQUE (porta_b_id, usuario_id),
  CONSTRAINT vinculos_switch_porta_a_usuario_fk
    FOREIGN KEY (porta_a_id, usuario_id)
    REFERENCES switch_portas (id, usuario_id) ON DELETE CASCADE,
  CONSTRAINT vinculos_switch_porta_b_usuario_fk
    FOREIGN KEY (porta_b_id, usuario_id)
    REFERENCES switch_portas (id, usuario_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS vinculos_switch_porta_a_idx
  ON vinculos_switch (porta_a_id);
CREATE UNIQUE INDEX IF NOT EXISTS vinculos_switch_porta_b_idx
  ON vinculos_switch (porta_b_id);
CREATE INDEX IF NOT EXISTS vinculos_switch_usuario_idx
  ON vinculos_switch (usuario_id);

-- Cada porta pertence a exatamente um switch; o cabo direto só faz sentido
-- entre switches diferentes. O par é gravado sempre com a porta menor em
-- porta_a_id (feito pelo servidor), por isso a checagem de ordem não entra.
CREATE OR REPLACE FUNCTION validar_vinculo_switch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_switch_a uuid;
  v_switch_b uuid;
BEGIN
  SELECT sp.switch_id INTO v_switch_a FROM switch_portas sp
    WHERE sp.id = NEW.porta_a_id AND sp.usuario_id = NEW.usuario_id;
  SELECT sp.switch_id INTO v_switch_b FROM switch_portas sp
    WHERE sp.id = NEW.porta_b_id AND sp.usuario_id = NEW.usuario_id;

  IF v_switch_a IS NULL OR v_switch_b IS NULL THEN
    RAISE EXCEPTION 'Vínculo de switch com porta inválida'
      USING ERRCODE = '23503';
  END IF;
  IF v_switch_a = v_switch_b THEN
    RAISE EXCEPTION 'Cabo direto só liga portas de switches diferentes'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS vinculos_switch_validar_bi ON vinculos_switch;
CREATE TRIGGER vinculos_switch_validar_bi
  BEFORE INSERT OR UPDATE ON vinculos_switch
  FOR EACH ROW EXECUTE FUNCTION validar_vinculo_switch();

COMMENT ON TABLE vinculos_switch IS
  'Cabo direto entre portas de switches diferentes; aparece nos dois lados.';
