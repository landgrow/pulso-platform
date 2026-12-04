import { describe, expect, it } from "vitest";
import { layoutMindTree, mindEdgePath } from "@/lib/mindmaps/tree-layout";
import {
  countDescendants,
  findParent,
  moveNode,
  neighborId,
  pushHistory,
  safeLink,
  stepHistory,
} from "@/lib/mindmaps/tree-ops";
import { fitMapView } from "@/lib/mindmaps/viewport";
import type { MindMapNode } from "@/types/mindmaps";

function node(id: string, children: MindMapNode[] = []): MindMapNode {
  return { id, text: id, color: "#000", children };
}

const tree = node("root", [node("a", [node("a1"), node("a2")]), node("b")]);
const ids = (n: MindMapNode | null): string[] =>
  n?.children.map((c) => c.id) ?? [];

describe("moveNode", () => {
  it("muda de pai, reordena e não altera o original", () => {
    expect(findParent(moveNode(tree, "a1", "b", "child"), "a1")?.id).toBe("b");
    expect(ids(findParent(moveNode(tree, "a2", "a1", "before"), "a2"))).toEqual(
      ["a2", "a1"],
    );
    expect(ids(tree.children[0] ?? null)).toEqual(["a1", "a2"]);
  });

  it("recusa mover a raiz, para dentro de si ou ao lado da raiz", () => {
    expect(moveNode(tree, "root", "b", "child")).toBe(tree);
    expect(moveNode(tree, "a", "a1", "child")).toBe(tree);
    expect(moveNode(tree, "a", "root", "after")).toBe(tree);
  });
});

describe("navegação e contagem", () => {
  const layout = layoutMindTree(tree);

  it("segue o lado em que o ramo aparece", () => {
    expect(neighborId(layout, "root", "ArrowRight")).toBe("a");
    expect(neighborId(layout, "root", "ArrowLeft")).toBe("b");
    expect(neighborId(layout, "a", "ArrowLeft")).toBe("root");
    expect(neighborId(layout, "b", "ArrowRight")).toBe("root");
    expect(neighborId(layout, "a1", "ArrowDown")).toBe("a2");
    expect(neighborId(layout, "a1", "ArrowUp")).toBeNull();
  });

  it("conta todos os tópicos do galho", () => {
    expect(countDescendants(tree)).toBe(4);
  });
});

describe("histórico", () => {
  it("desfaz e refaz", () => {
    const undone = stepHistory(
      pushHistory({ past: [], future: [] }, 1),
      2,
      "undo",
    );
    expect(undone?.value).toBe(1);
    expect(stepHistory(undone!.history, 1, "redo")?.value).toBe(2);
    expect(stepHistory({ past: [], future: [] }, 1, "undo")).toBeNull();
  });
});

describe("fitMapView", () => {
  it("reduz e centraliza, sem ampliar além de 100%", () => {
    const big = fitMapView(
      { width: 2000, height: 500 },
      { width: 1000, height: 500 },
    );
    expect(big.scale).toBeCloseTo(0.468);
    expect(big.x).toBeCloseTo(32);
    const small = fitMapView(
      { width: 200, height: 100 },
      { width: 1000, height: 500 },
    );
    expect(small).toEqual({ scale: 1, x: 400, y: 200 });
  });
});

describe("aparência do mapa", () => {
  it("põe todos os ramos no lado escolhido", () => {
    const sides = (direction: "direita" | "esquerda") =>
      layoutMindTree({ ...tree, direction })
        .nodes.filter((n) => n.depth > 0)
        .map((n) => n.side);
    expect(new Set(sides("direita"))).toEqual(new Set([1]));
    expect(new Set(sides("esquerda"))).toEqual(new Set([-1]));
  });

  it("desenha reta, ângulo ou curva", () => {
    const edge = {
      fromId: "a",
      toId: "b",
      color: "#000",
      x1: 0,
      y1: 0,
      x2: 10,
      y2: 20,
    };
    expect(mindEdgePath(edge, "reta")).toBe("M 0 0 L 10 20");
    expect(mindEdgePath(edge, "cotovelo")).toBe("M 0 0 H 5 V 20 H 10");
    expect(mindEdgePath(edge)).toContain(" C ");
  });
});

describe("safeLink", () => {
  it("completa o https e recusa o que não é endereço web", () => {
    expect(safeLink(" landgrow.com.br ")).toBe("https://landgrow.com.br/");
    expect(safeLink("http://a.com/x")).toBe("http://a.com/x");
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink("data:text/html,x")).toBeNull();
    expect(safeLink("")).toBeNull();
  });
});

describe("galhos para os quatro lados", () => {
  const sides = ["direita", "esquerda", "cima", "baixo"] as const;
  const branch = (id: string, grow: (typeof sides)[number]): MindMapNode => ({
    ...node(id, [node(`${id}1`), node(`${id}2`), node(`${id}3`)]),
    grow,
  });
  const laid = layoutMindTree(
    node("root", [
      ...sides.map((side) => branch(side, side)),
      branch("extra", "cima"),
    ]),
  );
  const at = (id: string) => laid.nodes.find((n) => n.id === id)!;

  it("põe cada galho do seu lado", () => {
    const root = at("root");
    expect(at("direita").x).toBeGreaterThan(root.x + root.w);
    expect(at("esquerda").x + at("esquerda").w).toBeLessThan(root.x);
    expect(at("cima").y).toBeLessThan(root.y);
    expect(at("baixo").y).toBeGreaterThan(root.y);
    expect(at("cima1").y).toBeLessThan(at("cima").y);
    expect(neighborId(laid, "root", "ArrowUp")).toBe("cima");
    expect(neighborId(laid, "cima", "ArrowDown")).toBe("root");
    expect(neighborId(laid, "cima", "ArrowRight")).toBe("extra");
  });

  it("não sobrepõe tópicos", () => {
    for (const a of laid.nodes) {
      for (const b of laid.nodes) {
        if (a === b) continue;
        const apart =
          a.x + a.w <= b.x || b.x + b.w <= a.x || Math.abs(a.y - b.y) >= 38;
        expect(apart, `${a.id} x ${b.id}`).toBe(true);
      }
    }
  });
});
