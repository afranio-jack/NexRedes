-- 011 — corrige ambiguidade de nomes na validação do vínculo do patch panel.
-- A função da migração 009 declarava variáveis `lado`/`tipo_porta` com o mesmo
-- nome das colunas consultadas; o PL/pgSQL rejeitava a referência. Nada é
-- apagado: apenas a função é recriada com nomes prefixados.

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
