import { describe, expect, it } from "vitest";
import { mapaEmTexto } from "@/lib/sid/mapa";
import type { MindMapNode } from "@/types/mindmaps";

const node = (text: string, children: MindMapNode[] = []): MindMapNode => ({
  id: text,
  text,
  color: "#000",
  children,
});

describe("o que o SID lê do mapa", () => {
  it("manda tópicos indentados, elementos com texto e setas pelo nome", () => {
    const tree = node("Plano", [node("Vendas", [node("Leads")])]);
    tree.items = [
      {
        id: "i1",
        kind: "postit",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        text: "Meta",
        color: "#fff",
      },
      {
        id: "i2",
        kind: "losango",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        text: "",
        color: "#fff",
      },
    ];
    tree.connectors = [
      { id: "c1", from: "i2", to: "Leads" },
      { id: "c2", from: "i1", to: "apagado" },
    ];
    expect(mapaEmTexto("Comercial", tree)).toBe(
      [
        "MAPA MENTAL: Comercial",
        "- Plano",
        "  - Vendas",
        "    - Leads",
        "ELEMENTOS SOLTOS",
        "- postit: Meta",
        "SETAS",
        "- losango → Leads",
      ].join("\n"),
    );
  });
});
