/**
 * Blueprints: fluxos prontos, pensados para o jeito que a Land Grow trabalha
 * no PULSO (Plano de Ação com A FAZER, EM ANDAMENTO, REVISÃO INTERNA, REVISÃO
 * DO CLIENTE e Concluído). A pessoa escolhe o blueprint e só completa o que
 * falta, como quem aprova.
 */

import { ACIONADOR_ID } from "./edicao";
import type { Fluxo } from "./engine";

export type CategoriaDoBlueprint =
  | "Primeiros passos"
  | "Plano de Ação"
  | "Atendimento ao cliente"
  | "Reuniões"
  | "Governança";

export interface Blueprint {
  id: string;
  categoria: CategoriaDoBlueprint;
  titulo: string;
  descricao: string;
  /** O que a pessoa ainda precisa escolher depois de usar. */
  completar: string;
  montar(colunaPorRotulo: (rotulo: string) => string): {
    nome: string;
    definicao: Fluxo;
  };
}

const ac = (
  proximos: string[],
  gatilho: Fluxo["nos"][number]["passo"],
): Fluxo["nos"][number] => ({
  id: ACIONADOR_ID,
  passo: gatilho,
  proximos,
});

export const BLUEPRINTS: readonly Blueprint[] = [
  {
    id: "resumir-tarefa",
    categoria: "Primeiros passos",
    titulo: "Experimente: resumir uma tarefa",
    descricao:
      "Escolha uma tarefa, a IA resume e comenta o resumo nela. O jeito mais rápido de ver um fluxo rodar.",
    completar: "Nada: já está pronto para executar.",
    montar: () => ({
      nome: "Resumir uma tarefa",
      definicao: {
        nos: [
          ac(["ia"], {
            tipo: "acionador",
            gatilho: { tipo: "manual", perguntas: [] },
          }),
          {
            id: "ia",
            passo: {
              tipo: "agente",
              instrucoes:
                "Resuma a tarefa em até 3 linhas e diga qual é o próximo passo.\nTarefa: {{tarefa.titulo}}\nStatus: {{tarefa.status}}\nPrazo: {{tarefa.prazo}}\nDetalhe: {{tarefa.observacoes}}",
            },
            proximos: ["comentario"],
          },
          {
            id: "comentario",
            passo: {
              tipo: "acao",
              acao: { tipo: "comentar", texto: "Resumo da IA: {{agente}}" },
            },
            proximos: [],
          },
        ],
      },
    }),
  },
  {
    id: "triagem-tarefa-nova",
    categoria: "Plano de Ação",
    titulo: "Triagem de tarefa nova",
    descricao:
      "Toda tarefa criada ganha prioridade da IA e um comentário com o próximo passo sugerido.",
    completar: "Nada: ative e ele passa a rodar nas tarefas novas.",
    montar: () => ({
      nome: "Triagem de tarefa nova",
      definicao: {
        nos: [
          ac(["prioridade"], {
            tipo: "acionador",
            gatilho: { tipo: "card_criado" },
          }),
          {
            id: "prioridade",
            passo: { tipo: "acao", acao: { tipo: "priorizar_com_ia" } },
            proximos: ["ia"],
          },
          {
            id: "ia",
            passo: {
              tipo: "agente",
              instrucoes:
                "Sugira o próximo passo para esta tarefa, em uma frase.\nTarefa: {{tarefa.titulo}}\nDetalhe: {{tarefa.observacoes}}",
            },
            proximos: ["comentario"],
          },
          {
            id: "comentario",
            passo: {
              tipo: "acao",
              acao: {
                tipo: "comentar",
                texto: "Próximo passo sugerido: {{agente}}",
              },
            },
            proximos: [],
          },
        ],
      },
    }),
  },
  {
    id: "alta-prioridade-aprovacao",
    categoria: "Governança",
    titulo: "Prioridade alta passa por aprovação",
    descricao:
      "Tarefa criada com prioridade alta pede a aprovação de um gestor antes de avisar o time. As demais só ganham um comentário.",
    completar: "Quem aprova, e quem é avisado depois.",
    montar: () => ({
      nome: "Prioridade alta passa por aprovação",
      definicao: {
        nos: [
          ac(["condicao"], {
            tipo: "acionador",
            gatilho: { tipo: "card_criado" },
          }),
          {
            id: "condicao",
            passo: {
              tipo: "condicao",
              campo: "prioridade",
              operador: "igual",
              valor: "alta",
            },
            proximos: [],
            sim: ["aprovacao"],
            nao: ["normal"],
          },
          {
            id: "aprovacao",
            passo: {
              tipo: "aprovacao",
              userId: "",
              mensagem:
                "Tarefa de prioridade alta: {{tarefa.titulo}}. Pode seguir?",
            },
            proximos: ["avisar"],
          },
          {
            id: "avisar",
            passo: { tipo: "acao", acao: { tipo: "notificar", userId: "" } },
            proximos: [],
          },
          {
            id: "normal",
            passo: {
              tipo: "acao",
              acao: {
                tipo: "comentar",
                texto: "Prioridade normal: segue o fluxo padrão.",
              },
            },
            proximos: [],
          },
        ],
      },
    }),
  },
  {
    id: "revisao-interna-cliente",
    categoria: "Atendimento ao cliente",
    titulo: "Revisão interna antes de ir ao cliente",
    descricao:
      "Quando a tarefa entra em REVISÃO INTERNA, a Land Grow aprova. Aprovada, ela vai para REVISÃO DO CLIENTE com um comentário. Nada chega ao cliente sem revisão.",
    completar: "Quem aprova a revisão interna.",
    montar: (coluna) => ({
      nome: "Revisão interna antes de ir ao cliente",
      definicao: {
        nos: [
          ac(["aprovacao"], {
            tipo: "acionador",
            gatilho: {
              tipo: "card_movido",
              colunaId: coluna("REVISÃO INTERNA"),
            },
          }),
          {
            id: "aprovacao",
            passo: {
              tipo: "aprovacao",
              userId: "",
              mensagem:
                "Entrega pronta para o cliente: {{tarefa.titulo}}. Aprovar?",
            },
            proximos: ["mover"],
          },
          {
            id: "mover",
            passo: {
              tipo: "acao",
              acao: {
                tipo: "mover_para_coluna",
                colunaId: coluna("REVISÃO DO CLIENTE"),
              },
            },
            proximos: ["comentario"],
          },
          {
            id: "comentario",
            passo: {
              tipo: "acao",
              acao: {
                tipo: "comentar",
                texto:
                  "Revisão interna aprovada. Enviado para revisão do cliente.",
              },
            },
            proximos: [],
          },
        ],
      },
    }),
  },
  {
    id: "resumo-ao-concluir",
    categoria: "Atendimento ao cliente",
    titulo: "Resumo da entrega ao concluir",
    descricao:
      "Quando a tarefa chega em Concluído, a IA escreve o resumo do que foi entregue e deixa nos comentários, pronto para virar relatório.",
    completar: "Nada: ative e ele roda nas tarefas concluídas.",
    montar: (coluna) => ({
      nome: "Resumo da entrega ao concluir",
      definicao: {
        nos: [
          ac(["ia"], {
            tipo: "acionador",
            gatilho: { tipo: "card_movido", colunaId: coluna("Concluído") },
          }),
          {
            id: "ia",
            passo: {
              tipo: "agente",
              instrucoes:
                "Escreva o resumo da entrega em 3 linhas, para um relatório ao cliente. Use só os dados abaixo.\nTarefa: {{tarefa.titulo}}\nResponsável: {{tarefa.responsavel}}\nDetalhe: {{tarefa.observacoes}}",
            },
            proximos: ["comentario"],
          },
          {
            id: "comentario",
            passo: {
              tipo: "acao",
              acao: {
                tipo: "comentar",
                texto: "Resumo da entrega: {{agente}}",
              },
            },
            proximos: [],
          },
        ],
      },
    }),
  },
  {
    id: "reuniao-itens-de-acao",
    categoria: "Reuniões",
    titulo: "Da reunião aos itens de ação",
    descricao:
      "Cole a ata e a IA extrai os itens de ação. Cada item vira uma tarefa no quadro, com responsável e prazo quando a ata disser, e a lista também fica comentada na tarefa da reunião.",
    completar: "Nada: ao executar, escolha a tarefa da reunião e cole a ata.",
    montar: () => ({
      nome: "Da reunião aos itens de ação",
      definicao: {
        nos: [
          ac(["ia"], {
            tipo: "acionador",
            gatilho: {
              tipo: "manual",
              perguntas: [
                { id: "ata", rotulo: "Cole a ata ou o resumo da reunião" },
              ],
            },
          }),
          {
            id: "ia",
            passo: {
              tipo: "agente",
              instrucoes:
                "Leia a ata e liste os itens de ação, um por linha, no formato: ação | responsável | prazo (use 'a definir' quando a ata não disser). Não invente nada que não esteja na ata.\n\nATA:\n{{entrada.ata}}",
            },
            proximos: ["comentario"],
          },
          {
            id: "comentario",
            passo: {
              tipo: "acao",
              acao: {
                tipo: "comentar",
                texto: "Itens de ação da reunião:\n{{agente}}",
              },
            },
            proximos: ["tarefas"],
          },
          {
            id: "tarefas",
            passo: {
              tipo: "acao",
              acao: {
                tipo: "criar_tarefas",
                texto: "{{agente}}",
                comoSubtarefas: false,
              },
            },
            proximos: [],
          },
        ],
      },
    }),
  },
];

/** Procura a coluna pelo nome, sem ligar para maiúsculas e acentos. */
export function colunaPorRotulo(
  colunas: readonly { id: string; label: string }[],
): (rotulo: string) => string {
  const limpa = (t: string): string =>
    t
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  return (rotulo) =>
    colunas.find((c) => limpa(c.label) === limpa(rotulo))?.id ?? "";
}
