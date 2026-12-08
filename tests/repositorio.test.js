const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { abrirBaseDados } = require("../src/db");
const { criarRepositorio } = require("../src/repositorio");

// Cada teste usa uma base de dados nova, em memória
function novoRepositorio() {
  return criarRepositorio(abrirBaseDados(":memory:"));
}

test("Deve criar uma tarefa e devolvê-la com id e datas", () => {
  const repo = novoRepositorio();

  const tarefa = repo.criar({ titulo: "Estudar", prioridade: "alta" });

  assert.match(tarefa.id, /^[0-9a-f-]{36}$/);
  assert.equal(tarefa.titulo, "Estudar");
  assert.equal(tarefa.prioridade, "alta");
  assert.equal(tarefa.estado, "pendente");
  assert.ok(tarefa.criada_em);
  assert.equal(tarefa.criada_em, tarefa.atualizada_em);
});

test("Deve listar as tarefas pela ordem de criação", () => {
  const repo = novoRepositorio();

  repo.criar({ titulo: "Primeira" });
  repo.criar({ titulo: "Segunda" });
  repo.criar({ titulo: "Terceira" });

  assert.deepEqual(
    repo.listar().map(t => t.titulo),
    ["Primeira", "Segunda", "Terceira"]
  );
});

test("Deve obter uma tarefa pelo id e devolver null se não existir", () => {
  const repo = novoRepositorio();
  const criada = repo.criar({ titulo: "Existe" });

  assert.equal(repo.obter(criada.id).titulo, "Existe");
  assert.equal(repo.obter("id-inexistente"), null);
});

test("Deve atualizar só os campos recebidos", () => {
  const repo = novoRepositorio();
  const criada = repo.criar({
    titulo: "Rascunho",
    prioridade: "baixa",
    prazo: "2026-12-30"
  });

  const atualizada = repo.atualizar(criada.id, { estado: "concluida" });

  assert.equal(atualizada.estado, "concluida");
  assert.equal(atualizada.titulo, "Rascunho");
  assert.equal(atualizada.prioridade, "baixa");
  assert.equal(atualizada.prazo, "2026-12-30");
  assert.equal(atualizada.criada_em, criada.criada_em);
});

test("Não deve atualizar com dados inválidos nem alterar a tarefa", () => {
  const repo = novoRepositorio();
  const criada = repo.criar({ titulo: "Original" });

  assert.throws(() => repo.atualizar(criada.id, { titulo: "   " }));
  assert.equal(repo.obter(criada.id).titulo, "Original");
});

test("Deve devolver null ao atualizar uma tarefa inexistente", () => {
  const repo = novoRepositorio();

  assert.equal(repo.atualizar("nao-existe", { titulo: "x" }), null);
});

test("Deve eliminar uma tarefa", () => {
  const repo = novoRepositorio();
  const criada = repo.criar({ titulo: "Apagar" });

  assert.equal(repo.eliminar(criada.id), true);
  assert.equal(repo.obter(criada.id), null);
  assert.equal(repo.eliminar(criada.id), false);
});

test("Não deve criar tarefas com dados inválidos", () => {
  const repo = novoRepositorio();

  assert.throws(() => repo.criar({ titulo: "" }));
  assert.throws(() => repo.criar({ titulo: "x", prioridade: "urgente" }));
  assert.equal(repo.listar().length, 0);
});

test("Deve tratar texto de SQL como simples texto (sem injeção)", () => {
  const repo = novoRepositorio();
  const malicioso = "x'); DROP TABLE tarefas; --";

  const criada = repo.criar({ titulo: malicioso });

  assert.equal(repo.obter(criada.id).titulo, malicioso);
  assert.equal(repo.obter("' OR '1'='1"), null);
  assert.equal(repo.listar().length, 1);
});

test("As restrições da base de dados recusam valores fora das regras", () => {
  const db = abrirBaseDados(":memory:");

  assert.throws(() =>
    db
      .prepare(
        "INSERT INTO tarefas VALUES ('1', 't', 'urgente', '', 'pendente', 'a', 'a')"
      )
      .run()
  );
});

test("Os dados persistem num ficheiro depois de reabrir a base de dados", () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "taskflow-"));
  const ficheiro = path.join(pasta, "subpasta", "teste.db");

  try {
    const db1 = abrirBaseDados(ficheiro);
    criarRepositorio(db1).criar({ titulo: "Sobrevive ao reinício" });
    db1.close();

    const db2 = abrirBaseDados(ficheiro);
    const tarefas = criarRepositorio(db2).listar();
    db2.close();

    assert.equal(tarefas.length, 1);
    assert.equal(tarefas[0].titulo, "Sobrevive ao reinício");
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});
