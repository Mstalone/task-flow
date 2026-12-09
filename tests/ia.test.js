// Testes da lógica de análise com IA e de reprodutibilidade (P2).
// Usam um servidor Ollama falso, por isso não precisam do modelo instalado.

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const {
  similaridade,
  compararRespostas,
  criarPrompt,
  opcoesDoModelo,
  executarReprodutibilidade,
  resumoMarkdown
} = require("../scripts/ia");

const configBase = () => ({
  versao_configuracao: "9.9.9",
  ferramenta: "Ollama",
  modelo: "modelo-teste:1b",
  parametros: {
    temperatura: 0,
    seed: 42,
    num_ctx: 4096,
    num_predict: 200,
    repeat_penalty: 1.2,
    limite_alertas: 5
  },
  reprodutibilidade: { execucoes: 2, limiar_similaridade: 0.9 }
});

// Servidor Ollama falso. "respostas" é uma função que recebe o número do
// pedido (0, 1, 2...) e devolve o texto, ou um objeto { estado } para simular erros.
async function iniciarOllamaFalso(respostas) {
  const pedidos = [];

  const servidor = http.createServer((req, res) => {
    if (req.url === "/api/tags") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        models: [{ name: "modelo-teste:1b", digest: "abc123digest" }]
      }));
      return;
    }

    const partes = [];

    req.on("data", p => partes.push(p));
    req.on("end", () => {
      pedidos.push(JSON.parse(Buffer.concat(partes).toString("utf8")));

      const resposta = respostas(pedidos.length - 1);

      if (typeof resposta === "object") {
        res.writeHead(resposta.estado);
        res.end("erro");
        return;
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ model: "modelo-teste:1b", response: resposta }));
    });
  });

  await new Promise(resolver => servidor.listen(0, "127.0.0.1", resolver));

  return {
    urlBase: `http://127.0.0.1:${servidor.address().port}`,
    pedidos,
    async fechar() {
      servidor.closeAllConnections();
      await new Promise(resolver => servidor.close(resolver));
    }
  };
}

test("similaridade: textos iguais dão 1 e textos sem nada em comum dão 0", () => {
  assert.equal(similaridade("o código tem um problema", "o código tem um problema"), 1);
  assert.equal(similaridade("abc def", "ghi jkl"), 0);
  assert.equal(similaridade("", ""), 1);
});

test("similaridade ignora maiúsculas e pontuação", () => {
  assert.equal(similaridade("Falta validar o título!", "falta validar o título"), 1);
});

test("similaridade: textos parecidos ficam entre 0 e 1", () => {
  const valor = similaridade("falta validar o titulo", "falta validar o prazo");

  assert.ok(valor > 0 && valor < 1, `valor inesperado: ${valor}`);
});

test("compararRespostas: respostas iguais são estáveis e idênticas", () => {
  assert.deepEqual(compararRespostas(["a b c", "a b c"], 0.9), {
    identicas: true,
    similaridade_minima: 1,
    estavel: true
  });
});

test("compararRespostas: respostas muito diferentes são instáveis", () => {
  const resultado = compararRespostas(["a b c d", "x y z w"], 0.9);

  assert.equal(resultado.identicas, false);
  assert.equal(resultado.similaridade_minima, 0);
  assert.equal(resultado.estavel, false);
});

test("compararRespostas: pequenas diferenças passam se a semelhança chegar ao limiar", () => {
  const a = "um dois três quatro cinco seis sete oito nove dez";
  const b = "um dois três quatro cinco seis sete oito nove onze";

  assert.equal(compararRespostas([a, b], 0.8).estavel, true);
  assert.equal(compararRespostas([a, b], 0.95).estavel, false);
});

test("compararRespostas usa o pior par quando há mais de duas execuções", () => {
  const resultado = compararRespostas(["a b", "a b", "x y"], 0.5);

  assert.equal(resultado.similaridade_minima, 0);
  assert.equal(resultado.estavel, false);
});

test("opcoesDoModelo envia temperatura, semente e contexto da configuração", () => {
  assert.deepEqual(opcoesDoModelo(configBase()), {
    temperature: 0,
    num_predict: 200,
    repeat_penalty: 1.2,
    seed: 42,
    num_ctx: 4096
  });
});

test("opcoesDoModelo não envia semente nem contexto se não estiverem configurados", () => {
  const config = configBase();

  delete config.parametros.seed;
  delete config.parametros.num_ctx;

  assert.deepEqual(Object.keys(opcoesDoModelo(config)).sort(), [
    "num_predict",
    "repeat_penalty",
    "temperature"
  ]);
});

test("criarPrompt inclui o limite de alertas e o código", () => {
  const prompt = criarPrompt(configBase(), "const x = 1;");

  assert.match(prompt, /no máximo 5 problemas/);
  assert.match(prompt, /const x = 1;/);
});

