
const URL_API = "/api/tarefas";

// Chave onde as versões anteriores da aplicação guardavam as tarefas
const CHAVE_ANTIGA = "taskflow_tarefas";

// Chave onde se lembra o critério de ordenação escolhido neste navegador
const CHAVE_ORDEM = "taskflow_ordenar";

const formulario = document.getElementById("form-tarefa");
const campoTitulo = document.getElementById("titulo-tarefa");
const campoPrioridade = document.getElementById("prioridade-tarefa");
const campoPrazo = document.getElementById("prazo-tarefa");
const botaoAdicionar = formulario.querySelector("button[type='submit']");

const listaTarefas = document.getElementById("lista-tarefas");
const mensagemVazia = document.getElementById("mensagem-vazia");
const mensagemFeedback = document.getElementById("mensagem-feedback");

const total = document.getElementById("total");
const pendentes = document.getElementById("pendentes");
const emProgresso = document.getElementById("em-progresso");
const concluidas = document.getElementById("concluidas");
const atrasadas = document.getElementById("atrasadas");

const pesquisa = document.getElementById("pesquisa-tarefas");
const filtroEstado = document.getElementById("filtro-estado");
const filtroPrioridade = document.getElementById("filtro-prioridade");
const ordenar = document.getElementById("ordenar-tarefas");

const dialogoEditar = document.getElementById("dialogo-editar");
const formEditar = document.getElementById("form-editar");
const editarTitulo = document.getElementById("editar-titulo");
const editarPrioridade = document.getElementById("editar-prioridade");
const editarPrazo = document.getElementById("editar-prazo");
const erroEditar = document.getElementById("erro-editar");

const prioridades = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa"
};

const estados = {
  pendente: "Pendente",
  em_progresso: "Em progresso",
  concluida: "Concluída"
};

let tarefas = [];
let idEmEdicao = null;

// "a-carregar", "ok" ou "erro": serve para escolher a mensagem da lista vazia
let estadoCarga = "a-carregar";

// ---------------------------------------------------------------------------
// Comunicação com a API
// ---------------------------------------------------------------------------

// Erro devolvido pela API (ou falha de rede), com o código HTTP quando existe
class ErroApi extends Error {
  constructor(mensagem, estado = 0) {
    super(mensagem);
    this.estado = estado;
  }
}

// Faz um pedido à API e devolve o JSON da resposta (ou null se for 204)
async function pedir(url, metodo = "GET", corpo) {
  let resposta;

  try {
    resposta = await fetch(url, {
      method: metodo,
      headers: corpo ? { "Content-Type": "application/json" } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined
    });
  } catch (erro) {
    throw new ErroApi(
      "Não foi possível contactar o servidor. Verifica se está em execução e tenta de novo."
    );
  }

  if (resposta.status === 204) {
    return null;
  }

  let dados = null;

  try {
    dados = await resposta.json();
  } catch (erro) {
    // Resposta sem JSON: usamos a mensagem genérica abaixo
  }

  if (!resposta.ok) {
    throw new ErroApi(
      dados && dados.erro
        ? dados.erro
        : `O servidor respondeu com um erro (${resposta.status}).`,
      resposta.status
    );
  }

  return dados;
}

function mostrarMensagem(texto, ehErro = false) {
  mensagemFeedback.textContent = texto;
  mensagemFeedback.classList.toggle("erro", ehErro);
}

// Substitui uma tarefa na lista local pela versão devolvida pela API
function substituirTarefa(atualizada) {
  tarefas = tarefas.map(t => (t.id === atualizada.id ? atualizada : t));
}

// Carrega a lista de tarefas da API
async function carregarTarefas() {
  try {
    tarefas = await pedir(URL_API);
    estadoCarga = "ok";
    return true;
  } catch (erro) {
    estadoCarga = "erro";
    mostrarMensagem(
      `Não foi possível carregar as tarefas. ${erro.message}`,
      true
    );
    return false;
  }
}

