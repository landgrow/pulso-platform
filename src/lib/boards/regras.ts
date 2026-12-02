/**
 * Automações do quadro: "quando acontece X, faz Y". Regras puras, sem banco.
 */

export type Prioridade = "alta" | "media" | "baixa";

export type Gatilho =
  | { tipo: "card_criado" }
  | { tipo: "card_movido"; colunaId: string }
  | { tipo: "prioridade_alterada"; para?: Prioridade }
  | { tipo: "responsavel_atribuido" };

export type Acao =
  | { tipo: "definir_prioridade"; prioridade: Prioridade }
  | { tipo: "definir_responsavel"; userId: string }
  | { tipo: "mover_para_coluna"; colunaId: string }
  | { tipo: "comentar"; texto: string }
  | { tipo: "notificar"; userId: string }
  /** Uma tarefa por linha: "ação | responsável | prazo". */
  | { tipo: "criar_tarefas"; texto: string; comoSubtarefas: boolean }
  | { tipo: "priorizar_com_ia" };

export interface Regra {
  id: string;
  nome: string;
  ativo: boolean;
  gatilho: Gatilho;
  acoes: Acao[];
}

export type EventoCard =
  | { tipo: "card_criado" }
  | { tipo: "card_movido"; colunaId: string }
  | { tipo: "prioridade_alterada"; prioridade: Prioridade }
  | { tipo: "responsavel_atribuido" };

export const GATILHOS: { tipo: Gatilho["tipo"]; label: string }[] = [
  { tipo: "card_criado", label: "Quando uma tarefa é criada" },
  { tipo: "card_movido", label: "Quando uma tarefa entra numa coluna" },
  { tipo: "prioridade_alterada", label: "Quando a prioridade muda" },
  { tipo: "responsavel_atribuido", label: "Quando alguém é atribuído" },
];

export const ACOES: { tipo: Acao["tipo"]; label: string }[] = [
  { tipo: "priorizar_com_ia", label: "Priorizar com IA" },
  { tipo: "definir_prioridade", label: "Definir a prioridade" },
  { tipo: "definir_responsavel", label: "Definir o responsável" },
  { tipo: "mover_para_coluna", label: "Mover para uma coluna" },
  { tipo: "comentar", label: "Adicionar um comentário" },
  { tipo: "notificar", label: "Notificar alguém" },
  { tipo: "criar_tarefas", label: "Criar tarefas de uma lista" },
];

/** Limite de encadeamento: uma regra que move o cartão pode disparar outra. */
export const PROFUNDIDADE_MAXIMA = 3;

function gatilhoCasa(gatilho: Gatilho, evento: EventoCard): boolean {
  if (gatilho.tipo !== evento.tipo) return false;
  if (gatilho.tipo === "card_movido" && evento.tipo === "card_movido") {
    return gatilho.colunaId === evento.colunaId;
  }
  if (
    gatilho.tipo === "prioridade_alterada" &&
    evento.tipo === "prioridade_alterada"
  ) {
    return gatilho.para === undefined || gatilho.para === evento.prioridade;
  }
  return true;
}

/** Regras ativas cujo gatilho casa com o evento, na ordem em que foram dadas. */
export function regrasQueDisparam(
  regras: readonly Regra[],
  evento: EventoCard,
): Regra[] {
  return regras.filter((r) => r.ativo && gatilhoCasa(r.gatilho, evento));
}

const PRIORIDADES: readonly string[] = ["alta", "media", "baixa"];

