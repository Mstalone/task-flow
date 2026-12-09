# Arquitetura do TaskFlow

## Estilo arquitetural

O TaskFlow é um **monólito em camadas** que expõe uma **API REST** e serve a sua própria interface web. Cada camada só depende da que está imediatamente abaixo:

```mermaid
flowchart TB
    subgraph Navegador
        UI["Interface (public/script.js, ordenacao.js)"]
    end
    subgraph Servidor["Servidor Node.js"]
        SRV["server.js<br/>estáticos, /health, cabeçalhos"]
        API["api.js<br/>rotas REST e códigos HTTP"]
        DOM["tarefas.js<br/>regras e validação"]
        REPO["repositorio.js<br/>CRUD com SQL parametrizado"]
        DB["db.js<br/>ligação e esquema"]
    end
    FICH[("SQLite<br/>data/taskflow.db")]

    UI -->|HTTP e JSON| SRV
    SRV --> API
    API --> REPO
    REPO --> DOM
    REPO --> DB
    DB --> FICH
```

| Camada | Ficheiro | Responsabilidade |
| --- | --- | --- |
| Apresentação | `public/` | Mostrar tarefas, filtros, ordenação e formulários; falar com a API |
| Entrada HTTP | `src/server.js` | Servir ficheiros estáticos, `/health` e aplicar cabeçalhos de segurança |
| API | `src/api.js` | Rotas `/api/tarefas`, leitura segura do corpo, códigos de erro |
| Domínio | `src/tarefas.js` | Regras das tarefas e validação (única fonte de verdade) |
| Persistência | `src/repositorio.js`, `src/db.js` | Operações SQL e esquema da tabela |

Regras de dependência:

- `tarefas.js` não depende de nada: pode ser testado e reutilizado sozinho.
- A API nunca fala com a base de dados diretamente; passa sempre pelo repositório.
- O repositório valida com `tarefas.js` antes de gravar, por isso nenhuma entrada (API, testes ou scripts) contorna as regras.
- O servidor recebe o repositório como argumento (`criarServidor(repositorio)`), o que permite testar com uma base em memória.

## Porque este estilo

- **Dimensão do problema:** uma aplicação de gestão de tarefas, desenvolvida por uma equipa de duas pessoas em cinco sprints. Um monólito em camadas é o mais simples de construir, testar e fazer deploy (um único processo e um único ficheiro de dados).
- **Separação de responsabilidades:** cada camada tem uma razão para mudar, o que permitiu evoluir por sprints (primeiro a interface, depois a base de dados e a API) sem reescrever o resto.
- **Testabilidade:** as camadas de baixo testam-se sem HTTP, e a API testa-se sem browser, o que mantém o pipeline rápido.
- **Alternativas consideradas:**
  - *Microserviços:* acrescentariam rede, deploy e observabilidade a um problema que não os justifica.
  - *Framework web (por exemplo Express):* não era necessário para quatro rotas, e evitá-lo deixou o projeto sem dependências, o que também reduz a superfície de ataque.
  - *Base de dados cliente-servidor (PostgreSQL, MySQL):* excessiva para uma instância única; o SQLite não exige serviço extra no pipeline.

## Fluxo de um pedido

```mermaid
sequenceDiagram
    participant B as Navegador
    participant S as server.js
    participant A as api.js
    participant R as repositorio.js
    participant D as SQLite

    B->>S: POST /api/tarefas (JSON)
    S->>S: cabeçalhos de segurança
    S->>A: pathname começa por /api
    A->>A: Content-Type, tamanho e JSON
    A->>R: criar(dados)
    R->>R: validarTarefa(dados)
    R->>D: INSERT parametrizado
    D-->>R: linha criada
    R-->>A: tarefa
    A-->>B: 201 + Location + JSON
```

## Decisões principais

| Decisão | Motivo | Consequência |
| --- | --- | --- |
| `node:sqlite` (módulo nativo) em vez de uma biblioteca externa | A versão atual do `better-sqlite3` já exige Node 22 ou superior, por isso não trazia vantagem; o módulo nativo não tem dependências | Requer Node 22.5 ou superior e o CI passou a testar em 22.x e 24.x; o módulo ainda é experimental |
| Validação numa única função (`validarTarefa`) | Evitar regras duplicadas entre interface, API e base de dados | A interface repete só uma verificação simples de título para dar resposta rápida; o servidor decide sempre |
| Restrições `CHECK` também na tabela SQLite | Defesa em profundidade: mesmo que a validação falhasse, a base recusa valores inválidos | Dois sítios a manter em sintaxe diferente |
| Consultas parametrizadas | Prevenir injeção de SQL | Nunca se constrói SQL com texto do utilizador |
| Identificadores UUID | Não revelam quantas tarefas existem nem são adivinháveis | Ids mais longos nas rotas |
| `PUT` substitui e `PATCH` altera parcialmente | Seguir a semântica HTTP; a interface usa `PATCH` para mudar só o estado | Duas rotas de atualização para manter e testar |
| `ordenacao.js` partilhado entre navegador e Node | Permite testar a lógica de prazos e ordenação no pipeline sem browser | Ficheiro escrito de forma a funcionar nos dois ambientes |
| CSP restritiva (`default-src 'self'`) | Reduz o impacto de XSS | Não é possível usar scripts ou estilos inline; todo o JavaScript fica em ficheiros |
| Lista fechada de ficheiros estáticos | Impedir acesso a ficheiros fora da interface | É preciso registar no `server.js` cada ficheiro novo da interface |

## Arquitetura do pipeline

```mermaid
flowchart LR
    P["push / pull request<br/>para main"] --> CI["CI<br/>npm ci + npm test<br/>Node 22 e 24"]
    P --> SAST["SAST<br/>Semgrep em src/"]
    P --> DAST["DAST<br/>ZAP Baseline"]
    P --> IA["IA<br/>Ollama + P2"]
    SAST --> R1["relatorio-sast-semgrep"]
    DAST --> R2["relatorio-dast-zap"]
    IA --> R3["relatorio-ia-reprodutibilidade"]
```

Os quatro workflows são independentes e correm em paralelo. Assim, uma falha num deles (por exemplo, a instabilidade da IA) não esconde o resultado dos outros, e cada um tem a sua própria evidência.

## Limitações e evolução

- Sem autenticação nem utilizadores: o passo seguinte natural seria acrescentar contas e associar cada tarefa a um dono.
- O SQLite local serve uma instância única; para várias instâncias seria preciso uma base de dados partilhada, e o repositório isolaria essa mudança.
- O DAST cobre a página e não a API; poderia usar-se o ZAP em modo API com uma descrição OpenAPI.
- O SAST cobre `src/`; pode alargar-se a `public/` e `scripts/`.
- Não há ainda camada de observabilidade (métricas e alertas), que o enunciado do projeto prevê.
