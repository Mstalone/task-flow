# TaskFlow

Aplicação web para gerir tarefas, desenvolvida no âmbito da unidade curricular de **Plataformas e Serviços X-Ops** (UBI, 2026/27). O objetivo do projeto é construir uma aplicação simples e, à volta dela, um pipeline CI/CD com portões de qualidade e segurança (testes, SAST, DAST) e uma análise de código assistida por IA.

## Funcionalidades

- Criar, editar, consultar e eliminar tarefas, com título, prioridade (alta, média, baixa), prazo e estado (pendente, em progresso, concluída).
- Pesquisa por título e filtros por estado e prioridade.
- Ordenação por ordem de criação, prazo, prioridade ou estado (a escolha fica lembrada no navegador).
- Prazos com texto relativo ("hoje", "amanhã", "em 3 dias", "atrasado há 2 dias") e contador de tarefas atrasadas.
- Dados guardados numa base de dados SQLite, acessível através de uma API REST.
- Se o navegador tiver tarefas guardadas por versões antigas (`localStorage`), estas são migradas automaticamente para a base de dados.

## Requisitos

- **Node.js 22.5 ou superior** (usa o módulo nativo `node:sqlite`).
- Não tem dependências externas: não é preciso instalar mais nada além do Node.

## Como executar

No terminal, dentro da pasta do projeto:

```
npm ci
npm start
```

A aplicação fica disponível em `http://127.0.0.1:3000`.

Variáveis de ambiente opcionais:

| Variável | Para que serve | Valor por omissão |
| --- | --- | --- |
| `PORT` | Porta do servidor | `3000` |
| `DB_PATH` | Caminho do ficheiro da base de dados | `data/taskflow.db` |

O ficheiro da base de dados é criado automaticamente no primeiro arranque. A pasta `data/` não é enviada para o Git.

Para correr os testes:

```
npm test
```

O Node pode mostrar um aviso "ExperimentalWarning: SQLite is an experimental feature". É esperado e não afeta o funcionamento.

## Estrutura do projeto

```
public/            Interface web (HTML, CSS e JavaScript do navegador)
  index.html
  style.css
  script.js          Interface: comunica com a API
  ordenacao.js       Prazos e ordenação (também usado nos testes, em Node)
src/               Servidor
  server.js          Servidor HTTP: ficheiros estáticos, /health, cabeçalhos de segurança
  api.js             Rotas da API REST (/api/tarefas)
  tarefas.js         Regras e validação das tarefas
  repositorio.js     Operações na base de dados (CRUD)
  db.js              Ligação ao SQLite e criação da tabela
scripts/           Análise de código com IA (Ollama) e verificação de reprodutibilidade
config/ia/         Configuração versionada da IA (modelo, parâmetros, limiares)
tests/             Testes automáticos (unitários e de integração)
.github/workflows/ Pipeline CI/CD (testes, SAST, DAST, IA)
docs/              Documentação técnica
```

## API REST

Todas as respostas são JSON (exceto o 204).

| Método | Rota | Descrição | Respostas |
| --- | --- | --- | --- |
| GET | `/api/tarefas` | Lista as tarefas | 200 |
| POST | `/api/tarefas` | Cria uma tarefa | 201 (com cabeçalho `Location`), 400 |
| GET | `/api/tarefas/:id` | Obtém uma tarefa | 200, 404 |
| PUT | `/api/tarefas/:id` | Substitui a tarefa (o que não é enviado volta ao valor por omissão) | 200, 400, 404 |
| PATCH | `/api/tarefas/:id` | Altera só os campos enviados | 200, 400, 404 |
| DELETE | `/api/tarefas/:id` | Elimina a tarefa | 204, 404 |
| GET | `/health` | Estado do servidor | 200 |

Outros códigos de erro: `405` (método não permitido, com cabeçalho `Allow`), `413` (corpo com mais de 10 KB) e `415` (o `Content-Type` tem de ser `application/json`). Os erros têm a forma `{ "erro": "mensagem" }`.

Uma tarefa tem os campos `id` (UUID), `titulo` (1 a 120 caracteres), `prioridade` (`baixa`, `media`, `alta`), `prazo` (`AAAA-MM-DD` ou vazio), `estado` (`pendente`, `em_progresso`, `concluida`), `criada_em` e `atualizada_em`.

Exemplo:

```
curl -X POST http://127.0.0.1:3000/api/tarefas -H "Content-Type: application/json" -d "{\"titulo\":\"Entregar relatório\",\"prioridade\":\"alta\",\"prazo\":\"2026-12-20\"}"
```

## Segurança

Medidas na aplicação:

- **Validação no servidor** de todos os dados (`src/tarefas.js`), além das restrições `CHECK` da própria tabela SQLite.
- **Consultas SQL parametrizadas**: o texto recebido nunca é concatenado no SQL (há testes com texto de SQL malicioso).
- **Limites e tipos no pedido**: corpo máximo de 10 KB, `Content-Type` obrigatório e JSON inválido rejeitado.
- **Cabeçalhos de segurança** em todas as respostas: `Content-Security-Policy` restritiva (`default-src 'self'`, sem scripts inline), `X-Content-Type-Options`, `X-Frame-Options`, `Permissions-Policy`, `Cache-Control: no-store` e as políticas `Cross-Origin-*`.
- **Lista fechada de ficheiros estáticos**: o servidor só serve os ficheiros da interface previstos, não o sistema de ficheiros.
- A interface usa `textContent` para mostrar dados, nunca `innerHTML`.

Verificação automática no pipeline: SAST com Semgrep e DAST com OWASP ZAP (ver abaixo).

## Pipeline CI/CD

Os quatro workflows correm em cada `push` e `pull request` para `main`:

| Workflow | Ficheiro | O que faz | Evidência guardada |
| --- | --- | --- | --- |
| CI/CD Pipeline - Taskflow | `ci.yml` | `npm ci` e `npm test` em Node 22.x e 24.x | Resultado no separador Actions |
| SAST - Semgrep | `security.yml` | Análise estática de `src/` com as regras `p/javascript` e `p/security-audit`; falha se encontrar problemas | Artefacto `relatorio-sast-semgrep` (JSON) |
| DAST - OWASP ZAP | `dast.yml` | Arranca a aplicação e corre o ZAP Baseline sobre a página inicial | Artefacto `relatorio-dast-zap` (HTML) |
| Análise de Código com IA | `ia.yml` | Instala o Ollama, descarrega o modelo e corre `scripts/analisar-ia.js` | Artefacto `relatorio-ia-reprodutibilidade` (JSON) e resumo na execução |

Os relatórios podem ser descarregados na página de cada execução, em "Artifacts".

## Análise de código com IA e reprodutibilidade (P2)

O workflow de IA usa o **Ollama** com o modelo `qwen2.5-coder:1.5b` para rever `src/tarefas.js` e `src/repositorio.js`. Toda a configuração está versionada em `config/ia/config.json`, junto do código: modelo, temperatura (0), semente fixa (`seed`), tamanho do contexto, limite de tokens, penalização de repetição e limiar de semelhança.

Para cumprir a prática **P2 (pipelines de IA reprodutíveis)**, o script executa **a mesma análise duas vezes** com a mesma configuração e compara as respostas:

- calcula se as respostas são idênticas e a semelhança entre elas (palavras em comum);
- considera a análise estável se forem idênticas ou se a semelhança atingir o limiar (0,9);
- regista no relatório o modelo, o digest da versão exata do modelo, a versão da configuração e os parâmetros;
- se houver instabilidade, gera um aviso (`::warning::`) mas não falha o pipeline; só falha se o Ollama der erro.

A semente fixa e a temperatura 0 são a mitigação usada para reduzir a variação entre execuções. A lógica de comparação tem testes automáticos (`tests/ia.test.js`) que usam um servidor Ollama falso.

Como a análise é texto livre de um modelo pequeno, **serve de apoio à revisão e não de portão que bloqueia o código**.

## Práticas P1 e P2 e gestão do projeto

- **P1 (pipeline como feedback de arquitetura):** as falhas do pipeline que expõem uma decisão de arquitetura são registadas no Jira com a etiqueta "Architectural Feedback" (causa raiz, decisão exposta e correção estrutural).
- **P2:** descrita na secção anterior.
- O projeto segue Scrum, com cinco sprints de duas semanas geridos no Jira. A arquitetura está descrita em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Uso de IA no desenvolvimento

- **Sprint 4:** o assistente de IA Claude (Anthropic) foi usado para apoiar a implementação da camada de base de dados, da API REST, da ligação da interface e dos testes, com revisão e execução dos testes pela equipa.
- *(Completar: ferramentas de IA usadas nos sprints 1 a 3.)*

## Limitações conhecidas

- Não há autenticação nem contas de utilizador: todas as tarefas são partilhadas por quem aceder ao servidor.
- A base de dados é um ficheiro SQLite local, adequado a uma instância única.
- O módulo `node:sqlite` ainda é experimental no Node 22, e por isso o Node mostra um aviso.
- O DAST analisa a página inicial e não os endpoints da API, e o SAST analisa apenas `src/`.
- O modelo de IA usado é pequeno, por isso as suas análises são limitadas e devem ser revistas por pessoas.
