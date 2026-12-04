import { describe, expect, it } from "vitest";
import { connectorPath, facingSide } from "@/lib/mindmaps/connectors";

const a = { id: "a", x: 0, y: 0, w: 100, h: 100 };
const b = { id: "b", x: 300, y: 0, w: 100, h: 100 };

describe("setas do mapa", () => {
  it("escolhe o lado virado para o destino", () => {
    expect(facingSide(a, { x: 400, y: 50 })).toBe("direita");
    expect(facingSide(a, { x: 50, y: -400 })).toBe("cima");
  });

  it("vai do meio de um lado ao meio do outro, com a ponta no destino", () => {
    const { line, head, middle } = connectorPath(a, b);
    expect(line.startsWith("M 100 50 C")).toBe(true);
    expect(line.endsWith("300 50")).toBe(true);
    expect(head).toBe("M 291 45 L 300 50 L 291 55");
    expect(middle).toEqual({ x: 200, y: 50 });
  });
});
