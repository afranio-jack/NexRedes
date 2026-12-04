-- Rollback da migração 017 (cabos diretos entre portas de switches).
--
-- Uso: npm run db:rollback -- 017_vinculos_switch.down.sql
--
-- Remove apenas a estrutura criada pela 017. Nenhuma outra tabela ou vínculo
-- de patch panel é afetado. O arquivo roda inteiro em uma única transação.

DROP TRIGGER IF EXISTS vinculos_switch_validar_bi ON vinculos_switch;
DROP FUNCTION IF EXISTS validar_vinculo_switch();
DROP TABLE IF EXISTS vinculos_switch;
