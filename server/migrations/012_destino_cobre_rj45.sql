-- 012 — permite que um slot SFP com módulo Cobre RJ45 conecte a uma porta
-- RJ45 livre de OUTRO switch. Nenhum dado é alterado: apenas a função de
-- validação é recriada. SFP↔SFP continua exigindo módulo nos dois lados.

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

  -- switch_portas só referencia switches; a checagem abaixo garante que a
  -- ligação é sempre entre equipamentos diferentes.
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
