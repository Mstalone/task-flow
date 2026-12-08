// Testes de integração: servidor HTTP + API + base de dados (em memória).

const test = require("node:test");
const assert = require("node:assert/strict");

const { abrirBaseDados } = require("../src/db");
const { criarRepositorio } = require("../src/repositorio");
const { criarServidor } = require("../src/server");
const { LIMITE_CORPO_BYTES } = require("../src/api");

// Arranca um servidor novo numa porta livre, com base de dados vazia
async function iniciarServidor() {
  const db = abrirBaseDados(":memory:");
  const servidor = criarServidor(criarRepositorio(db));

  await new Promise(resolver => servidor.listen(0, "127.0.0.1", resolver));

  const base = `http://127.0.0.1:${servidor.address().port}`;

  return {
    base,
    async fechar() {
      servidor.closeAllConnections();
      await new Promise(resolver => servidor.close(resolver));
      db.close();
    }
  };
}

// Pedido com corpo JSON
function enviarJson(url, metodo, corpo) {
  return fetch(url, {
    method: metodo,
    headers: { "Content-Type": "application/json" },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo)
  });
}

test("GET /health devolve o estado do servidor", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const resposta = await fetch(`${app.base}/health`);

  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), { estado: "ok" });
});

test("A página inicial é servida com os cabeçalhos de segurança", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const resposta = await fetch(`${app.base}/`);

  assert.equal(resposta.status, 200);
  assert.match(resposta.headers.get("content-type"), /text\/html/);
  assert.equal(resposta.headers.get("x-content-type-options"), "nosniff");
  assert.equal(resposta.headers.get("x-frame-options"), "DENY");
  assert.match(
    resposta.headers.get("content-security-policy"),
    /default-src 'self'/
  );
  assert.equal(resposta.headers.get("cache-control"), "no-store");
});

test("Os cabeçalhos de segurança também existem nas respostas da API", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const resposta = await fetch(`${app.base}/api/tarefas`);

  assert.equal(resposta.headers.get("x-content-type-options"), "nosniff");
  assert.equal(resposta.headers.get("cache-control"), "no-store");
});

test("Rotas e ficheiros desconhecidos devolvem 404", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  assert.equal((await fetch(`${app.base}/nao-existe`)).status, 404);
  assert.equal((await fetch(`${app.base}/api/outra-coisa`)).status, 404);
  assert.equal((await fetch(`${app.base}/package.json`)).status, 404);
});

test("Fora da API só são permitidos pedidos GET", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const resposta = await fetch(`${app.base}/`, { method: "POST" });

  assert.equal(resposta.status, 405);
  assert.equal(resposta.headers.get("allow"), "GET");
});

test("GET /api/tarefas devolve uma lista vazia no início", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const resposta = await fetch(`${app.base}/api/tarefas`);

  assert.equal(resposta.status, 200);
  assert.match(resposta.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await resposta.json(), []);
});

test("Ciclo completo: criar, ler, editar e eliminar", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  // Criar
  const criacao = await enviarJson(`${app.base}/api/tarefas`, "POST", {
    titulo: "Estudar para o exame",
    prioridade: "alta",
    prazo: "2026-12-20"
  });

  assert.equal(criacao.status, 201);

  const criada = await criacao.json();

  assert.equal(criada.titulo, "Estudar para o exame");
  assert.equal(criada.prioridade, "alta");
  assert.equal(criada.estado, "pendente");
  assert.equal(criacao.headers.get("location"), `/api/tarefas/${criada.id}`);

  const urlItem = `${app.base}/api/tarefas/${criada.id}`;

  // Ler uma tarefa e a lista
  const leitura = await fetch(urlItem);

  assert.equal(leitura.status, 200);
  assert.deepEqual(await leitura.json(), criada);

  const lista = await (await fetch(`${app.base}/api/tarefas`)).json();

  assert.equal(lista.length, 1);

  // Editar parcialmente (PATCH)
  const alteracao = await enviarJson(urlItem, "PATCH", {
    estado: "em_progresso"
  });

  assert.equal(alteracao.status, 200);

  const alterada = await alteracao.json();

  assert.equal(alterada.estado, "em_progresso");
  assert.equal(alterada.titulo, "Estudar para o exame");
  assert.equal(alterada.prioridade, "alta");

  // Substituir (PUT): o que não é enviado volta aos valores por omissão
  const substituicao = await enviarJson(urlItem, "PUT", {
    titulo: "Estudar com calma"
  });

  assert.equal(substituicao.status, 200);

  const substituida = await substituicao.json();

  assert.equal(substituida.titulo, "Estudar com calma");
  assert.equal(substituida.prioridade, "media");
  assert.equal(substituida.prazo, "");
  assert.equal(substituida.estado, "pendente");

  // Eliminar
  const eliminacao = await fetch(urlItem, { method: "DELETE" });

  assert.equal(eliminacao.status, 204);
  assert.equal(await eliminacao.text(), "");
  assert.equal((await fetch(urlItem)).status, 404);
  assert.equal(
    (await fetch(urlItem, { method: "DELETE" })).status,
    404
  );
  assert.deepEqual(await (await fetch(`${app.base}/api/tarefas`)).json(), []);
});

