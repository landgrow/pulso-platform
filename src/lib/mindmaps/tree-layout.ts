import type {
  MindBranchSide,
  MindLineStyle,
  MindMapNode,
} from "@/types/mindmaps";

export const TREE_NODE_W = 210;
export const TREE_ROOT_W = 210;
export const TREE_NODE_H = 38;
export const TREE_ROOT_H = 44;
export const TREE_LEAF_H = 28;
export const TREE_LEVEL_GAP = 90;
export const TREE_LEAF_GAP = 46;
/** Distância entre centros quando o galho sai por cima ou por baixo. */
export const TREE_VERTICAL_GAP = 90;
const TREE_COLUMN_GAP = 28;
export const TREE_PAD = 56;
export const TREE_NODE_HALF_H = TREE_NODE_H / 2;

export type LaidNode = {
  id: string;
  text: string;
  color: string;
  depth: number;
  side: -1 | 0 | 1;
  /** Para onde o tópico saiu do pai; a raiz não tem. */
  dir: MindBranchSide | null;
  x: number;
  y: number;
  w: number;
  h: number;
  collapsed: boolean;
  hasChildren: boolean;
};

export type LaidEdge = {
  fromId: string;
  toId: string;
  color: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Eixo em que a linha sai e chega; padrão horizontal. */
  axis?: "x" | "y";
};

export type TreeLayout = {
  nodes: LaidNode[];
  edges: LaidEdge[];
  width: number;
  height: number;
};

type Working = LaidNode & {
  childIds: string[];
  pos?: { x: number; y: number };
  offset?: { x: number; y: number };
};

type Box = { left: number; right: number; top: number; bottom: number };

const SIDES: MindBranchSide[] = ["direita", "esquerda", "cima", "baixo"];

function sizeFor(node: MindMapNode, depth: number): { w: number; h: number } {
  const h = depth === 0 ? TREE_ROOT_H : depth === 1 ? TREE_NODE_H : TREE_LEAF_H;
  const minW = depth === 0 ? 88 : depth === 1 ? 64 : 40;
  const pad = depth === 0 ? 44 : depth === 1 ? 32 : 10;
  const char = depth === 0 ? 8.2 : depth === 1 ? 7.4 : 7.2;
  const w = Math.min(
    220,
    Math.max(minW, Math.ceil(node.text.length * char) + pad),
  );
  return { w, h };
}

function visibleChildren(node: MindMapNode): MindMapNode[] {
  if (node.collapsed) return [];
  return node.children ?? [];
}

/** `x` é a borda esquerda e `y` o centro vertical do tópico. */
function boxOf(n: Working): Box {
  return {
    left: n.x,
    right: n.x + n.w,
    top: n.y - TREE_NODE_HALF_H,
    bottom: n.y + TREE_NODE_HALF_H,
  };
}

