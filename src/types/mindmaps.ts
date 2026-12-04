export interface MindMapNode {
  id: string;
  text: string;
  color: string;
  children: MindMapNode[];
  collapsed?: boolean;
  pos?: { x: number; y: number };
  note?: string;
  /** Lado em que o tópico sai do pai. Sem isso, segue o lado do pai. */
  grow?: MindBranchSide;
  /** Quanto a pessoa arrastou o galho a partir do lugar automático. */
  offset?: { x: number; y: number };
  shape?: MindShape;
  /** Só contorno, sem preenchimento. */
  outline?: boolean;
  /** Aparência do mapa todo e elementos soltos — só a raiz usa. */
  dashed?: boolean;
  arrow?: boolean;
  items?: MindItem[];
  /** Setas puxadas entre elementos e tópicos — só a raiz usa. */
  connectors?: MindConnector[];
  /** Sempre passar por `safeLink` antes de usar como `href`. */
  link?: string;
  /** Aparência do mapa todo — só a raiz usa. */
  line?: MindLineStyle;
  direction?: MindDirection;
}

export type MindLineStyle = "curva" | "reta" | "cotovelo";
export type MindBranchSide = "direita" | "esquerda" | "cima" | "baixo";
export type MindDirection = "ambos" | MindBranchSide;
export type MindShape = "linha" | "quadrada" | "arredondada" | "pilula";
export type MindItemKind =
  "postit" | "retangulo" | "circulo" | "losango" | "emoji" | "quadro";

/** Elemento solto no mapa; `x`/`y` partem do tema central. */
export interface MindItem {
  id: string;
  kind: MindItemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
}

/** `from`/`to` são ids de elemento solto ou de tópico. */
export interface MindConnector {
  id: string;
  from: string;
  to: string;
}

export interface MindMapSummary {
  id: string;
  name: string;
  updated_at: string;
}

/** radial = árvore com setas (preview / MindMeister). Os outros 3 são os templates estruturados. */
export type MindMapLayout = "radial" | "columns" | "quadrant" | "canvas-grid";

export const STRUCTURED_LAYOUTS: MindMapLayout[] = [
  "columns",
  "quadrant",
  "canvas-grid",
];

export function isStructuredLayout(layout: MindMapLayout): boolean {
  return STRUCTURED_LAYOUTS.includes(layout);
}

export interface MindMap {
  id: string;
  org_id: string;
  name: string;
  tree: MindMapNode;
  layout: MindMapLayout;
}

export interface MindMapTemplate {
  key: string;
  icon: string;
  title: string;
  desc: string;
}

/** Mesma lista de templates do protótipo (MM_TEMPLATES) — "em-branco" é a árvore radial. */
export const MIND_MAP_TEMPLATES: MindMapTemplate[] = [
  {
    key: "em-branco",
    icon: "📄",
    title: "Em branco",
    desc: "Só o tema central. Ramifique com o +.",
  },
  {
    key: "scamper",
    icon: "🧩",
    title: "SCAMPER",
    desc: "Técnica de ideação: 7 formas de repensar algo.",
  },
  {
    key: "retrospectiva",
    icon: "🔁",
    title: "Retrospectiva",
    desc: "O que funcionou, o que não funcionou, ações.",
  },
  {
    key: "plano-comunicacao",
    icon: "📣",
    title: "Plano de Comunicação",
    desc: "Público, mensagem, canal, frequência.",
  },
  {
    key: "canva",
    icon: "💼",
    title: "Canva",
    desc: "Proposta de valor, clientes, receita, custos...",
  },
  {
    key: "escopo-projeto",
    icon: "🗂️",
    title: "Escopo de Projeto",
    desc: "Objetivos, entregáveis, prazo, restrições.",
  },
  {
    key: "swot",
    icon: "🧭",
    title: "Análise SWOT",
    desc: "Forças, fraquezas, oportunidades e ameaças.",
  },
  {
    key: "matriz-decisao",
    icon: "🎯",
    title: "Matriz de Decisão",
    desc: "Urgente x importante: o que priorizar.",
  },
];