// Executa uma alteração na API. Em caso de erro mostra a mensagem
// e, se a tarefa já não existir, volta a sincronizar a lista.
// Devolve true se correu bem.
async function executar(acao) {
  try {
    await acao();
    return true;
  } catch (erro) {
    if (erro.estado === 404) {
      await carregarTarefas();
      mostrarMensagem("Esta tarefa já não existe. A lista foi atualizada.", true);
    } else {
      mostrarMensagem(erro.message, true);
    }

    return false;
  }
}

// ---------------------------------------------------------------------------
// Migração das tarefas guardadas pelas versões antigas (localStorage)
// ---------------------------------------------------------------------------

// Converte uma tarefa do formato antigo para os dados aceites pela API
function normalizarTarefaAntiga(t) {
  return {
    titulo: t.titulo.trim().slice(0, 120),

    prioridade: Object.hasOwn(prioridades, t.prioridade)
      ? t.prioridade
      : "media",

    prazo: typeof t.prazo === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(t.prazo)
      ? t.prazo
      : "",

    estado: Object.hasOwn(estados, t.estado)
      ? t.estado
      : (t.concluida ? "concluida" : "pendente")
  };
}

// Envia para a base de dados as tarefas que estavam só neste navegador.
// Cada tarefa enviada é removida do localStorage, por isso nunca se duplica.
async function migrarTarefasAntigas() {
  let antigas = [];

  try {
    const lidas = JSON.parse(localStorage.getItem(CHAVE_ANTIGA) || "[]");

    antigas = Array.isArray(lidas)
      ? lidas.filter(t => t && typeof t.titulo === "string" && t.titulo.trim())
      : [];
  } catch (erro) {
    return;
  }

  if (antigas.length === 0) {
    try {
      localStorage.removeItem(CHAVE_ANTIGA);
    } catch (erro) {
      // Sem acesso ao localStorage: nada a migrar
    }

    return;
  }

  const restantes = [...antigas];
  let migradas = 0;

  for (const antiga of antigas) {
    try {
      await pedir(URL_API, "POST", normalizarTarefaAntiga(antiga));
    } catch (erro) {
      break;
    }

    restantes.shift();
    migradas += 1;

    try {
      if (restantes.length > 0) {
        localStorage.setItem(CHAVE_ANTIGA, JSON.stringify(restantes));
      } else {
        localStorage.removeItem(CHAVE_ANTIGA);
      }
    } catch (erro) {
      // Se não conseguir atualizar, não faz mal: o objetivo principal está feito
    }
  }

  if (migradas > 0) {
    mostrarMensagem(
      `${migradas} tarefa(s) guardada(s) neste navegador foram passadas para a base de dados.`
    );
  }
}

// ---------------------------------------------------------------------------
// Apresentação
// ---------------------------------------------------------------------------

// Formatar a data para português
function formatarPrazo(prazo) {
  if (!prazo) {
    return "Sem prazo";
  }

  const [ano, mes, dia] = prazo.split("-");

  return `${dia}/${mes}/${ano}`;
}

// Recuperar o critério de ordenação que o utilizador escolheu da última vez
function recuperarOrdem() {
  try {
    const guardada = localStorage.getItem(CHAVE_ORDEM);

    if (Ordenacao.CRITERIOS.includes(guardada)) {
      ordenar.value = guardada;
    }
  } catch (erro) {
    // Sem acesso ao localStorage: fica a ordem por omissão
  }
}

function guardarOrdem() {
  try {
    localStorage.setItem(CHAVE_ORDEM, ordenar.value);
  } catch (erro) {
    // Não é grave: só deixa de se lembrar a escolha
  }
}

