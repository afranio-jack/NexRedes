-- 010 — permite gravar portas e pontos na mesma transação, em qualquer ordem.
-- O vínculo é circular: a porta aponta para o ponto (ponto_id) e o ponto pode
-- apontar para a porta (patch_panel_porta_id / switch_porta_id). Tornar a FK
-- nova deferível evita exigir uma ordem artificial de inserção; a integridade
-- continua sendo conferida no COMMIT, sem liberar registros órfãos.

ALTER TABLE switch_portas DROP CONSTRAINT IF EXISTS switch_portas_ponto_usuario_fk;
ALTER TABLE switch_portas ADD CONSTRAINT switch_portas_ponto_usuario_fk
  FOREIGN KEY (ponto_id, usuario_id)
  REFERENCES pontos_rede (id, usuario_id)
  ON DELETE SET NULL (ponto_id)
  DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE patch_panel_portas DROP CONSTRAINT IF EXISTS patch_panel_portas_ponto_usuario_fk;
ALTER TABLE patch_panel_portas ADD CONSTRAINT patch_panel_portas_ponto_usuario_fk
  FOREIGN KEY (ponto_id, usuario_id)
  REFERENCES pontos_rede (id, usuario_id)
  ON DELETE SET NULL (ponto_id)
  DEFERRABLE INITIALLY DEFERRED;
