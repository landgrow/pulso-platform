import { describe, expect, it } from "vitest";
import {
  agruparVinculos,
  bloqueadoresAbertos,
  criaCicloDeBloqueio,
  normalizarPedido,
  vinculoDuplicado,
  type Vinculo,
} from "@/lib/boards/vinculos";

const bloqueia = (id: string, de: string, para: string): Vinculo => ({
  id,
  deCardId: de,
  paraCardId: para,
  tipo: "bloqueia",
});

describe("dependências entre atividades", () => {
  it("traduz o pedido da tela para o vínculo", () => {
    expect(normalizarPedido("A", "B", "bloqueada_por")).toEqual({
      deCardId: "B",
      paraCardId: "A",
      tipo: "bloqueia",
    });
    expect(normalizarPedido("A", "B", "bloqueia")).toEqual({
      deCardId: "A",
      paraCardId: "B",
      tipo: "bloqueia",
    });
  });

  it("relacionada guarda sempre na mesma direção, qualquer que seja o lado", () => {
    expect(normalizarPedido("A", "B", "relacionada")).toEqual(
      normalizarPedido("B", "A", "relacionada"),
    );
  });

  it("recusa ciclo direto e indireto de bloqueio", () => {
    const base = [bloqueia("1", "A", "B"), bloqueia("2", "B", "C")];
    expect(criaCicloDeBloqueio(base, "B", "A")).toBe(true);
    expect(criaCicloDeBloqueio(base, "C", "A")).toBe(true);
    expect(criaCicloDeBloqueio(base, "A", "C")).toBe(false);
    expect(criaCicloDeBloqueio(base, "A", "A")).toBe(true);
  });

  it("detecta vínculo duplicado, e relacionado vale nos dois sentidos", () => {
    const base: Vinculo[] = [
      bloqueia("1", "A", "B"),
      { id: "2", deCardId: "C", paraCardId: "D", tipo: "relacionado" },
    ];
    expect(
      vinculoDuplicado(base, {
        deCardId: "A",
        paraCardId: "B",
        tipo: "bloqueia",
      }),
    ).toBe(true);
    expect(
      vinculoDuplicado(base, {
        deCardId: "B",
        paraCardId: "A",
        tipo: "bloqueia",
      }),
    ).toBe(false);
    expect(
      vinculoDuplicado(base, {
        deCardId: "D",
        paraCardId: "C",
        tipo: "relacionado",
      }),
    ).toBe(true);
  });

  it("agrupa por ponto de vista da atividade aberta", () => {
    const vinculos: Vinculo[] = [
      bloqueia("1", "X", "A"),
      bloqueia("2", "A", "Y"),
      { id: "3", deCardId: "A", paraCardId: "Z", tipo: "relacionado" },
      bloqueia("4", "P", "Q"),
    ];
    const g = agruparVinculos("A", vinculos);
    expect(g.bloqueadoPor.map((v) => v.id)).toEqual(["1"]);
    expect(g.bloqueia.map((v) => v.id)).toEqual(["2"]);
    expect(g.relacionados.map((v) => v.id)).toEqual(["3"]);
  });

  it("só atrapalha quem ainda não foi concluído", () => {
    const vinculos = [bloqueia("1", "X", "A"), bloqueia("2", "Y", "A")];
    expect(bloqueadoresAbertos("A", vinculos, new Set(["X"]))).toEqual(["Y"]);
    expect(bloqueadoresAbertos("A", vinculos, new Set(["X", "Y"]))).toEqual([]);
  });
});
