-- 005 — arquiva as tabelas antigas do modelo jsonb.
-- Elas não são mais usadas pelo código. Renomear (em vez de excluir) mantém
-- uma cópia de segurança no próprio banco; a exclusão definitiva só deve
-- acontecer depois de uma validação explícita.

ALTER TABLE IF EXISTS nexredes_usuarios RENAME TO legado_nexredes_usuarios;
ALTER TABLE IF EXISTS nexredes_sessoes RENAME TO legado_nexredes_sessoes;
ALTER TABLE IF EXISTS nexredes_salas RENAME TO legado_nexredes_salas;
ALTER TABLE IF EXISTS nexredes_testes RENAME TO legado_nexredes_testes;
ALTER TABLE IF EXISTS nexredes_modelos_etiqueta RENAME TO legado_nexredes_modelos_etiqueta;
ALTER TABLE IF EXISTS nexredes_config RENAME TO legado_nexredes_config;
ALTER TABLE IF EXISTS nexredes_migracoes RENAME TO legado_nexredes_migracoes;

COMMENT ON TABLE legado_nexredes_usuarios IS
  'Arquivo do modelo antigo (jsonb). Não é mais lida pelo aplicativo.';
COMMENT ON TABLE legado_nexredes_sessoes IS
  'Arquivo do modelo antigo (jsonb). Não é mais lida pelo aplicativo.';
COMMENT ON TABLE legado_nexredes_salas IS
  'Arquivo do modelo antigo (jsonb). Não é mais lida pelo aplicativo.';
COMMENT ON TABLE legado_nexredes_testes IS
  'Arquivo do modelo antigo (jsonb). Não é mais lida pelo aplicativo.';
COMMENT ON TABLE legado_nexredes_modelos_etiqueta IS
  'Arquivo do modelo antigo (jsonb). Não é mais lida pelo aplicativo.';
COMMENT ON TABLE legado_nexredes_config IS
  'Arquivo do modelo antigo (jsonb). Não é mais lida pelo aplicativo.';
COMMENT ON TABLE legado_nexredes_migracoes IS
  'Arquivo do controle de migrações antigo. O controle atual é a tabela migracoes.';