test("POST com dados inválidos devolve 400 e não grava nada", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const casos = [
    [{}, /título/],
    [{ titulo: "   " }, /título/],
    [{ titulo: "a".repeat(121) }, /120 caracteres/],
    [{ titulo: "x", prioridade: "urgente" }, /prioridade/],
    [{ titulo: "x", estado: "feito" }, /estado/],
    [{ titulo: "x", prazo: "2026-02-31" }, /prazo/],
    [[], /inválidos/],
    [null, /inválidos/]
  ];

  for (const [corpo, esperado] of casos) {
    const resposta = await enviarJson(`${app.base}/api/tarefas`, "POST", corpo);

    assert.equal(resposta.status, 400, JSON.stringify(corpo));
    assert.match((await resposta.json()).erro, esperado);
  }

  assert.deepEqual(await (await fetch(`${app.base}/api/tarefas`)).json(), []);
});

test("JSON malformado devolve 400", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const resposta = await enviarJson(
    `${app.base}/api/tarefas`,
    "POST",
    "{titulo: sem aspas"
  );

  assert.equal(resposta.status, 400);
  assert.match((await resposta.json()).erro, /JSON/);
});

test("Content-Type diferente de JSON devolve 415", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const resposta = await fetch(`${app.base}/api/tarefas`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "titulo=x"
  });

  assert.equal(resposta.status, 415);
});

test("Um corpo demasiado grande devolve 413", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const resposta = await enviarJson(`${app.base}/api/tarefas`, "POST", {
    titulo: "x",
    lixo: "a".repeat(LIMITE_CORPO_BYTES + 1)
  });

  assert.equal(resposta.status, 413);
});

test("Ids inexistentes ou mal formados devolvem 404", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const idValido = "123e4567-e89b-42d3-a456-426614174000";

  for (const id of [idValido, "abc", "1; DROP TABLE tarefas"]) {
    const url = `${app.base}/api/tarefas/${encodeURIComponent(id)}`;

    assert.equal((await fetch(url)).status, 404, `GET ${id}`);
    assert.equal(
      (await enviarJson(url, "PATCH", { titulo: "x" })).status,
      404,
      `PATCH ${id}`
    );
    assert.equal((await fetch(url, { method: "DELETE" })).status, 404);
  }
});

test("Métodos não suportados devolvem 405 com o cabeçalho Allow", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const colecao = await fetch(`${app.base}/api/tarefas`, { method: "DELETE" });

  assert.equal(colecao.status, 405);
  assert.equal(colecao.headers.get("allow"), "GET, POST");

  const item = await fetch(
    `${app.base}/api/tarefas/123e4567-e89b-42d3-a456-426614174000`,
    { method: "POST" }
  );

  assert.equal(item.status, 405);
  assert.equal(item.headers.get("allow"), "GET, PUT, PATCH, DELETE");
});

test("Texto de SQL enviado pela API fica guardado como texto", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  const malicioso = "x'); DROP TABLE tarefas; --";

  const criacao = await enviarJson(`${app.base}/api/tarefas`, "POST", {
    titulo: malicioso
  });

  assert.equal(criacao.status, 201);

  const lista = await (await fetch(`${app.base}/api/tarefas`)).json();

  assert.equal(lista.length, 1);
  assert.equal(lista[0].titulo, malicioso);
});

test("A query string não interfere com as rotas", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  assert.equal((await fetch(`${app.base}/?versao=2`)).status, 200);
  assert.equal((await fetch(`${app.base}/api/tarefas?x=1`)).status, 200);
});

test("Os ficheiros JavaScript da interface são servidos", async t => {
  const app = await iniciarServidor();
  t.after(() => app.fechar());

  for (const ficheiro of ["/script.js", "/ordenacao.js"]) {
    const resposta = await fetch(`${app.base}${ficheiro}`);

    assert.equal(resposta.status, 200, ficheiro);
    assert.match(resposta.headers.get("content-type"), /text\/javascript/);
  }
});
