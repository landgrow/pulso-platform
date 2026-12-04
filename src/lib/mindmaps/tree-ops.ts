import type { MindBranchSide, MindMapNode } from "@/types/mindmaps";
import type { TreeLayout } from "@/lib/mindmaps/tree-layout";

export type DropPosition = "child" | "before" | "after";
export type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export function findNode(root: MindMapNode, id: string): MindMapNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export function findParent(root: MindMapNode, id: string): MindMapNode | null {
  for (const child of root.children) {
    if (child.id === id) return root;
    const found = findParent(child, id);
    if (found) return found;
  }
  return null;
}

export function countDescendants(node: MindMapNode): number {
  return node.children.reduce((n, c) => n + 1 + countDescendants(c), 0);
}

function clearPositions(node: MindMapNode): void {
  delete node.pos;
  delete node.offset;
  node.children.forEach(clearPositions);
}

/**
 * Move um galho para dentro, antes ou depois de outro tópico.
 * Devolve a própria `root` quando o movimento não é possível.
 *
 * shortcut: no 1º nível o lado (direita/esquerda) vem da ordem, então reordenar
 * ali pode trocar ramos de lado; gravar o lado no nó se isso incomodar.
 */
export function moveNode(
  root: MindMapNode,
  id: string,
  targetId: string,
  where: DropPosition,
): MindMapNode {
  if (id === root.id || id === targetId) return root;
  if (targetId === root.id && where !== "child") return root;
  const next = structuredClone(root);
  const node = findNode(next, id);
  const oldParent = findParent(next, id);
  if (!node || !oldParent || findNode(node, targetId)) return root;
  oldParent.children = oldParent.children.filter((c) => c.id !== id);

  const target = findNode(next, targetId);
  const parent = where === "child" ? target : findParent(next, targetId);
  if (!target || !parent) return root;
  const index =
    where === "child"
      ? parent.children.length
      : parent.children.indexOf(target) + (where === "after" ? 1 : 0);
  parent.children.splice(index, 0, node);
  parent.collapsed = false;
  clearPositions(node);
  // No lugar novo o galho segue o lado do tópico em que foi solto.
  if (where !== "child" && target.grow) node.grow = target.grow;
  else delete node.grow;
  return next;
}

const ARROW_SIDE: Record<ArrowKey, MindBranchSide> = {
  ArrowUp: "cima",
  ArrowDown: "baixo",
  ArrowLeft: "esquerda",
  ArrowRight: "direita",
};

const OPPOSITE: Record<MindBranchSide, MindBranchSide> = {
  cima: "baixo",
  baixo: "cima",
  esquerda: "direita",
  direita: "esquerda",
};

/** Tópico vizinho para a navegação por setas, na posição em que aparece na tela. */
export function neighborId(
  layout: TreeLayout,
  id: string,
  key: ArrowKey,
): string | null {
  const current = layout.nodes.find((n) => n.id === id);
  if (!current) return null;

  const towards = ARROW_SIDE[key];
  if (current.dir === OPPOSITE[towards]) {
    return layout.edges.find((e) => e.toId === id)?.fromId ?? null;
  }
  const child = layout.edges
    .filter((e) => e.fromId === id)
    .map((e) => layout.nodes.find((n) => n.id === e.toId))
    .find((n) => n?.dir === towards);
  if (child) return child.id;

  // Sem galho naquele lado: anda entre os vizinhos do mesmo nível.
  const vertical = towards === "cima" || towards === "baixo";
  const stacked = current.dir === "direita" || current.dir === "esquerda";
  if (!current.dir || vertical !== stacked) return null;
  const line = layout.nodes
    .filter((n) => n.depth === current.depth && n.dir === current.dir)
    .sort((a, b) => (vertical ? a.y - b.y : a.x - b.x));
  const step = towards === "cima" || towards === "esquerda" ? -1 : 1;
  return line[line.findIndex((n) => n.id === id) + step]?.id ?? null;
}

/** Só endereço web: o link vem de dado gravado e vira `href` na tela. */
export function safeLink(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z]+:/i.test(text) ? text : `https://${text}`);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export type History<T> = { past: T[]; future: T[] };

const HISTORY_LIMIT = 50;

export function pushHistory<T>(history: History<T>, previous: T): History<T> {
  return {
    past: [...history.past, previous].slice(-HISTORY_LIMIT),
    future: [],
  };
}

export function stepHistory<T>(
  history: History<T>,
  current: T,
  direction: "undo" | "redo",
): { history: History<T>; value: T } | null {
  const from = direction === "undo" ? history.past : history.future;
  const value = from.at(-1);
  if (value === undefined) return null;
  const rest = from.slice(0, -1);
  return {
    value,
    history:
      direction === "undo"
        ? { past: rest, future: [...history.future, current] }
        : { past: [...history.past, current], future: rest },
  };
}