test("Reprodutibilidade: respostas iguais dão um relatório estável", async t => {
  const ollama = await iniciarOllamaFalso(() => "Problema 1: falta validar o título.");
  t.after(() => ollama.fechar());

  const relatorio = await executarReprodutibilidade({
    urlBase: ollama.urlBase,
    config: configBase(),
    ficheiros: [
      { nome: "src/a.js", codigo: "codigo a" },
      { nome: "src/b.js", codigo: "codigo b" }
    ]
  });

  assert.equal(relatorio.estavel, true);
  assert.equal(relatorio.modelo, "modelo-teste:1b");
  assert.equal(relatorio.digest_do_modelo, "abc123digest");
  assert.equal(relatorio.versao_configuracao, "9.9.9");
  assert.equal(relatorio.ficheiros.length, 2);

  for (const f of relatorio.ficheiros) {
    assert.equal(f.identicas, true);
    assert.equal(f.execucoes.length, 2);
    assert.equal(f.execucoes[0].resumo_da_resposta, f.execucoes[1].resumo_da_resposta);
  }

  // 2 ficheiros x 2 execuções = 4 pedidos, todos com a mesma configuração
  assert.equal(ollama.pedidos.length, 4);

  for (const pedido of ollama.pedidos) {
    assert.equal(pedido.model, "modelo-teste:1b");
    assert.equal(pedido.stream, false);
    assert.equal(pedido.options.temperature, 0);
    assert.equal(pedido.options.seed, 42);
  }

  // Os dois pedidos do mesmo ficheiro têm exatamente o mesmo prompt
  assert.equal(ollama.pedidos[0].prompt, ollama.pedidos[1].prompt);
  assert.notEqual(ollama.pedidos[0].prompt, ollama.pedidos[2].prompt);
});

test("Reprodutibilidade: respostas diferentes dão um relatório instável", async t => {
  const textos = [
    "alfa beta gama delta",
    "uma resposta totalmente diferente desta vez"
  ];
  const ollama = await iniciarOllamaFalso(n => textos[n % 2]);
  t.after(() => ollama.fechar());

  const relatorio = await executarReprodutibilidade({
    urlBase: ollama.urlBase,
    config: configBase(),
    ficheiros: [{ nome: "src/a.js", codigo: "codigo" }]
  });

  assert.equal(relatorio.estavel, false);
  assert.equal(relatorio.ficheiros[0].identicas, false);
  assert.ok(relatorio.ficheiros[0].similaridade_minima < 0.9);
});

test("Reprodutibilidade: falha se o Ollama devolver um erro HTTP", async t => {
  const ollama = await iniciarOllamaFalso(() => ({ estado: 500 }));
  t.after(() => ollama.fechar());

  await assert.rejects(
    executarReprodutibilidade({
      urlBase: ollama.urlBase,
      config: configBase(),
      ficheiros: [{ nome: "src/a.js", codigo: "codigo" }]
    }),
    /Erro HTTP do Ollama: 500/
  );
});

test("Reprodutibilidade: falha se a resposta vier vazia", async t => {
  const ollama = await iniciarOllamaFalso(() => "   ");
  t.after(() => ollama.fechar());

  await assert.rejects(
    executarReprodutibilidade({
      urlBase: ollama.urlBase,
      config: configBase(),
      ficheiros: [{ nome: "src/a.js", codigo: "codigo" }]
    }),
    /resposta vazia/
  );
});

test("Reprodutibilidade: o relatório é gerado mesmo sem digest do modelo", async t => {
  const ollama = await iniciarOllamaFalso(() => "resposta");
  t.after(() => ollama.fechar());

  const relatorio = await executarReprodutibilidade({
    urlBase: ollama.urlBase,
    config: { ...configBase(), modelo: "outro-modelo:1b" },
    ficheiros: [{ nome: "src/a.js", codigo: "codigo" }]
  });

  assert.equal(relatorio.digest_do_modelo, null);
});

test("resumoMarkdown mostra o resultado global e uma linha por ficheiro", async t => {
  const ollama = await iniciarOllamaFalso(() => "resposta igual");
  t.after(() => ollama.fechar());

  const relatorio = await executarReprodutibilidade({
    urlBase: ollama.urlBase,
    config: configBase(),
    ficheiros: [{ nome: "src/a.js", codigo: "codigo" }]
  });

  const resumo = resumoMarkdown(relatorio);

  assert.match(resumo, /Reprodutibilidade da análise com IA/);
  assert.match(resumo, /\*\*estável\*\*/);
  assert.match(resumo, /\| `src\/a\.js` \| sim \| 1 \| sim \|/);
  assert.match(resumo, /abc123digest/);
});
