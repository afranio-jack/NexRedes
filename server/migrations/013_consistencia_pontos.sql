-- 013 — consistência dos pontos e das portas de patch panel.
-- Nenhuma linha é apagada. Textos antigos ainda pendentes viram pontos
-- estruturados; portas faltantes são completadas pela quantidade cadastrada;
-- conflitos são avisados em NOTICE para revisão (o vínculo mais antigo vence).

-- ---------------------------------------------------------------------------
-- 1. Texto livre pendente → pontos_rede → ponto_id
-- ---------------------------------------------------------------------------

DO $$
DECLARE conflito record;
BEGIN
  FOR conflito IN
    WITH candidatos AS (
      SELECT p.usuario_id, r.sala_id, btrim(p.ponto_rede_identificacao) AS identificacao,
             p.id AS porta_id, p.criado_em
      FROM switch_portas p
      JOIN switches s ON s.id = p.switch_id AND s.usuario_id = p.usuario_id
      JOIN racks r ON r.id = s.rack_id AND r.usuario_id = s.usuario_id
      WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
      UNION ALL
      SELECT p.usuario_id, r.sala_id, btrim(p.ponto_rede_identificacao),
             p.id, p.criado_em
      FROM patch_panel_portas p
      JOIN patch_panels pp ON pp.id = p.patch_panel_id AND pp.usuario_id = p.usuario_id
      JOIN racks r ON r.id = pp.rack_id AND r.usuario_id = pp.usuario_id
      WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
    )
    SELECT usuario_id, identificacao,
           count(*) AS portas, min(criado_em) AS mais_antiga
    FROM candidatos
    GROUP BY usuario_id, identificacao
    HAVING count(*) > 1
  LOOP
    RAISE NOTICE 'CONFLITO DE PONTO (migração 013): usuario_id=%, identificação="%", % portas com texto livre; mantido o vínculo mais antigo (%)',
      conflito.usuario_id, conflito.identificacao, conflito.portas, conflito.mais_antiga;
  END LOOP;
END $$;

WITH candidatos AS (
  SELECT p.usuario_id, r.sala_id,
    btrim(p.ponto_rede_identificacao) AS identificacao,
    max(btrim(p.ponto_rede_local)) AS local,
    max(NULLIF(btrim(p.categoria_cabo), '')) AS categoria_cabo
  FROM switch_portas p
  JOIN switches s ON s.id = p.switch_id AND s.usuario_id = p.usuario_id
  JOIN racks r ON r.id = s.rack_id AND r.usuario_id = s.usuario_id
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
  GROUP BY p.usuario_id, r.sala_id, btrim(p.ponto_rede_identificacao)
  UNION
  SELECT p.usuario_id, r.sala_id, btrim(p.ponto_rede_identificacao),
    max(btrim(p.ponto_rede_local)), max(NULLIF(btrim(p.categoria_cabo), ''))
  FROM patch_panel_portas p
  JOIN patch_panels pp ON pp.id = p.patch_panel_id AND pp.usuario_id = p.usuario_id
  JOIN racks r ON r.id = pp.rack_id AND r.usuario_id = pp.usuario_id
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
  GROUP BY p.usuario_id, r.sala_id, btrim(p.ponto_rede_identificacao)
)
INSERT INTO pontos_rede (usuario_id, sala_id, identificacao, local, categoria_cabo, observacoes)
SELECT c.usuario_id, c.sala_id, c.identificacao, c.local,
  coalesce(c.categoria_cabo, ''), ''
FROM candidatos c
WHERE NOT EXISTS (
  SELECT 1 FROM pontos_rede pr
  WHERE pr.usuario_id = c.usuario_id
    AND lower(pr.identificacao) = lower(c.identificacao)
);

-- Prioridade: vínculo já registrado no ponto (0) e depois a porta mais
-- antiga (1). DISTINCT ON garante um único dono por ponto; o índice único
-- parcial é a última barreira.
WITH vinculos AS (
  SELECT pr.id AS ponto_id, p.id AS porta_id, 'switch' AS origem, 0 AS prioridade,
    p.criado_em, p.id AS ordenador
  FROM pontos_rede pr
  JOIN switch_portas p ON p.id = pr.switch_porta_id AND p.usuario_id = pr.usuario_id
  UNION ALL
  SELECT pr.id, p.id, 'patch', 0, p.criado_em, p.id
  FROM pontos_rede pr
  JOIN patch_panel_portas p ON p.id = pr.patch_panel_porta_id AND p.usuario_id = pr.usuario_id
  UNION ALL
  SELECT pr.id, p.id, 'switch', 1, p.criado_em, p.id
  FROM switch_portas p
  JOIN switches s ON s.id = p.switch_id AND s.usuario_id = p.usuario_id
  JOIN racks r ON r.id = s.rack_id AND r.usuario_id = s.usuario_id
  JOIN pontos_rede pr ON pr.usuario_id = p.usuario_id
    AND lower(pr.identificacao) = lower(btrim(p.ponto_rede_identificacao))
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
  UNION ALL
  SELECT pr.id, p.id, 'patch', 1, p.criado_em, p.id
  FROM patch_panel_portas p
  JOIN patch_panels pp ON pp.id = p.patch_panel_id AND pp.usuario_id = p.usuario_id
  JOIN racks r ON r.id = pp.rack_id AND r.usuario_id = pp.usuario_id
  JOIN pontos_rede pr ON pr.usuario_id = p.usuario_id
    AND lower(pr.identificacao) = lower(btrim(p.ponto_rede_identificacao))
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
), escolhidos AS (
  SELECT DISTINCT ON (ponto_id) ponto_id, porta_id, origem
  FROM vinculos
  ORDER BY ponto_id, prioridade, criado_em, ordenador
)
UPDATE switch_portas p
SET ponto_id = e.ponto_id
FROM escolhidos e
WHERE p.id = e.porta_id AND e.origem = 'switch' AND p.ponto_id IS NULL;

