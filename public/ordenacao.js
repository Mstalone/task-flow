// Lógica de prazos e de ordenação das tarefas.
// Funciona no browser (objeto global Ordenacao) e no Node (require), o que
// permite testá-la no pipeline sem precisar de um browser.

(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) {
    module.exports = fabrica();
  } else {
    raiz.Ordenacao = fabrica();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const CRITERIOS = ["criacao", "prazo", "prioridade", "estado"];

  const PESO_PRIORIDADE = { alta: 0, media: 1, baixa: 2 };
  const PESO_ESTADO = { em_progresso: 0, pendente: 1, concluida: 2 };
  const SEM_PRAZO = Infinity;

  const MS_POR_DIA = 24 * 60 * 60 * 1000;

  // Data de hoje (hora local) no formato AAAA-MM-DD
  function dataLocalIso(hoje = new Date()) {
    return (
      `${hoje.getFullYear()}-` +
      `${String(hoje.getMonth() + 1).padStart(2, "0")}-` +
      `${String(hoje.getDate()).padStart(2, "0")}`
    );
  }

  function paraUtc(dataIso) {
    const [ano, mes, dia] = dataIso.split("-").map(Number);

    return Date.UTC(ano, mes - 1, dia);
  }

  // Dias que faltam até ao prazo (negativo se já passou). null se não há prazo.
  function diasAteAoPrazo(prazo, hoje = new Date()) {
    if (!prazo) {
      return null;
    }

    return Math.round((paraUtc(prazo) - paraUtc(dataLocalIso(hoje))) / MS_POR_DIA);
  }

  // Uma tarefa está atrasada se tem prazo já passado e não está concluída
  function estaAtrasada(tarefa, hoje = new Date()) {
    if (!tarefa.prazo || tarefa.estado === "concluida") {
      return false;
    }

    return diasAteAoPrazo(tarefa.prazo, hoje) < 0;
  }

  function plural(n, singular, pluralTexto) {
    return `${n} ${n === 1 ? singular : pluralTexto}`;
  }

  // Texto relativo ao prazo: "hoje", "amanhã", "em 5 dias", "atrasado há 2 dias".
  // Tarefas sem prazo ou concluídas não têm texto relativo.
  function descreverPrazoRelativo(tarefa, hoje = new Date()) {
    if (!tarefa.prazo || tarefa.estado === "concluida") {
      return "";
    }

    const dias = diasAteAoPrazo(tarefa.prazo, hoje);

    if (dias < 0) {
      return `atrasado há ${plural(-dias, "dia", "dias")}`;
    }

    if (dias === 0) {
      return "hoje";
    }

    if (dias === 1) {
      return "amanhã";
    }

    return `em ${dias} dias`;
  }

  // Chave de prazo para ordenar: datas mais próximas primeiro, sem prazo no fim
  function chavePrazo(tarefa) {
    return tarefa.prazo ? paraUtc(tarefa.prazo) : SEM_PRAZO;
  }

  function comparar(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  // Devolve uma cópia ordenada. A ordenação é estável: em caso de empate
  // mantém-se a ordem original (a ordem de criação, vinda da API).
  function ordenarTarefas(tarefas, criterio = "criacao") {
    const copia = [...tarefas];

    if (criterio === "prazo") {
      // Por fazer primeiro (mais próximas do prazo), concluídas no fim
      return copia.sort((a, b) =>
        comparar(a.estado === "concluida", b.estado === "concluida") ||
        comparar(chavePrazo(a), chavePrazo(b)) ||
        comparar(PESO_PRIORIDADE[a.prioridade], PESO_PRIORIDADE[b.prioridade])
      );
    }

    if (criterio === "prioridade") {
      return copia.sort((a, b) =>
        comparar(a.estado === "concluida", b.estado === "concluida") ||
        comparar(PESO_PRIORIDADE[a.prioridade], PESO_PRIORIDADE[b.prioridade]) ||
        comparar(chavePrazo(a), chavePrazo(b))
      );
    }

    if (criterio === "estado") {
      return copia.sort((a, b) =>
        comparar(PESO_ESTADO[a.estado], PESO_ESTADO[b.estado]) ||
        comparar(PESO_PRIORIDADE[a.prioridade], PESO_PRIORIDADE[b.prioridade]) ||
        comparar(chavePrazo(a), chavePrazo(b))
      );
    }

    return copia;
  }

  return {
    CRITERIOS,
    dataLocalIso,
    diasAteAoPrazo,
    estaAtrasada,
    descreverPrazoRelativo,
    ordenarTarefas
  };
});
