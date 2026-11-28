-- NexRedes — esquema inicial no Neon/PostgreSQL.
-- Agregados (racks, equipamentos, portas, pontos e falhas) são gravados como
-- jsonb dentro da sala porque as camadas de dados já salvam a sala inteira de
-- uma vez. Entidades de topo (usuário, sala, teste, modelo de etiqueta e
-- configuração) são tabelas relacionadas por dono, com chaves estrangeiras.

CREATE TABLE IF NOT EXISTS nexredes_migracoes (
  versao text PRIMARY KEY,
  aplicada_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nexredes_usuarios (
  username text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS nexredes_usuarios_email_idx
  ON nexredes_usuarios (email);

CREATE TABLE IF NOT EXISTS nexredes_sessoes (
  token_hash text PRIMARY KEY,
  username text NOT NULL REFERENCES nexredes_usuarios (username) ON DELETE CASCADE,
  criado_em timestamptz NOT NULL DEFAULT now(),
  expira_em timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS nexredes_sessoes_username_idx
  ON nexredes_sessoes (username);

CREATE TABLE IF NOT EXISTS nexredes_salas (
  dono text NOT NULL REFERENCES nexredes_usuarios (username) ON DELETE CASCADE,
  id text NOT NULL,
  dados jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dono, id)
);

CREATE INDEX IF NOT EXISTS nexredes_salas_dados_idx
  ON nexredes_salas USING gin (dados jsonb_path_ops);

CREATE TABLE IF NOT EXISTS nexredes_testes (
  dono text NOT NULL REFERENCES nexredes_usuarios (username) ON DELETE CASCADE,
  id text NOT NULL,
  sala_id text,
  dados jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dono, id)
);

-- sala_id é snapshot do teste: testes sobrevivem à exclusão da sala,
-- por isso não há chave estrangeira para nexredes_salas.
CREATE INDEX IF NOT EXISTS nexredes_testes_sala_idx
  ON nexredes_testes (dono, sala_id);

CREATE INDEX IF NOT EXISTS nexredes_testes_dados_idx
  ON nexredes_testes USING gin (dados jsonb_path_ops);

CREATE TABLE IF NOT EXISTS nexredes_modelos_etiqueta (
  dono text NOT NULL REFERENCES nexredes_usuarios (username) ON DELETE CASCADE,
  id text NOT NULL,
  dados jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dono, id)
);

CREATE INDEX IF NOT EXISTS nexredes_modelos_etiqueta_dados_idx
  ON nexredes_modelos_etiqueta USING gin (dados jsonb_path_ops);

CREATE TABLE IF NOT EXISTS nexredes_config (
  dono text PRIMARY KEY REFERENCES nexredes_usuarios (username) ON DELETE CASCADE,
  dados jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