// Atualizar tarefas, filtros e contadores
function atualizarInterface() {
  listaTarefas.replaceChildren();

  total.textContent = tarefas.length;

  pendentes.textContent = tarefas.filter(
    t => t.estado === "pendente"
  ).length;

  emProgresso.textContent = tarefas.filter(
    t => t.estado === "em_progresso"
  ).length;

  concluidas.textContent = tarefas.filter(
    t => t.estado === "concluida"
  ).length;

  const hoje = new Date();
  const numeroAtrasadas = tarefas.filter(
    t => Ordenacao.estaAtrasada(t, hoje)
  ).length;

  atrasadas.textContent = numeroAtrasadas;
  atrasadas.parentElement.classList.toggle(
    "tem-atrasadas",
    numeroAtrasadas > 0
  );

  const termo = pesquisa.value
    .trim()
    .toLocaleLowerCase("pt-PT");

  const filtradas = tarefas.filter(t =>
    t.titulo.toLocaleLowerCase("pt-PT").includes(termo) &&
    (
      filtroEstado.value === "todos" ||
      t.estado === filtroEstado.value
    ) &&
    (
      filtroPrioridade.value === "todas" ||
      t.prioridade === filtroPrioridade.value
    )
  );

  const visiveis = Ordenacao.ordenarTarefas(filtradas, ordenar.value);

  visiveis.forEach(tarefa => {
    const item = document.createElement("li");
    item.className = `tarefa borda-${tarefa.prioridade}`;

    if (tarefa.estado === "concluida") {
      item.classList.add("concluida");
    }

    // Informação da tarefa
    const info = document.createElement("div");
    info.className = "tarefa-info";

    const titulo = document.createElement("span");
    titulo.className = "tarefa-titulo";
    titulo.textContent = tarefa.titulo;

    const meta = document.createElement("div");
    meta.className = "tarefa-meta";

    const prioridade = document.createElement("span");
    prioridade.className =
      `etiqueta prioridade-${tarefa.prioridade}`;
    prioridade.textContent = prioridades[tarefa.prioridade];

    const prazo = document.createElement("span");
    prazo.textContent =
      `Prazo: ${formatarPrazo(tarefa.prazo)}`;

    // Texto relativo ("hoje", "em 3 dias", "atrasado há 2 dias")
    const relativo = Ordenacao.descreverPrazoRelativo(tarefa, hoje);

    if (relativo) {
      prazo.textContent += ` · ${relativo}`;
    }

    if (Ordenacao.estaAtrasada(tarefa, hoje)) {
      prazo.className = "prazo-atrasado";
    } else if (relativo === "hoje") {
      prazo.className = "prazo-hoje";
    }

    meta.append(prioridade, prazo);
    info.append(titulo, meta);

    // Selecionar o estado da tarefa
    const seletorEstado = document.createElement("select");
    seletorEstado.className = "estado-tarefa";

    seletorEstado.setAttribute(
      "aria-label",
      `Estado da tarefa: ${tarefa.titulo}`
    );

    Object.entries(estados).forEach(([valor, nome]) => {
      const opcao = document.createElement("option");
      opcao.value = valor;
      opcao.textContent = nome;
      seletorEstado.appendChild(opcao);
    });

    seletorEstado.value = tarefa.estado;

    seletorEstado.addEventListener("change", async () => {
      mostrarMensagem("");

      await executar(async () => {
        substituirTarefa(
          await pedir(`${URL_API}/${tarefa.id}`, "PATCH", {
            estado: seletorEstado.value
          })
        );
      });

      // Em caso de erro, isto repõe o estado que está na base de dados
      atualizarInterface();
    });

    // Botões de edição e eliminação
    const acoes = document.createElement("div");
    acoes.className = "acoes-tarefa";

    const botaoEditar = document.createElement("button");
    botaoEditar.type = "button";
    botaoEditar.className = "botao-editar";
    botaoEditar.textContent = "Editar";

    botaoEditar.addEventListener("click", () => {
      idEmEdicao = tarefa.id;

      editarTitulo.value = tarefa.titulo;
      editarPrioridade.value = tarefa.prioridade;
      editarPrazo.value = tarefa.prazo;
      erroEditar.textContent = "";

      dialogoEditar.showModal();
    });

    const botaoEliminar = document.createElement("button");
    botaoEliminar.type = "button";
    botaoEliminar.className = "botao-eliminar";
    botaoEliminar.textContent = "Eliminar";

    botaoEliminar.addEventListener("click", async () => {
      const confirmar = confirm(
        `Eliminar a tarefa "${tarefa.titulo}"?`
      );

      if (!confirmar) {
        return;
      }

      mostrarMensagem("");

      await executar(async () => {
        await pedir(`${URL_API}/${tarefa.id}`, "DELETE");
        tarefas = tarefas.filter(t => t.id !== tarefa.id);
      });

      atualizarInterface();
    });

    acoes.append(botaoEditar, botaoEliminar);
    item.append(info, seletorEstado, acoes);

    listaTarefas.appendChild(item);
  });

  mensagemVazia.hidden = visiveis.length > 0;

  if (estadoCarga === "a-carregar") {
    mensagemVazia.textContent = "A carregar tarefas...";
  } else if (estadoCarga === "erro") {
    mensagemVazia.textContent = "Não foi possível carregar as tarefas.";
  } else if (tarefas.length === 0) {
    mensagemVazia.textContent = "Ainda não existem tarefas. Adiciona a primeira!";
  } else {
    mensagemVazia.textContent = "Não existem tarefas que correspondam aos filtros.";
  }
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

// Criar uma nova tarefa
formulario.addEventListener("submit", async evento => {
  evento.preventDefault();

  const titulo = campoTitulo.value.trim();

  if (!titulo || titulo.length > 120) {
    mostrarMensagem("Introduz um título válido com até 120 caracteres.", true);
    return;
  }

  mostrarMensagem("");
  botaoAdicionar.disabled = true;

  const correu = await executar(async () => {
    const criada = await pedir(URL_API, "POST", {
      titulo: titulo,
      prioridade: campoPrioridade.value,
      prazo: campoPrazo.value
    });

    tarefas.push(criada);
  });

  botaoAdicionar.disabled = false;

  // Só limpa o formulário se a tarefa foi guardada
  if (correu) {
    formulario.reset();
    campoTitulo.focus();
  }

  atualizarInterface();
});

// Guardar alterações de uma tarefa
formEditar.addEventListener("submit", async evento => {
  evento.preventDefault();

  const id = idEmEdicao;

  if (!id) {
    return;
  }

  const titulo = editarTitulo.value.trim();

  if (!titulo || titulo.length > 120) {
    erroEditar.textContent =
      "Introduz um título válido com até 120 caracteres.";
    return;
  }

  erroEditar.textContent = "";

  try {
    substituirTarefa(
      await pedir(`${URL_API}/${id}`, "PATCH", {
        titulo: titulo,
        prioridade: editarPrioridade.value,
        prazo: editarPrazo.value
      })
    );
  } catch (erro) {
    if (erro.estado === 404) {
      dialogoEditar.close();
      await carregarTarefas();
      atualizarInterface();
      mostrarMensagem("Esta tarefa já não existe. A lista foi atualizada.", true);
    } else {
      // Mantém o diálogo aberto para o utilizador poder corrigir
      erroEditar.textContent = erro.message;
    }

    return;
  }

  dialogoEditar.close();
  atualizarInterface();
});

// Cancelar a edição
document.getElementById("cancelar-edicao")
  .addEventListener("click", () => {
    dialogoEditar.close();
  });

// Limpar a referência da tarefa em edição
dialogoEditar.addEventListener("close", () => {
  idEmEdicao = null;
});

// Atualizar a lista quando os filtros mudam
[pesquisa, filtroEstado, filtroPrioridade, ordenar].forEach(campo => {
  campo.addEventListener(
    campo === pesquisa ? "input" : "change",
    atualizarInterface
  );
});

// Lembrar a ordenação escolhida
ordenar.addEventListener("change", guardarOrdem);

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

async function iniciar() {
  recuperarOrdem();
  atualizarInterface();

  await migrarTarefasAntigas();
  await carregarTarefas();

  atualizarInterface();
}

iniciar();
