-- 014 — um ponto de rede só pode ocupar uma porta no total.
-- As migrações 009/010 garantem a unicidade dentro de cada tabela de porta;
-- este gatilho fecha a lacuna entre switch_portas e patch_panel_portas.

CREATE OR REPLACE FUNCTION validar_ponto_unico_entre_portas()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.ponto_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM switch_portas p
    WHERE p.ponto_id = NEW.ponto_id AND p.id <> NEW.id
  ) OR EXISTS (
    SELECT 1 FROM patch_panel_portas p
    WHERE p.ponto_id = NEW.ponto_id AND p.id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'Ponto já vinculado a outra porta'
      USING ERRCODE = '23505', CONSTRAINT = 'pontos_rede_porta_unica';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS switch_portas_ponto_unico_trg ON switch_portas;
CREATE TRIGGER switch_portas_ponto_unico_trg
  BEFORE INSERT OR UPDATE OF ponto_id ON switch_portas
  FOR EACH ROW EXECUTE FUNCTION validar_ponto_unico_entre_portas();

DROP TRIGGER IF EXISTS patch_panel_portas_ponto_unico_trg ON patch_panel_portas;
CREATE TRIGGER patch_panel_portas_ponto_unico_trg
  BEFORE INSERT OR UPDATE OF ponto_id ON patch_panel_portas
  FOR EACH ROW EXECUTE FUNCTION validar_ponto_unico_entre_portas();

COMMENT ON FUNCTION validar_ponto_unico_entre_portas() IS
  'Impede que o mesmo ponto de rede seja usado por portas de tabelas diferentes.';
