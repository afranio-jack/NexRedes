-- 007 — isolamento entre usuários nas referências.
-- FKs antigas ligam apenas por id. Com isso, um registro poderia apontar para
-- um pai de outro usuário se alguma camada acima do banco falhasse. Agora toda
-- referência entre tabelas exige que pai e filho tenham o mesmo usuario_id.

-- Um id é globalmente único, mas a chave (id, usuario_id) é a que as FKs
-- compostas exigem. Isso não altera a chave primária nem a unicidade atual.
ALTER TABLE salas              ADD CONSTRAINT salas_id_usuario_uniq              UNIQUE (id, usuario_id);
ALTER TABLE racks              ADD CONSTRAINT racks_id_usuario_uniq              UNIQUE (id, usuario_id);
ALTER TABLE switches           ADD CONSTRAINT switches_id_usuario_uniq           UNIQUE (id, usuario_id);
ALTER TABLE patch_panels       ADD CONSTRAINT patch_panels_id_usuario_uniq       UNIQUE (id, usuario_id);
ALTER TABLE switch_portas      ADD CONSTRAINT switch_portas_id_usuario_uniq      UNIQUE (id, usuario_id);
ALTER TABLE patch_panel_portas ADD CONSTRAINT patch_panel_portas_id_usuario_uniq UNIQUE (id, usuario_id);
ALTER TABLE pontos_rede        ADD CONSTRAINT pontos_rede_id_usuario_uniq        UNIQUE (id, usuario_id);
ALTER TABLE falhas             ADD CONSTRAINT falhas_id_usuario_uniq             UNIQUE (id, usuario_id);

-- Salas, racks e equipamentos.
ALTER TABLE racks
  ADD CONSTRAINT racks_sala_usuario_fk
  FOREIGN KEY (sala_id, usuario_id) REFERENCES salas (id, usuario_id) ON DELETE CASCADE;
ALTER TABLE falhas
  ADD CONSTRAINT falhas_sala_usuario_fk
  FOREIGN KEY (sala_id, usuario_id) REFERENCES salas (id, usuario_id) ON DELETE CASCADE;
ALTER TABLE equipamentos_sala
  ADD CONSTRAINT equipamentos_sala_sala_usuario_fk
  FOREIGN KEY (sala_id, usuario_id) REFERENCES salas (id, usuario_id) ON DELETE CASCADE;
ALTER TABLE pontos_rede
  ADD CONSTRAINT pontos_rede_sala_usuario_fk
  FOREIGN KEY (sala_id, usuario_id) REFERENCES salas (id, usuario_id) ON DELETE CASCADE;
ALTER TABLE switches
  ADD CONSTRAINT switches_rack_usuario_fk
  FOREIGN KEY (rack_id, usuario_id) REFERENCES racks (id, usuario_id) ON DELETE CASCADE;
ALTER TABLE patch_panels
  ADD CONSTRAINT patch_panels_rack_usuario_fk
  FOREIGN KEY (rack_id, usuario_id) REFERENCES racks (id, usuario_id) ON DELETE CASCADE;

-- Portas: o vínculo opcional com falha só limpa a coluna da falha (usuario_id
-- continua obrigatório). O mesmo vale para os vínculos entre portas e pontos.
ALTER TABLE switch_portas
  ADD CONSTRAINT switch_portas_switch_usuario_fk
  FOREIGN KEY (switch_id, usuario_id) REFERENCES switches (id, usuario_id) ON DELETE CASCADE;
ALTER TABLE switch_portas
  ADD CONSTRAINT switch_portas_falha_usuario_fk
  FOREIGN KEY (falha_id, usuario_id) REFERENCES falhas (id, usuario_id) ON DELETE SET NULL (falha_id);
ALTER TABLE patch_panel_portas
  ADD CONSTRAINT patch_panel_portas_painel_usuario_fk
  FOREIGN KEY (patch_panel_id, usuario_id) REFERENCES patch_panels (id, usuario_id) ON DELETE CASCADE;
ALTER TABLE patch_panel_portas
  ADD CONSTRAINT patch_panel_portas_switch_porta_usuario_fk
  FOREIGN KEY (switch_porta_id, usuario_id) REFERENCES switch_portas (id, usuario_id) ON DELETE SET NULL (switch_porta_id);
