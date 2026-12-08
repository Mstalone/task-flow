const test = require("node:test");
const assert = require("node:assert/strict");

const { criarTarefa, validarTarefa } = require("../src/tarefas");

test("Deve criar uma tarefa com estado pendente", () => {
  const tarefa = criarTarefa("Estudar para o exame");

  assert.equal(tarefa.titulo, "Estudar para o exame");
  assert.equal(tarefa.estado, "pendente");
});

test("Não deve permitir criar tarefas sem título", () => {
  assert.throws(() => criarTarefa(""), {
    message: "O título da tarefa é obrigatório."
  });
});

test("Deve aplicar valores por omissão de prioridade e prazo", () => {
  const tarefa = criarTarefa("Ler capítulo 3");

  assert.equal(tarefa.prioridade, "media");
  assert.equal(tarefa.prazo, "");
});

test("Deve remover espaços à volta do título", () => {
  assert.equal(criarTarefa("   Limpar a casa  ").titulo, "Limpar a casa");
});

test("Deve aceitar prioridade, prazo e estado válidos", () => {
  const tarefa = validarTarefa({
    titulo: "Entregar relatório",
    prioridade: "alta",
    prazo: "2026-12-20",
    estado: "em_progresso"
  });

  assert.deepEqual(tarefa, {
    titulo: "Entregar relatório",
    prioridade: "alta",
    prazo: "2026-12-20",
    estado: "em_progresso"
  });
});

test("Deve rejeitar títulos com mais de 120 caracteres", () => {
  assert.throws(() => criarTarefa("a".repeat(121)), /120 caracteres/);
  assert.doesNotThrow(() => criarTarefa("a".repeat(120)));
});

test("Deve rejeitar prioridade e estado desconhecidos", () => {
  assert.throws(
    () => validarTarefa({ titulo: "x", prioridade: "urgente" }),
    { message: "A prioridade é inválida." }
  );
  assert.throws(
    () => validarTarefa({ titulo: "x", estado: "feito" }),
    { message: "O estado é inválido." }
  );
});

test("Deve rejeitar prazos com formato errado ou datas impossíveis", () => {
  for (const prazo of ["20/12/2026", "2026-12-2", "amanhã", "2026-02-31"]) {
    assert.throws(
      () => validarTarefa({ titulo: "x", prazo }),
      /prazo é inválido/,
      `devia rejeitar o prazo "${prazo}"`
    );
  }
});

test("Deve rejeitar dados que não sejam um objeto", () => {
  for (const dados of [null, undefined, "texto", 42, []]) {
    assert.throws(() => validarTarefa(dados), /dados da tarefa são inválidos/);
  }
});
