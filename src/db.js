// Ligação à base de dados SQLite (módulo nativo node:sqlite, Node 22+).

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

// Caminho por omissão; pode ser alterado com a variável de ambiente DB_PATH.
// Usa ":memory:" para uma base temporária (testes).
const CAMINHO_POR_OMISSAO = path.join(__dirname, "..", "data", "taskflow.db");

function abrirBaseDados(caminho = process.env.DB_PATH || CAMINHO_POR_OMISSAO) {
  if (caminho !== ":memory:") {
    fs.mkdirSync(path.dirname(caminho), { recursive: true });
  }

  const db = new DatabaseSync(caminho);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tarefas (
      id          TEXT PRIMARY KEY,
      titulo      TEXT NOT NULL CHECK (length(titulo) BETWEEN 1 AND 120),
      prioridade  TEXT NOT NULL CHECK (prioridade IN ('baixa', 'media', 'alta')),
      prazo       TEXT NOT NULL DEFAULT '',
      estado      TEXT NOT NULL CHECK (estado IN ('pendente', 'em_progresso', 'concluida')),
      criada_em   TEXT NOT NULL,
      atualizada_em TEXT NOT NULL
    )
  `);

  return db;
}

module.exports = { abrirBaseDados, CAMINHO_POR_OMISSAO };
