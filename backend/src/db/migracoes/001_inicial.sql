-- Tabelas da plataforma. Ver README, seção 4.

CREATE TABLE usuarios (
  id                     SERIAL PRIMARY KEY,
  nome                   TEXT NOT NULL CHECK (length(nome) BETWEEN 1 AND 100),
  email                  TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) <= 254),
  senha_hash             TEXT NOT NULL,
  papel                  TEXT NOT NULL CHECK (papel IN ('aluno', 'admin')),
  matricula              TEXT UNIQUE CHECK (matricula ~ '^[0-9]{10,}$'),
  celular                TEXT CHECK (celular ~ '^[1-9][1-9][0-9]{8,9}$'),
  foto                   TEXT,                -- JPEG 256x256 em data URL (o disco do Render é apagado a cada deploy)
  termo_foto_em          TIMESTAMPTZ,
  termo_foto_versao      TEXT,
  vencimento             DATE,                -- próximo vencimento da mensalidade (só aluno)
  limite_aparelhos       INTEGER CHECK (limite_aparelhos BETWEEN 1 AND 10),
  ultimo_acesso          TIMESTAMPTZ,
  saiu                   BOOLEAN NOT NULL DEFAULT TRUE,
  acesso_enviado_em      TIMESTAMPTZ,
  acesso_enviado_por     TEXT CHECK (acesso_enviado_por IN ('email', 'gmail', 'whatsapp')),
  senha_acesso_cifrada   TEXT,                -- senha do cadastro criptografada, só até o primeiro login
  token_versao           INTEGER NOT NULL DEFAULT 0, -- sobe ao trocar a senha: derruba os logins antigos
  criado_em              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE pagamentos (
  id              SERIAL PRIMARY KEY,
  usuario_id      INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  pago_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  vencimento_novo DATE NOT NULL,
  registrado_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL
);
CREATE INDEX pagamentos_usuario ON pagamentos(usuario_id);

CREATE TABLE aparelhos (
  usuario_id      INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  aparelho_id     TEXT NOT NULL CHECK (length(aparelho_id) BETWEEN 8 AND 100),
  nome            TEXT NOT NULL CHECK (length(nome) <= 60),
  primeiro_acesso TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_acesso   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, aparelho_id)
);

CREATE TABLE codigos_aparelho (
  usuario_id  INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  codigo_hash TEXT NOT NULL,
  expira_em   TIMESTAMPTZ NOT NULL,
  tentativas  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE pedidos_codigo (
  usuario_id    INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  aparelho_id   TEXT NOT NULL,
  aparelho_nome TEXT NOT NULL,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE questoes (
  id          TEXT PRIMARY KEY,              -- enem-<ano>-<numero>[-<lingua>]
  prova       TEXT NOT NULL DEFAULT 'enem',
  ano         INTEGER NOT NULL,
  numero      INTEGER NOT NULL,
  lingua      TEXT CHECK (lingua IN ('ingles', 'espanhol')),
  area        TEXT,
  assunto     TEXT,
  dificuldade TEXT NOT NULL DEFAULT 'medio' CHECK (dificuldade IN ('facil', 'medio', 'dificil')),
  dados       JSONB NOT NULL,                -- a questão como a tela usa, SEM o gabarito
  gabarito    CHAR(1) NOT NULL CHECK (gabarito IN ('A', 'B', 'C', 'D', 'E')),
  ativa       BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX questoes_ano ON questoes(ano, lingua);

CREATE TABLE respostas (
  id            SERIAL PRIMARY KEY,
  usuario_id    INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  questao_id    TEXT NOT NULL REFERENCES questoes(id),
  alternativa   CHAR(1) NOT NULL CHECK (alternativa IN ('A', 'B', 'C', 'D', 'E')),
  correta       BOOLEAN NOT NULL,
  pontos        INTEGER NOT NULL,
  prova         TEXT NOT NULL CHECK (prova IN ('enem', 'simulado')),
  respondida_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, questao_id)            -- cada questão só uma vez por aluno
);
CREATE INDEX respostas_usuario ON respostas(usuario_id);
