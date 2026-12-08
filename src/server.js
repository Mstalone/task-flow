// Servidor HTTP do TaskFlow: ficheiros da interface, /health e API REST.

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const { abrirBaseDados } = require("./db");
const { criarRepositorio } = require("./repositorio");
const { tratarPedidoApi } = require("./api");

// Pasta onde estão os ficheiros da interface web
const pastaPublica = path.join(__dirname, "..", "public");

// Ficheiros permitidos para acesso através do servidor
const arquivosPermitidos = {
  "/": {
    arquivo: "index.html",
    tipo: "text/html; charset=utf-8"
  },
  "/style.css": {
    arquivo: "style.css",
    tipo: "text/css; charset=utf-8"
  },
  "/script.js": {
    arquivo: "script.js",
    tipo: "text/javascript; charset=utf-8"
  },
  "/ordenacao.js": {
    arquivo: "ordenacao.js",
    tipo: "text/javascript; charset=utf-8"
  }
};

// Cabeçalhos de segurança aplicados a todas as respostas
function aplicarCabecalhosSeguranca(res) {
  // Impedir a interpretação incorreta dos tipos de ficheiros
  res.setHeader("X-Content-Type-Options", "nosniff");

  // Proteger a aplicação contra ataques de clickjacking
  res.setHeader("X-Frame-Options", "DENY");

  // Definir a política de segurança de conteúdos
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; " +
    "script-src 'self'; " +
    "style-src 'self'; " +
    "img-src 'self' data:; " +
    "object-src 'none'; " +
    "base-uri 'self'; " +
    "frame-ancestors 'none'; " +
    "form-action 'self'"
  );

  // Restringir funcionalidades não utilizadas pela aplicação
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );

  // Impedir o armazenamento de respostas na cache HTTP
  res.setHeader("Cache-Control", "no-store");

  // Restringir o carregamento de recursos entre origens
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");

  // Isolar a aplicação de janelas de outras origens
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");

  // Impedir que outras origens incorporem os recursos da aplicação
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
}

function responderJson(res, estado, dados, cabecalhos = {}) {
  res.writeHead(estado, {
    "Content-Type": "application/json; charset=utf-8",
    ...cabecalhos
  });

  res.end(JSON.stringify(dados));
}

// Serve um dos ficheiros estáticos permitidos
function servirFicheiro(res, pathname) {
  const recurso = arquivosPermitidos[pathname];

  if (!recurso) {
    responderJson(res, 404, { erro: "Página não encontrada" });
    return;
  }

  const caminhoFicheiro = path.join(pastaPublica, recurso.arquivo);

  fs.readFile(caminhoFicheiro, (erro, conteudo) => {
    if (erro) {
      responderJson(res, 500, {
        erro: "Não foi possível carregar o ficheiro"
      });
      return;
    }

    res.writeHead(200, { "Content-Type": recurso.tipo });
    res.end(conteudo);
  });
}

// Cria o servidor HTTP. O repositório é recebido como argumento para que
// os testes possam usar uma base de dados em memória.
function criarServidor(repositorio) {
  return http.createServer(async (req, res) => {
    aplicarCabecalhosSeguranca(res);

    // Ignora a query string (?a=b) ao escolher a rota
    let pathname;

    try {
      pathname = new URL(req.url, "http://localhost").pathname;
    } catch {
      responderJson(res, 400, { erro: "Pedido inválido" });
      return;
    }

    // Endpoint para verificar o estado do servidor
    if (req.method === "GET" && pathname === "/health") {
      responderJson(res, 200, { estado: "ok" });
      return;
    }

    // API REST
    if (await tratarPedidoApi(req, res, pathname, repositorio)) {
      return;
    }

    // Fora da API, só se permitem pedidos GET
    if (req.method !== "GET") {
      responderJson(res, 405, { erro: "Método não permitido" }, {
        Allow: "GET"
      });
      return;
    }

    servirFicheiro(res, pathname);
  });
}

// Iniciar o servidor apenas quando executado diretamente
if (require.main === module) {
  const porta = process.env.PORT || 3000;
  const db = abrirBaseDados();
  const servidor = criarServidor(criarRepositorio(db));

  servidor.listen(porta, "0.0.0.0", () => {
    console.log(`TaskFlow disponível em http://127.0.0.1:${porta}`);
  });

  // Fechar a base de dados de forma limpa ao terminar
  const terminar = () => {
    servidor.close(() => {
      db.close();
      process.exit(0);
    });
  };

  process.on("SIGINT", terminar);
  process.on("SIGTERM", terminar);
}

// Exportar para os testes automatizados
module.exports = { criarServidor };
