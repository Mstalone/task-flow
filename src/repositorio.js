// Operações sobre as tarefas na base de dados.
// Todas as consultas são parametrizadas (nunca se concatena texto no SQL).

const { randomUUID } = require("node:crypto");
const { validarTarefa } = require("./tarefas");

const COLUNAS = "id, titulo, prioridade, prazo, estado, criada_em, atualizada_em";

function criarRepositorio(db) {
  const consultas = {
    listar: db.prepare(
      `SELECT ${COLUNAS} FROM tarefas ORDER BY criada_em ASC, rowid ASC`
    ),
    obter: db.prepare(`SELECT ${COLUNAS} FROM tarefas WHERE id = ?`),
    inserir: db.prepare(
      `INSERT INTO tarefas (${COLUNAS}) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ),
    atualizar: db.prepare(
      `UPDATE tarefas
          SET titulo = ?, prioridade = ?, prazo = ?, estado = ?, atualizada_em = ?
        WHERE id = ?`
    ),
    eliminar: db.prepare("DELETE FROM tarefas WHERE id = ?")
  };

  // O node:sqlite devolve objetos sem protótipo; copiamos para objetos normais.
  const paraObjeto = linha => (linha ? { ...linha } : null);

  return {
    listar() {
      return consultas.listar.all().map(paraObjeto);
    },

    obter(id) {
      return paraObjeto(consultas.obter.get(String(id)));
    },

    criar(dados) {
      const tarefa = validarTarefa(dados);
      const agora = new Date().toISOString();
      const id = randomUUID();

      consultas.inserir.run(
        id,
        tarefa.titulo,
        tarefa.prioridade,
        tarefa.prazo,
        tarefa.estado,
        agora,
        agora
      );

      return this.obter(id);
    },

    // Atualização parcial: só altera os campos recebidos.
    // Devolve a tarefa atualizada, ou null se o id não existir.
    atualizar(id, alteracoes) {
      const atual = this.obter(id);

      if (!atual) {
        return null;
      }

      const tarefa = validarTarefa({ ...atual, ...alteracoes });

      consultas.atualizar.run(
        tarefa.titulo,
        tarefa.prioridade,
        tarefa.prazo,
        tarefa.estado,
        new Date().toISOString(),
        atual.id
      );

      return this.obter(atual.id);
    },

    // Devolve true se a tarefa existia e foi eliminada.
    eliminar(id) {
      return consultas.eliminar.run(String(id)).changes > 0;
    }
  };
}

module.exports = { criarRepositorio };
