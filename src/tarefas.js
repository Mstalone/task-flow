// Regras de negócio das tarefas.
// É a única fonte de validação: o repositório e a API usam estas funções.

const PRIORIDADES = ["baixa", "media", "alta"];
const ESTADOS = ["pendente", "em_progresso", "concluida"];
const TAMANHO_MAXIMO_TITULO = 120;
const FORMATO_PRAZO = /^\d{4}-\d{2}-\d{2}$/;

// Erro lançado quando os dados da tarefa não cumprem as regras.
// Permite à API responder 400 (pedido inválido) em vez de 500 (erro interno).
class ErroValidacao extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = "ErroValidacao";
  }
}

function prazoValido(prazo) {
  if (!FORMATO_PRAZO.test(prazo)) {
    return false;
  }

  // Rejeita datas impossíveis, como 2026-02-31
  const data = new Date(`${prazo}T00:00:00Z`);

  return (
    !Number.isNaN(data.getTime()) &&
    data.toISOString().slice(0, 10) === prazo
  );
}

// Valida e normaliza os dados de uma tarefa.
// Devolve um objeto limpo ou lança um ErroValidacao com a mensagem do problema.
function validarTarefa(dados) {
  if (dados === null || typeof dados !== "object" || Array.isArray(dados)) {
    throw new ErroValidacao("Os dados da tarefa são inválidos.");
  }

  const { titulo, prioridade = "media", prazo = "", estado = "pendente" } =
    dados;

  if (typeof titulo !== "string" || titulo.trim() === "") {
    throw new ErroValidacao("O título da tarefa é obrigatório.");
  }

  if (titulo.trim().length > TAMANHO_MAXIMO_TITULO) {
    throw new ErroValidacao(
      `O título não pode ter mais de ${TAMANHO_MAXIMO_TITULO} caracteres.`
    );
  }

  if (!PRIORIDADES.includes(prioridade)) {
    throw new ErroValidacao("A prioridade é inválida.");
  }

  if (!ESTADOS.includes(estado)) {
    throw new ErroValidacao("O estado é inválido.");
  }

  if (typeof prazo !== "string" || (prazo !== "" && !prazoValido(prazo))) {
    throw new ErroValidacao("O prazo é inválido. Usa o formato AAAA-MM-DD.");
  }

  return { titulo: titulo.trim(), prioridade, prazo, estado };
}

// Mantém a assinatura original: criarTarefa("título").
// Aceita também opções (prioridade, prazo, estado).
function criarTarefa(titulo, opcoes = {}) {
  return validarTarefa({ ...opcoes, titulo });
}

module.exports = {
  criarTarefa,
  validarTarefa,
  ErroValidacao,
  PRIORIDADES,
  ESTADOS,
  TAMANHO_MAXIMO_TITULO
};