WITH vinculos AS (
  SELECT pr.id AS ponto_id, p.id AS porta_id, 'switch' AS origem, 0 AS prioridade,
    p.criado_em, p.id AS ordenador
  FROM pontos_rede pr
  JOIN switch_portas p ON p.id = pr.switch_porta_id AND p.usuario_id = pr.usuario_id
  UNION ALL
  SELECT pr.id, p.id, 'patch', 0, p.criado_em, p.id
  FROM pontos_rede pr
  JOIN patch_panel_portas p ON p.id = pr.patch_panel_porta_id AND p.usuario_id = pr.usuario_id
  UNION ALL
  SELECT pr.id, p.id, 'switch', 1, p.criado_em, p.id
  FROM switch_portas p
  JOIN switches s ON s.id = p.switch_id AND s.usuario_id = p.usuario_id
  JOIN racks r ON r.id = s.rack_id AND r.usuario_id = s.usuario_id
  JOIN pontos_rede pr ON pr.usuario_id = p.usuario_id
    AND lower(pr.identificacao) = lower(btrim(p.ponto_rede_identificacao))
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
  UNION ALL
  SELECT pr.id, p.id, 'patch', 1, p.criado_em, p.id
  FROM patch_panel_portas p
  JOIN patch_panels pp ON pp.id = p.patch_panel_id AND pp.usuario_id = p.usuario_id
  JOIN racks r ON r.id = pp.rack_id AND r.usuario_id = pp.usuario_id
  JOIN pontos_rede pr ON pr.usuario_id = p.usuario_id
    AND lower(pr.identificacao) = lower(btrim(p.ponto_rede_identificacao))
  WHERE p.ponto_id IS NULL AND btrim(p.ponto_rede_identificacao) <> ''
), escolhidos AS (
  SELECT DISTINCT ON (ponto_id) ponto_id, porta_id, origem
  FROM vinculos
  ORDER BY ponto_id, prioridade, criado_em, ordenador
)
UPDATE patch_panel_portas p
SET ponto_id = e.ponto_id
FROM escolhidos e
WHERE p.id = e.porta_id AND e.origem = 'patch' AND p.ponto_id IS NULL;

-- ---------------------------------------------------------------------------
-- 2. Frontal e verso: completa portas faltantes conforme quantidade_portas
-- ---------------------------------------------------------------------------

INSERT INTO patch_panel_portas (usuario_id, patch_panel_id, numero, lado, categoria_cabo, historico)
SELECT pp.usuario_id, pp.id, g.numero, l.lado, pp.categoria_cabo, '[]'::jsonb
FROM patch_panels pp
CROSS JOIN LATERAL generate_series(1, pp.quantidade_portas) AS g(numero)
CROSS JOIN (VALUES ('frente'), ('verso')) AS l(lado)
WHERE NOT EXISTS (
  SELECT 1 FROM patch_panel_portas p
  WHERE p.patch_panel_id = pp.id AND p.lado = l.lado AND p.numero = g.numero
)
ON CONFLICT (patch_panel_id, lado, numero) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Regras de integração reforçadas no banco
-- ---------------------------------------------------------------------------

-- Ponto de rede só em RJ45: nunca em slot SFP.
ALTER TABLE switch_portas
  DROP CONSTRAINT IF EXISTS switch_portas_ponto_nao_sfp_check;
ALTER TABLE switch_portas
  ADD CONSTRAINT switch_portas_ponto_nao_sfp_check
  CHECK (tipo <> 'sfp' OR ponto_id IS NULL) NOT VALID;
ALTER TABLE switch_portas VALIDATE CONSTRAINT switch_portas_ponto_nao_sfp_check;

-- Identificação de ponto única por usuário. Se já houver duplicatas legadas,
-- elas são apenas avisadas — nenhuma linha é removida.
DO $$
DECLARE conflitos integer;
BEGIN
  SELECT count(*) INTO conflitos
  FROM (
    SELECT 1 FROM pontos_rede
    GROUP BY usuario_id, lower(identificacao)
    HAVING count(*) > 1
  ) duplicatas;

  IF conflitos = 0 THEN
    CREATE UNIQUE INDEX IF NOT EXISTS pontos_rede_usuario_identificacao_uniq
      ON pontos_rede (usuario_id, lower(identificacao));
  ELSE
    RAISE NOTICE 'CONFLITO DE PONTO (migração 013): % identificação(ões) repetida(s) para o mesmo usuário; índice único por usuário não criado', conflitos;
  END IF;
END $$;

COMMENT ON COLUMN switch_portas.ponto_id IS
  'Ponto de rede vinculado à porta RJ45; nunca usado em slots SFP (migração 013).';
COMMENT ON COLUMN patch_panel_portas.ponto_id IS
  'Ponto de rede vinculado ao verso (ou outra porta RJ45) do patch panel.';