ALTER TABLE patch_panel_portas
  ADD CONSTRAINT patch_panel_portas_falha_usuario_fk
  FOREIGN KEY (falha_id, usuario_id) REFERENCES falhas (id, usuario_id) ON DELETE SET NULL (falha_id);
ALTER TABLE pontos_rede
  ADD CONSTRAINT pontos_rede_patch_porta_usuario_fk
  FOREIGN KEY (patch_panel_porta_id, usuario_id) REFERENCES patch_panel_portas (id, usuario_id) ON DELETE SET NULL (patch_panel_porta_id);
ALTER TABLE pontos_rede
  ADD CONSTRAINT pontos_rede_switch_porta_usuario_fk
  FOREIGN KEY (switch_porta_id, usuario_id) REFERENCES switch_portas (id, usuario_id) ON DELETE SET NULL (switch_porta_id);

-- Histórico de testes guarda snapshots, mas os ids opcionais também precisam
-- pertencer ao mesmo usuário enquanto existirem.
ALTER TABLE testes_certificacao
  ADD CONSTRAINT testes_ponto_usuario_fk
  FOREIGN KEY (ponto_rede_id, usuario_id) REFERENCES pontos_rede (id, usuario_id) ON DELETE SET NULL (ponto_rede_id);
ALTER TABLE testes_certificacao
  ADD CONSTRAINT testes_sala_usuario_fk
  FOREIGN KEY (sala_id, usuario_id) REFERENCES salas (id, usuario_id) ON DELETE SET NULL (sala_id);

-- Defesa em profundidade na validação de posição: a função agora exige que o
-- rack pertença ao mesmo usuário do equipamento, além da checagem de U livre.
CREATE OR REPLACE FUNCTION validar_posicao_rack()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  altura integer;
  conflito integer;
BEGIN
  SELECT altura_u INTO altura
    FROM racks
   WHERE id = NEW.rack_id AND usuario_id = NEW.usuario_id;
  IF altura IS NULL THEN
    RAISE EXCEPTION 'Rack % não encontrado para este usuário', NEW.rack_id;
  END IF;

  IF NEW.posicao_u < 1 OR NEW.posicao_u > altura THEN
    RAISE EXCEPTION 'Posição U% fora do rack (1 a U%)', NEW.posicao_u, altura;
  END IF;

  IF TG_TABLE_NAME = 'switches' THEN
    SELECT count(*) INTO conflito
      FROM patch_panels
     WHERE rack_id = NEW.rack_id AND usuario_id = NEW.usuario_id
       AND posicao_u = NEW.posicao_u AND id <> NEW.id;
  ELSE
    SELECT count(*) INTO conflito
      FROM switches
     WHERE rack_id = NEW.rack_id AND usuario_id = NEW.usuario_id
       AND posicao_u = NEW.posicao_u AND id <> NEW.id;
  END IF;

  IF conflito > 0 THEN
    RAISE EXCEPTION 'Já existe um equipamento na posição U% deste rack', NEW.posicao_u;
  END IF;

  RETURN NEW;
END;
$$;

-- Explicação das novas restrições, em linguagem simples.
COMMENT ON CONSTRAINT salas_id_usuario_uniq ON salas IS
  'Garante que a dupla id/usuário seja única; usada pelas FKs compostas do isolamento.';
COMMENT ON CONSTRAINT racks_sala_usuario_fk ON racks IS
  'O rack só pode pertencer a uma sala do mesmo usuário.';
COMMENT ON CONSTRAINT switches_rack_usuario_fk ON switches IS
  'O switch só pode ser instalado em um rack do mesmo usuário.';
COMMENT ON CONSTRAINT patch_panels_rack_usuario_fk ON patch_panels IS
  'O patch panel só pode ser instalado em um rack do mesmo usuário.';
COMMENT ON CONSTRAINT pontos_rede_switch_porta_usuario_fk ON pontos_rede IS
  'A porta de switch ligada ao ponto deve ser do mesmo usuário.';
COMMENT ON CONSTRAINT testes_ponto_usuario_fk ON testes_certificacao IS
  'O ponto testado registrado no histórico deve ser do mesmo usuário.';
