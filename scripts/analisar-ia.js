// Análise de código com IA (Ollama) e verificação de reprodutibilidade (P2).
//
// Lê a configuração versionada em config/ia/config.json, analisa os ficheiros
// indicados várias vezes e compara os resultados. Guarda um relatório em
// resultados/ia/ (o workflow envia-o como artefacto) e escreve um resumo na
// execução do GitHub Actions.
//
// Código de saída: 1 se o Ollama falhar (erro HTTP, resposta vazia, etc.).
// Uma análise instável não falha o pipeline, mas gera um aviso.

const fs = require("node:fs/promises");
const path = require("node:path");

const {
  URL_OLLAMA_POR_OMISSAO,
  executarReprodutibilidade,
  resumoMarkdown
} = require("./ia");

const raiz = path.join(__dirname, "..");
const ficheiroConfig = path.join(raiz, "config", "ia", "config.json");

async function main() {
  const config = JSON.parse(await fs.readFile(ficheiroConfig, "utf8"));
  const urlBase = process.env.OLLAMA_URL || URL_OLLAMA_POR_OMISSAO;

  const ficheiros = [];

  for (const nome of config.reprodutibilidade.ficheiros) {
    ficheiros.push({
      nome,
      codigo: await fs.readFile(path.join(raiz, nome), "utf8")
    });
  }

  const relatorio = await executarReprodutibilidade({
    urlBase,
    config,
    ficheiros
  });

  // Mostrar as análises no registo da execução
  console.log("\n=== ANÁLISE DE CÓDIGO COM IA ===");

  for (const f of relatorio.ficheiros) {
    console.log(`\n--- ${f.ficheiro} (execução 1 de ${f.execucoes.length}) ---\n`);
    console.log(f.execucoes[0].resposta);
  }

  // Mostrar as configurações utilizadas
  console.log("\n=== CONFIGURAÇÃO P2 ===");
  console.log("Ferramenta:", relatorio.ferramenta);
  console.log("Modelo:", relatorio.modelo);
  console.log("Digest do modelo:", relatorio.digest_do_modelo || "não disponível");
  console.log("Versão da configuração:", relatorio.versao_configuracao);
  console.log("Parâmetros:", JSON.stringify(relatorio.parametros));

  console.log("\n=== REPRODUTIBILIDADE ===");

  for (const f of relatorio.ficheiros) {
    console.log(
      `${f.ficheiro}: ${f.identicas ? "respostas idênticas" : "respostas diferentes"}, ` +
      `semelhança mínima ${f.similaridade_minima} -> ${f.estavel ? "estável" : "INSTÁVEL"}`
    );
  }

  // Guardar o relatório
  if (config.reprodutibilidade.guardar_resultados) {
    const pasta = path.join(raiz, "resultados", "ia");

    await fs.mkdir(pasta, { recursive: true });

    const nome = `reprodutibilidade-${Date.now()}.json`;

    await fs.writeFile(
      path.join(pasta, nome),
      JSON.stringify(relatorio, null, 2),
      "utf8"
    );

    console.log("\nRelatório guardado em:", path.join("resultados", "ia", nome));
  }

  // Resumo visível na página da execução do GitHub Actions
  if (process.env.GITHUB_STEP_SUMMARY) {
    await fs.appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      resumoMarkdown(relatorio),
      "utf8"
    );
  }

  if (!relatorio.estavel) {
    console.log(
      "::warning::A análise com IA não foi estável entre execuções com a mesma " +
      "configuração. Ver o relatório de reprodutibilidade."
    );
  }
}

main().catch(erro => {
  console.error("Erro na análise com IA:", erro);
  process.exitCode = 1;
});
