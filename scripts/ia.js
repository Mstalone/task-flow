// Lógica da análise de código com IA (Ollama) e da verificação de
// reprodutibilidade (prática P2): a mesma análise é executada várias vezes
// com a mesma configuração e compara-se se o resultado é estável.
//
// Está separada do script de linha de comandos para poder ser testada
// sem o Ollama (os testes usam um servidor falso).

const crypto = require("node:crypto");

const URL_OLLAMA_POR_OMISSAO = "http://127.0.0.1:11434";

// Identificador curto de um texto, para comparar versões sem guardar tudo
function resumirTexto(texto) {
  return crypto.createHash("sha256").update(texto).digest("hex").slice(0, 12);
}

// Palavras de um texto, em minúsculas e sem pontuação
function palavras(texto) {
  return String(texto)
    .toLocaleLowerCase("pt-PT")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean);
}

// Semelhança entre dois textos (0 a 1), pelo conjunto de palavras
// partilhadas (índice de Jaccard). Textos iguais dão 1.
function similaridade(a, b) {
  const conjuntoA = new Set(palavras(a));
  const conjuntoB = new Set(palavras(b));

  if (conjuntoA.size === 0 && conjuntoB.size === 0) {
    return 1;
  }

  let comuns = 0;

  for (const palavra of conjuntoA) {
    if (conjuntoB.has(palavra)) {
      comuns += 1;
    }
  }

  return comuns / (conjuntoA.size + conjuntoB.size - comuns);
}

// Compara as respostas de várias execuções da mesma análise
function compararRespostas(respostas, limiar) {
  const identicas = respostas.every(r => r === respostas[0]);

  let minima = 1;

  for (let i = 0; i < respostas.length; i += 1) {
    for (let j = i + 1; j < respostas.length; j += 1) {
      minima = Math.min(minima, similaridade(respostas[i], respostas[j]));
    }
  }

  return {
    identicas,
    similaridade_minima: Number(minima.toFixed(3)),
    estavel: identicas || minima >= limiar
  };
}

// Instruções enviadas ao modelo
function criarPrompt(config, codigo) {
  return `Analisa o seguinte código JavaScript.
Identifica no máximo ${config.parametros.limite_alertas} problemas.
Não repitas recomendações.
Responde de forma breve.

${codigo}`;
}

// Opções enviadas ao Ollama, todas vindas da configuração versionada
function opcoesDoModelo(config) {
  const { temperatura, num_predict, repeat_penalty, seed, num_ctx } =
    config.parametros;

  const opcoes = {
    temperature: temperatura,
    num_predict,
    repeat_penalty
  };

  // Semente fixa e contexto fixo: reduzem a variação entre execuções
  if (seed !== undefined) {
    opcoes.seed = seed;
  }

  if (num_ctx !== undefined) {
    opcoes.num_ctx = num_ctx;
  }

  return opcoes;
}

// Pede uma análise ao Ollama. Lança erro se o pedido falhar ou vier vazio.
async function pedirAnalise({ urlBase, config, prompt }) {
  const resposta = await fetch(`${urlBase}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.modelo,
      prompt,
      stream: false,
      options: opcoesDoModelo(config)
    })
  });

  if (!resposta.ok) {
    throw new Error(`Erro HTTP do Ollama: ${resposta.status}`);
  }

  const dados = await resposta.json();

  if (typeof dados.response !== "string" || dados.response.trim() === "") {
    throw new Error("O Ollama devolveu uma resposta vazia.");
  }

  return { texto: dados.response, modelo: dados.model };
}

// Identificador (digest) da versão exacta do modelo instalado.
// Não é essencial: se falhar, devolve null.
async function obterDigestDoModelo(urlBase, nomeModelo) {
  try {
    const resposta = await fetch(`${urlBase}/api/tags`);

    if (!resposta.ok) {
      return null;
    }

    const { models = [] } = await resposta.json();
    const encontrado = models.find(
      m => m.name === nomeModelo || m.model === nomeModelo
    );

    return encontrado && encontrado.digest ? encontrado.digest : null;
  } catch {
    return null;
  }
}

// Executa a mesma análise várias vezes para cada ficheiro e compara os resultados.
// ficheiros: [{ nome, codigo }]
async function executarReprodutibilidade({
  urlBase = URL_OLLAMA_POR_OMISSAO,
  config,
  ficheiros
}) {
  const { execucoes, limiar_similaridade: limiar } = config.reprodutibilidade;
  const resultadosFicheiros = [];
  let modelo = config.modelo;

  for (const { nome, codigo } of ficheiros) {
    const prompt = criarPrompt(config, codigo);
    const respostas = [];

    for (let i = 0; i < execucoes; i += 1) {
      const analise = await pedirAnalise({ urlBase, config, prompt });

      modelo = analise.modelo || modelo;
      respostas.push(analise.texto);
    }

    resultadosFicheiros.push({
      ficheiro: nome,
      resumo_do_prompt: resumirTexto(prompt),
      ...compararRespostas(respostas, limiar),
      execucoes: respostas.map((texto, i) => ({
        numero: i + 1,
        resumo_da_resposta: resumirTexto(texto),
        resposta: texto
      }))
    });
  }

  return {
    data: new Date().toISOString(),
    ferramenta: config.ferramenta,
    modelo,
    digest_do_modelo: await obterDigestDoModelo(urlBase, config.modelo),
    versao_configuracao: config.versao_configuracao,
    parametros: config.parametros,
    execucoes_por_ficheiro: execucoes,
    limiar_similaridade: limiar,
    estavel: resultadosFicheiros.every(f => f.estavel),
    ficheiros: resultadosFicheiros
  };
}

// Resumo em Markdown (aparece no separador "Summary" da execução no GitHub)
function resumoMarkdown(relatorio) {
  const linhas = [
    "## Reprodutibilidade da análise com IA (P2)",
    "",
    `- Modelo: \`${relatorio.modelo}\``,
    `- Digest do modelo: \`${relatorio.digest_do_modelo || "não disponível"}\``,
    `- Versão da configuração: \`${relatorio.versao_configuracao}\``,
    `- Execuções por ficheiro: ${relatorio.execucoes_por_ficheiro}`,
    `- Limiar de semelhança: ${relatorio.limiar_similaridade}`,
    `- Resultado global: **${relatorio.estavel ? "estável" : "instável"}**`,
    "",
    "| Ficheiro | Respostas idênticas | Semelhança mínima | Estável |",
    "| --- | --- | --- | --- |"
  ];

  for (const f of relatorio.ficheiros) {
    linhas.push(
      `| \`${f.ficheiro}\` | ${f.identicas ? "sim" : "não"} | ` +
      `${f.similaridade_minima} | ${f.estavel ? "sim" : "não"} |`
    );
  }

  return `${linhas.join("\n")}\n`;
}

module.exports = {
  URL_OLLAMA_POR_OMISSAO,
  resumirTexto,
  palavras,
  similaridade,
  compararRespostas,
  criarPrompt,
  opcoesDoModelo,
  pedirAnalise,
  obterDigestDoModelo,
  executarReprodutibilidade,
  resumoMarkdown
};