/** Lê um gatilho vindo do banco ou da tela. Formato inválido vira null. */
export function lerGatilho(bruto: unknown): Gatilho | null {
  if (!bruto || typeof bruto !== "object") return null;
  const g = bruto as Record<string, unknown>;
  switch (g.tipo) {
    case "card_criado":
      return { tipo: "card_criado" };
    case "responsavel_atribuido":
      return { tipo: "responsavel_atribuido" };
    case "card_movido":
      return typeof g.colunaId === "string" && g.colunaId
        ? { tipo: "card_movido", colunaId: g.colunaId }
        : null;
    case "prioridade_alterada":
      return typeof g.para === "string" && PRIORIDADES.includes(g.para)
        ? { tipo: "prioridade_alterada", para: g.para as Prioridade }
        : { tipo: "prioridade_alterada" };
    default:
      return null;
  }
}

export function lerAcao(bruto: unknown): Acao | null {
  if (!bruto || typeof bruto !== "object") return null;
  const a = bruto as Record<string, unknown>;
  switch (a.tipo) {
    case "priorizar_com_ia":
      return { tipo: "priorizar_com_ia" };
    case "definir_prioridade":
      return typeof a.prioridade === "string" &&
        PRIORIDADES.includes(a.prioridade)
        ? { tipo: "definir_prioridade", prioridade: a.prioridade as Prioridade }
        : null;
    case "definir_responsavel":
      return typeof a.userId === "string" && a.userId
        ? { tipo: "definir_responsavel", userId: a.userId }
        : null;
    case "notificar":
      return typeof a.userId === "string" && a.userId
        ? { tipo: "notificar", userId: a.userId }
        : null;
    case "criar_tarefas":
      return typeof a.texto === "string" && a.texto.trim()
        ? {
            tipo: "criar_tarefas",
            texto: a.texto.slice(0, 4000),
            comoSubtarefas: a.comoSubtarefas === true,
          }
        : null;
    case "mover_para_coluna":
      return typeof a.colunaId === "string" && a.colunaId
        ? { tipo: "mover_para_coluna", colunaId: a.colunaId }
        : null;
    case "comentar":
      return typeof a.texto === "string" && a.texto.trim()
        ? { tipo: "comentar", texto: a.texto.trim().slice(0, 500) }
        : null;
    default:
      return null;
  }
}

export function lerAcoes(bruto: unknown): Acao[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((item) => {
    const acao = lerAcao(item);
    return acao ? [acao] : [];
  });
}

/** Frase curta de uma regra, para listar na tela. */
export function descreverRegra(
  regra: Pick<Regra, "gatilho" | "acoes">,
  rotuloColuna: (colunaId: string) => string,
  rotuloPessoa: (userId: string) => string,
): string {
  const g = regra.gatilho;
  const quando =
    g.tipo === "card_criado"
      ? "Quando uma tarefa é criada"
      : g.tipo === "card_movido"
        ? `Quando uma tarefa entra em ${rotuloColuna(g.colunaId)}`
        : g.tipo === "prioridade_alterada"
          ? g.para
            ? `Quando a prioridade vira ${g.para}`
            : "Quando a prioridade muda"
          : "Quando alguém é atribuído";
  const faz = regra.acoes
    .map((a) => {
      switch (a.tipo) {
        case "priorizar_com_ia":
          return "priorizar com IA";
        case "definir_prioridade":
          return `definir prioridade ${a.prioridade}`;
        case "definir_responsavel":
          return `atribuir a ${rotuloPessoa(a.userId)}`;
        case "mover_para_coluna":
          return `mover para ${rotuloColuna(a.colunaId)}`;
        case "comentar":
          return "comentar";
        case "notificar":
          return `notificar ${rotuloPessoa(a.userId)}`;
        case "criar_tarefas":
          return a.comoSubtarefas
            ? "criar subtarefas da lista"
            : "criar tarefas da lista";
      }
    })
    .join(" e ");
  return `${quando}, ${faz || "sem ação"}`;
}

/** Lê a resposta do modelo para "Priorizar com IA": só aceita alta, media ou baixa. */
export function lerPrioridadeDoModelo(texto: string): Prioridade | null {
  const achado = texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .match(/\b(alta|media|baixa)\b/);
  return (achado?.[1] as Prioridade | undefined) ?? null;
}
