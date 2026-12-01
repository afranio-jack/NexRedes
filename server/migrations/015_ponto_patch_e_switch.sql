-- 015 — o ponto de rede pode ocupar uma porta do patch panel E uma porta do
-- switch ao mesmo tempo.
--
-- O modelo do NexRedes representa a cadeia de um ponto de rede como:
--   ponto → verso do patch panel → (frente) → porta RJ45 do switch
-- Por isso o mesmo ponto_id é gravado em UMA porta de cada tabela. A regra
-- criada pela migração 014 proibia essa própria cadeia e fazia qualquer
-- gravação de salas falhar com "Ponto já vinculado a outra porta" sempre que
-- uma porta de switch precisava ser vinculada a um ponto que já estava no
-- verso do patch panel.
--
-- A unicidade correta continua garantida pelos índices parciais da migração
-- 009: no máximo uma porta de switch e no máximo uma porta de patch panel por
-- ponto. Nenhum dado é apagado por esta migração.

DROP TRIGGER IF EXISTS switch_portas_ponto_unico_trg ON switch_portas;
DROP TRIGGER IF EXISTS patch_panel_portas_ponto_unico_trg ON patch_panel_portas;
DROP FUNCTION IF EXISTS validar_ponto_unico_entre_portas();

COMMENT ON INDEX switch_portas_ponto_id_uniq IS
  'Um ponto de rede ocupa no máximo uma porta de switch (o lado do switch da cadeia).';
COMMENT ON INDEX patch_panel_portas_ponto_id_uniq IS
  'Um ponto de rede ocupa no máximo uma porta de patch panel (o verso da cadeia).';