function bounds(nodes: Working[]): Box {
  const boxes = nodes.map(boxOf);
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    right: Math.max(...boxes.map((b) => b.right)),
    top: Math.min(...boxes.map((b) => b.top)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

function shift(nodes: Working[], dx: number, dy: number): void {
  nodes.forEach((n) => {
    n.x += dx;
    n.y += dy;
  });
}

/** Quanto o grupo ainda precisa andar no seu sentido para não cobrir nada. */
function clearance(
  group: Working[],
  placed: Working[],
  side: MindBranchSide,
): number {
  const horizontal = side === "direita" || side === "esquerda";
  let extra = 0;
  for (const g of group.map(boxOf)) {
    for (const p of placed.map(boxOf)) {
      const crosses = horizontal
        ? g.top < p.bottom && p.top < g.bottom
        : g.left < p.right + TREE_COLUMN_GAP &&
          p.left < g.right + TREE_COLUMN_GAP;
      if (!crosses) continue;
      const need =
        side === "direita"
          ? p.right + TREE_COLUMN_GAP - g.left
          : side === "esquerda"
            ? g.right - (p.left - TREE_COLUMN_GAP)
            : side === "baixo"
              ? p.bottom + TREE_COLUMN_GAP - g.top
              : g.bottom - (p.top - TREE_COLUMN_GAP);
      extra = Math.max(extra, need);
    }
  }
  return extra;
}

/** Monta o galho com o próprio tópico em (0, 0); ele é o 1º da lista. */
function place(
  node: MindMapNode,
  depth: number,
  dir: MindBranchSide | null,
  sideOf: (child: MindMapNode) => MindBranchSide,
): Working[] {
  const kids = visibleChildren(node);
  const size = sizeFor(node, depth);
  const self: Working = {
    id: node.id,
    text: node.text,
    color: node.color,
    depth,
    dir,
    side: dir === "direita" ? 1 : dir === "esquerda" ? -1 : 0,
    x: 0,
    y: 0,
    w: size.w,
    h: size.h,
    collapsed: Boolean(node.collapsed),
    hasChildren: (node.children ?? []).length > 0,
    childIds: kids.map((c) => c.id),
  };
  if (node.pos) self.pos = node.pos;
  if (node.offset) self.offset = node.offset;
  const placed: Working[] = [self];
  const bySide = new Map(kids.map((c) => [c.id, sideOf(c)]));

  for (const side of SIDES) {
    const branches = kids
      .filter((c) => bySide.get(c.id) === side)
      .map((c) => place(c, depth + 1, side, (child) => child.grow ?? side));
    if (branches.length === 0) continue;
    const horizontal = side === "direita" || side === "esquerda";
    let cursor = 0;
    branches.forEach((branch) => {
      const box = bounds(branch);
      if (horizontal) {
        const dy = cursor - box.top;
        shift(branch, 0, dy);
        cursor = dy + box.bottom + TREE_LEAF_GAP - TREE_NODE_HALF_H * 2;
      } else {
        const dx = cursor - box.left;
        shift(branch, dx, 0);
        cursor = dx + box.right + TREE_COLUMN_GAP;
      }
    });

    const group = branches.flat();
    const first = branches[0]?.[0];
    const last = branches.at(-1)?.[0];
    if (!first || !last) continue;
    const step = TREE_NODE_W + TREE_LEVEL_GAP;
    if (horizontal) {
      const x = side === "direita" ? step : -step;
      shift(group, x, -(first.y + last.y) / 2);
    } else {
      const middle = (first.x + first.w / 2 + last.x + last.w / 2) / 2;
      const y = side === "baixo" ? TREE_VERTICAL_GAP : -TREE_VERTICAL_GAP;
      shift(group, self.w / 2 - middle, y);
    }
    const extra = clearance(group, placed, side);
    if (side === "direita") shift(group, extra, 0);
    else if (side === "esquerda") shift(group, -extra, 0);
    else if (side === "baixo") shift(group, 0, extra);
    else shift(group, 0, -extra);
    placed.push(...group);
  }
  return placed;
}

/** Liga o pai ao filho pelos lados que se encaram, também após arraste. */
function edgeEnds(
  parent: LaidNode,
  child: LaidNode,
): Pick<LaidEdge, "x1" | "y1" | "x2" | "y2" | "axis"> {
  const parentMid = parent.x + parent.w / 2;
  const childMid = child.x + child.w / 2;
  if (child.dir === "cima" || child.dir === "baixo") {
    const below = child.y >= parent.y;
    return {
      axis: "y",
      x1: parentMid,
      y1: parent.y + (below ? parent.h : -parent.h) / 2,
      x2: childMid,
      y2: child.y + (below ? -child.h : child.h) / 2,
    };
  }
  const toRight = childMid >= parentMid;
  return {
    axis: "x",
    x1: toRight ? parent.x + parent.w : parent.x,
    y1: parent.y,
    x2: toRight ? child.x : child.x + child.w,
    y2: child.y,
  };
}

function sizeOfLayout(nodes: LaidNode[]): { width: number; height: number } {
  return {
    width: Math.max(...nodes.map((n) => n.x + n.w), TREE_ROOT_W) + TREE_PAD,
    height: Math.max(...nodes.map((n) => n.y + n.h), TREE_ROOT_H) + TREE_PAD,
  };
}

/**
 * Árvore orgânica: raiz no centro; cada tópico pode abrir galhos para os
 * quatro lados. Sem lado escolhido, os ramos da raiz alternam direita e
 * esquerda. `node.pos` (arraste manual) entra depois da normalização.
 */
export function layoutMindTree(root: MindMapNode): TreeLayout {
  const direction = root.direction ?? "ambos";
  const automatic = visibleChildren(root).filter((c) => !c.grow);
  const rootSide = (child: MindMapNode): MindBranchSide => {
    if (child.grow) return child.grow;
    if (direction !== "ambos") return direction;
    return automatic.indexOf(child) % 2 === 0 ? "direita" : "esquerda";
  };
  const acc = place(root, 0, null, rootSide);

  const minX = Math.min(...acc.map((n) => n.x));
  const minY = Math.min(...acc.map((n) => n.y));
  // O arraste entra depois do enquadramento: assim o resto do mapa não pula
  // quando um galho é solto além da borda. `acc` lista o pai antes do filho.
  const moved = new Map<string, { x: number; y: number }>();
  acc.forEach((n) => {
    const inherited = moved.get(n.id) ?? { x: 0, y: 0 };
    const total = {
      x: inherited.x + (n.offset?.x ?? 0),
      y: inherited.y + (n.offset?.y ?? 0),
    };
    n.childIds.forEach((id) => moved.set(id, total));
    n.x = n.x - minX + TREE_PAD + total.x;
    n.y = n.y - minY + TREE_PAD + total.y;
    if (n.pos) {
      n.x = n.pos.x;
      n.y = n.pos.y;
    }
  });

  const nodes: LaidNode[] = acc;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: LaidEdge[] = [];
  acc.forEach(({ id, childIds }) => {
    const parent = byId.get(id);
    if (!parent) return;
    childIds.forEach((cid) => {
      const child = byId.get(cid);
      if (!child) return;
      edges.push({
        fromId: id,
        toId: cid,
        color: child.color || parent.color,
        ...edgeEnds(parent, child),
      });
    });
  });

  return { nodes, edges, ...sizeOfLayout(nodes) };
}

/** Padrão: curva cúbica tipo MindMeister, que sai e chega na horizontal. */
export function mindEdgePath(
  edge: LaidEdge,
  style: MindLineStyle = "curva",
): string {
  if (style === "reta") {
    return `M ${edge.x1} ${edge.y1} L ${edge.x2} ${edge.y2}`;
  }
  if (style === "cotovelo" && edge.axis === "y") {
    const mid = (edge.y1 + edge.y2) / 2;
    return `M ${edge.x1} ${edge.y1} V ${mid} H ${edge.x2} V ${edge.y2}`;
  }
  if (style === "cotovelo") {
    const mid = (edge.x1 + edge.x2) / 2;
    return `M ${edge.x1} ${edge.y1} H ${mid} V ${edge.y2} H ${edge.x2}`;
  }
  if (edge.axis === "y") {
    const dy = (edge.y2 - edge.y1) * 0.55;
    return `M ${edge.x1} ${edge.y1} C ${edge.x1} ${edge.y1 + dy}, ${edge.x2} ${edge.y2 - dy}, ${edge.x2} ${edge.y2}`;
  }
  const dx = (edge.x2 - edge.x1) * 0.55;
  return `M ${edge.x1} ${edge.y1} C ${edge.x1 + dx} ${edge.y1}, ${edge.x2 - dx} ${edge.y2}, ${edge.x2} ${edge.y2}`;
}

export function collectSubtreeIds(root: MindMapNode, id: string): string[] {
  const start = findInTree(root, id);
  if (!start) return [];
  const ids: string[] = [];
  function walk(node: MindMapNode): void {
    ids.push(node.id);
    (node.children ?? []).forEach(walk);
  }
  walk(start);
  return ids;
}

function findInTree(root: MindMapNode, id: string): MindMapNode | null {
  if (root.id === id) return root;
  for (const child of root.children ?? []) {
    const found = findInTree(child, id);
    if (found) return found;
  }
  return null;
}

/** Desloca um conjunto de nós já posicionados e redesenha as curvas. */
export function offsetLaidBranch(
  layout: TreeLayout,
  ids: ReadonlySet<string>,
  dx: number,
  dy: number,
): TreeLayout {
  const nodes = layout.nodes.map((n) =>
    ids.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n,
  );
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = layout.edges.map((edge) => {
    const from = byId.get(edge.fromId);
    const to = byId.get(edge.toId);
    if (!from || !to) return edge;
    return { ...edge, ...edgeEnds(from, to) };
  });
  return { nodes, edges, ...sizeOfLayout(nodes) };
}

/** Guarda onde o galho foi solto, relativo ao lugar automático. */
export function applyBranchDelta(
  root: MindMapNode,
  id: string,
  dx: number,
  dy: number,
): void {
  const top = findInTree(root, id);
  if (!top) return;
  if (!top.pos) {
    top.offset = {
      x: (top.offset?.x ?? 0) + dx,
      y: (top.offset?.y ?? 0) + dy,
    };
  }
  // Posições absolutas gravadas antes continuam andando junto com o galho.
  const walk = (node: MindMapNode): void => {
    if (node.pos) node.pos = { x: node.pos.x + dx, y: node.pos.y + dy };
    (node.children ?? []).forEach(walk);
  };
  walk(top);
}

/** Ponta de seta no fim da linha. */
export function arrowHeadPath(
  edge: LaidEdge,
  style: MindLineStyle = "curva",
): string {
  const angle =
    style === "reta"
      ? Math.atan2(edge.y2 - edge.y1, edge.x2 - edge.x1)
      : edge.axis === "y"
        ? (Math.sign(edge.y2 - edge.y1) * Math.PI) / 2
        : edge.x2 >= edge.x1
          ? 0
          : Math.PI;
  const point = (turn: number): string =>
    `${(edge.x2 - 9 * Math.cos(angle + turn)).toFixed(1)} ${(edge.y2 - 9 * Math.sin(angle + turn)).toFixed(1)}`;
  return `M ${point(0.45)} L ${edge.x2} ${edge.y2} L ${point(-0.45)}`;
}
