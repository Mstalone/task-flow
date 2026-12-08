// API REST das tarefas (rotas em /api/tarefas).
//
//   GET    /api/tarefas        -> 200 lista de tarefas
//   POST   /api/tarefas        -> 201 tarefa criada (cabeçalho Location)
//   GET    /api/tarefas/:id    -> 200 tarefa | 404
//   PUT    /api/tarefas/:id    -> 200 substitui a tarefa | 400 | 404
//   PATCH  /api/tarefas/:id    -> 200 altera só os campos enviados | 400 | 404
//   DELETE /api/tarefas/:id    -> 204 | 404
//
// Erros: 400 dados inválidos, 404 não encontrado, 405 método não permitido,
// 413 corpo demasiado grande, 415 tipo de conteúdo não suportado.

const { ErroValidacao } = require("./tarefas");

const LIMITE_CORPO_BYTES = 10 * 1024; // 10 KB chega para uma tarefa
const FORMATO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROTA_COLECAO = "/api/tarefas";
const ROTA_ITEM = /^\/api\/tarefas\/([^/]+)$/;

class ErroHttp extends Error {
  constructor(estado, mensagem, cabecalhos = {}) {
    super(mensagem);
    this.estado = estado;
    this.cabecalhos = cabecalhos;
  }
}

function responderJson(res, estado, dados, cabecalhos = {}) {
  res.writeHead(estado, {
    "Content-Type": "application/json; charset=utf-8",
    ...cabecalhos
  });

  res.end(JSON.stringify(dados));
}

// Lê o corpo do pedido (JSON) com limite de tamanho
function lerCorpoJson(req) {
  return new Promise((resolve, reject) => {
    const tipo = (req.headers["content-type"] || "").toLowerCase();

    if (!tipo.startsWith("application/json")) {
      reject(
        new ErroHttp(415, "O Content-Type tem de ser application/json.")
      );
      return;
    }

    const partes = [];
    let tamanho = 0;
    let excedeu = false;

    req.on("data", parte => {
      if (excedeu) {
        return;
      }

      tamanho += parte.length;

      if (tamanho > LIMITE_CORPO_BYTES) {
        excedeu = true;
        reject(
          new ErroHttp(
            413,
            "O corpo do pedido é demasiado grande.",
            { Connection: "close" }
          )
        );
        return;
      }

      partes.push(parte);
    });

    req.on("end", () => {
      if (excedeu) {
        return;
      }

      try {
        resolve(JSON.parse(Buffer.concat(partes).toString("utf8")));
      } catch {
        reject(new ErroHttp(400, "O corpo do pedido não é JSON válido."));
      }
    });

    req.on("error", reject);
  });
}

function exigirMetodo(metodo, permitidos) {
  if (!permitidos.includes(metodo)) {
    throw new ErroHttp(405, "Método não permitido.", {
      Allow: permitidos.join(", ")
    });
  }
}

async function tratarColecao(req, res, repositorio) {
  exigirMetodo(req.method, ["GET", "POST"]);

  if (req.method === "GET") {
    responderJson(res, 200, repositorio.listar());
    return;
  }

  const tarefa = repositorio.criar(await lerCorpoJson(req));

  responderJson(res, 201, tarefa, {
    Location: `${ROTA_COLECAO}/${tarefa.id}`
  });
}

async function tratarItem(req, res, repositorio, id) {
  exigirMetodo(req.method, ["GET", "PUT", "PATCH", "DELETE"]);

  // Um id mal formado nunca pode existir
  if (!FORMATO_ID.test(id)) {
    throw new ErroHttp(404, "Tarefa não encontrada.");
  }

  let resultado;

  if (req.method === "GET") {
    resultado = repositorio.obter(id);
  } else if (req.method === "DELETE") {
    if (!repositorio.eliminar(id)) {
      throw new ErroHttp(404, "Tarefa não encontrada.");
    }

    res.writeHead(204);
    res.end();
    return;
  } else if (req.method === "PUT") {
    // PUT substitui: o que não vier no pedido volta aos valores por omissão
    const corpo = await lerCorpoJson(req);

    resultado = repositorio.atualizar(id, {
      prioridade: "media",
      prazo: "",
      estado: "pendente",
      ...corpo
    });
  } else {
    resultado = repositorio.atualizar(id, await lerCorpoJson(req));
  }

  if (!resultado) {
    throw new ErroHttp(404, "Tarefa não encontrada.");
  }

  responderJson(res, 200, resultado);
}

// Trata os pedidos que começam por /api.
// Devolve true se o pedido foi tratado aqui.
async function tratarPedidoApi(req, res, pathname, repositorio) {
  if (pathname !== "/api" && !pathname.startsWith("/api/")) {
    return false;
  }

  try {
    const correspondencia = ROTA_ITEM.exec(pathname);

    if (pathname === ROTA_COLECAO) {
      await tratarColecao(req, res, repositorio);
    } else if (correspondencia) {
      await tratarItem(req, res, repositorio, correspondencia[1]);
    } else {
      throw new ErroHttp(404, "Rota não encontrada.");
    }
  } catch (erro) {
    if (erro instanceof ErroHttp) {
      responderJson(res, erro.estado, { erro: erro.message }, erro.cabecalhos);
    } else if (erro instanceof ErroValidacao) {
      responderJson(res, 400, { erro: erro.message });
    } else {
      console.error("Erro interno na API:", erro);
      responderJson(res, 500, { erro: "Erro interno do servidor." });
    }
  }

  return true;
}

module.exports = { tratarPedidoApi, LIMITE_CORPO_BYTES };
