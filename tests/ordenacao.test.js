const test = require("node:test");
const assert = require("node:assert/strict");

const {
  CRITERIOS,
  dataLocalIso,
  diasAteAoPrazo,
  estaAtrasada,
  descreverPrazoRelativo,
  ordenarTarefas
} = require("../public/ordenacao");

// Data fixa (meio-dia, hora local) para os testes não dependerem do dia em que correm
const HOJE = new Date(2026, 11, 10, 12, 0, 0); // 10/12/2026

const tarefa = (titulo, extra = {}) => ({
  titulo,
  prioridade: "media",
  prazo: "",
  estado: "pendente",
  ...extra
});

const titulos = lista => lista.map(t => t.titulo);

test("dataLocalIso formata a data no formato AAAA-MM-DD", () => {
  assert.equal(dataLocalIso(HOJE), "2026-12-10");
  assert.equal(dataLocalIso(new Date(2026, 0, 5)), "2026-01-05");
});

test("diasAteAoPrazo calcula a diferença em dias", () => {
  assert.equal(diasAteAoPrazo("2026-12-10", HOJE), 0);
  assert.equal(diasAteAoPrazo("2026-12-11", HOJE), 1);
  assert.equal(diasAteAoPrazo("2026-12-20", HOJE), 10);
  assert.equal(diasAteAoPrazo("2026-12-08", HOJE), -2);
  assert.equal(diasAteAoPrazo("", HOJE), null);
});

test("diasAteAoPrazo funciona na mudança de mês e de ano", () => {
  const fimDeAno = new Date(2026, 11, 31, 23, 30, 0);

  assert.equal(diasAteAoPrazo("2027-01-01", fimDeAno), 1);
  assert.equal(diasAteAoPrazo("2027-03-01", new Date(2027, 1, 27)), 2);
});

test("estaAtrasada só é verdadeira com prazo passado e tarefa por concluir", () => {
  assert.equal(estaAtrasada(tarefa("a", { prazo: "2026-12-09" }), HOJE), true);
  assert.equal(
    estaAtrasada(tarefa("a", { prazo: "2026-12-09", estado: "em_progresso" }), HOJE),
    true
  );
  assert.equal(estaAtrasada(tarefa("a", { prazo: "2026-12-10" }), HOJE), false);
  assert.equal(estaAtrasada(tarefa("a", { prazo: "2026-12-30" }), HOJE), false);
  assert.equal(estaAtrasada(tarefa("a"), HOJE), false);
  assert.equal(
    estaAtrasada(tarefa("a", { prazo: "2026-12-01", estado: "concluida" }), HOJE),
    false
  );
});

test("descreverPrazoRelativo devolve o texto certo em cada caso", () => {
  const com = prazo => descreverPrazoRelativo(tarefa("a", { prazo }), HOJE);

  assert.equal(com("2026-12-10"), "hoje");
  assert.equal(com("2026-12-11"), "amanhã");
  assert.equal(com("2026-12-17"), "em 7 dias");
  assert.equal(com("2026-12-09"), "atrasado há 1 dia");
  assert.equal(com("2026-12-05"), "atrasado há 5 dias");
  assert.equal(com(""), "");
});

test("descreverPrazoRelativo não mostra nada em tarefas concluídas", () => {
  assert.equal(
    descreverPrazoRelativo(
      tarefa("a", { prazo: "2026-12-01", estado: "concluida" }),
      HOJE
    ),
    ""
  );
});

test("ordenar por criação mantém a ordem original", () => {
  const lista = [tarefa("c"), tarefa("a"), tarefa("b")];

  assert.deepEqual(titulos(ordenarTarefas(lista, "criacao")), ["c", "a", "b"]);
  assert.deepEqual(titulos(ordenarTarefas(lista)), ["c", "a", "b"]);
  assert.deepEqual(titulos(ordenarTarefas(lista, "desconhecido")), ["c", "a", "b"]);
});

test("ordenar por prazo: mais próximo primeiro, sem prazo depois, concluídas no fim", () => {
  const lista = [
    tarefa("sem prazo"),
    tarefa("longe", { prazo: "2026-12-30" }),
    tarefa("feita", { prazo: "2026-12-01", estado: "concluida" }),
    tarefa("atrasada", { prazo: "2026-12-05" }),
    tarefa("perto", { prazo: "2026-12-12" })
  ];

  assert.deepEqual(titulos(ordenarTarefas(lista, "prazo")), [
    "atrasada",
    "perto",
    "longe",
    "sem prazo",
    "feita"
  ]);
});

test("ordenar por prazo desempata pela prioridade", () => {
  const lista = [
    tarefa("baixa", { prazo: "2026-12-12", prioridade: "baixa" }),
    tarefa("alta", { prazo: "2026-12-12", prioridade: "alta" }),
    tarefa("media", { prazo: "2026-12-12", prioridade: "media" })
  ];

  assert.deepEqual(titulos(ordenarTarefas(lista, "prazo")), ["alta", "media", "baixa"]);
});

test("ordenar por prioridade: alta primeiro, desempata pelo prazo, concluídas no fim", () => {
  const lista = [
    tarefa("baixa", { prioridade: "baixa" }),
    tarefa("alta tarde", { prioridade: "alta", prazo: "2026-12-30" }),
    tarefa("alta feita", { prioridade: "alta", estado: "concluida" }),
    tarefa("alta cedo", { prioridade: "alta", prazo: "2026-12-11" }),
    tarefa("media", { prioridade: "media" })
  ];

  assert.deepEqual(titulos(ordenarTarefas(lista, "prioridade")), [
    "alta cedo",
    "alta tarde",
    "media",
    "baixa",
    "alta feita"
  ]);
});

test("ordenar por estado: em progresso, pendentes e concluídas", () => {
  const lista = [
    tarefa("feita", { estado: "concluida" }),
    tarefa("pendente baixa", { prioridade: "baixa" }),
    tarefa("a fazer", { estado: "em_progresso" }),
    tarefa("pendente alta", { prioridade: "alta" })
  ];

  assert.deepEqual(titulos(ordenarTarefas(lista, "estado")), [
    "a fazer",
    "pendente alta",
    "pendente baixa",
    "feita"
  ]);
});

test("a ordenação é estável (empates mantêm a ordem de criação)", () => {
  const lista = [tarefa("1"), tarefa("2"), tarefa("3"), tarefa("4")];

  for (const criterio of CRITERIOS) {
    assert.deepEqual(titulos(ordenarTarefas(lista, criterio)), ["1", "2", "3", "4"], criterio);
  }
});

test("ordenarTarefas não altera a lista original", () => {
  const lista = [tarefa("b", { prioridade: "baixa" }), tarefa("a", { prioridade: "alta" })];

  ordenarTarefas(lista, "prioridade");

  assert.deepEqual(titulos(lista), ["b", "a"]);
});
