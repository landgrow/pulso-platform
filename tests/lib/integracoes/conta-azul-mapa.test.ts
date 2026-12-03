import { describe, expect, it } from "vitest";
import { mapearParcela } from "@/lib/integracoes/conectores/conta-azul-mapa";

const opcoes = {
  hoje: "2026-12-02",
  referencia: (v: string) => (v ? `ref-${v.length}` : null),
};

const base = {
  id: "abc",
  data_vencimento: "2026-12-10",
  data_competencia: "2026-12-01",
  data_alteracao: "2026-12-05T14:30:00-03:00",
  categorias: [{ id: "c1", nome: "Aluguel" }],
};

describe("mapearParcela", () => {
  it("parcela em aberto vira um lançamento previsto", () => {
    const r = mapearParcela(
      {
        ...base,
        status_traduzido: "EM_ABERTO",
        total: 100,
        pago: 0,
        nao_pago: 100,
      },
      "pagar",
      opcoes,
    );
    expect(r?.gravar).toEqual([
      {
        external_id: "abc:a",
        kind: "saida",
        status: "previsto",
        amount: 100,
        competence_date: "2026-12-01",
        due_date: "2026-12-10",
        paid_at: null,
        description: "Aluguel",
        counterparty_ref: null,
      },
    ]);
    expect(r?.remover).toEqual(["abc:p"]);
  });

  it("parcela paga vira realizada e remove a parte em aberto", () => {
    const r = mapearParcela(
      {
        ...base,
        status_traduzido: "RECEBIDO",
        total: 100,
        pago: 100,
        nao_pago: 0,
      },
      "receber",
      opcoes,
    );
    expect(r?.gravar).toHaveLength(1);
    expect(r?.gravar[0]).toMatchObject({
      external_id: "abc:p",
      kind: "entrada",
      status: "realizado",
      amount: 100,
      paid_at: "2026-12-05",
    });
    expect(r?.remover).toEqual(["abc:a"]);
  });

  it("parcela paga em parte gera duas linhas", () => {
    const r = mapearParcela(
      {
        ...base,
        status_traduzido: "RECEBIDO_PARCIAL",
        total: 100,
        pago: 40,
        nao_pago: 60,
      },
      "receber",
      opcoes,
    );
    expect(r?.gravar.map((l) => [l.external_id, l.status, l.amount])).toEqual([
      ["abc:p", "realizado", 40],
      ["abc:a", "previsto", 60],
    ]);
    expect(r?.remover).toEqual([]);
  });

  it("perdido ou renegociado vira cancelado", () => {
    const r = mapearParcela(
      {
        ...base,
        status_traduzido: "PERDIDO",
        total: 80,
        pago: 0,
        nao_pago: 80,
      },
      "receber",
      opcoes,
    );
    expect(r?.gravar[0]).toMatchObject({ status: "cancelado", amount: 80 });
    expect(r?.remover).toEqual(["abc:p"]);
  });

  it("usa pago e não pago em vez do texto do status", () => {
    const r = mapearParcela(
      { ...base, status_traduzido: "PAGO", total: 50, pago: 50, nao_pago: 0 },
      "pagar",
      opcoes,
    );
    expect(r?.gravar[0]).toMatchObject({ status: "realizado", amount: 50 });
  });

  it("não deixa nome, descrição livre nem documento passar", () => {
    const r = mapearParcela(
      {
        ...base,
        descricao: "Venda para Maria da Silva CPF 123.456.789-09",
        cliente: { id: "cli-1", nome: "Maria da Silva" },
        status_traduzido: "EM_ABERTO",
        total: 10,
        pago: 0,
        nao_pago: 10,
      },
      "receber",
      opcoes,
    );
    const texto = JSON.stringify(r);
    expect(texto).not.toContain("Maria");
    expect(texto).not.toContain("123.456");
    expect(texto).not.toContain("Venda para");
    expect(r?.gravar[0]?.counterparty_ref).toBe("ref-5");
  });

  it("sem categoria usa texto genérico", () => {
    const r = mapearParcela(
      {
        id: "x",
        data_vencimento: "2026-12-10",
        total: 5,
        pago: 0,
        nao_pago: 5,
      },
      "receber",
      opcoes,
    );
    expect(r?.gravar[0]?.description).toBe("Recebimento importado");
    expect(r?.gravar[0]?.competence_date).toBe("2026-12-10");
  });

  it("ignora item sem id ou com formato inválido", () => {
    expect(mapearParcela({ total: 1 }, "pagar", opcoes)).toBeNull();
    expect(mapearParcela("lixo", "pagar", opcoes)).toBeNull();
  });

  it("valor negativo vira zero e a parcela não gera lançamento", () => {
    const r = mapearParcela(
      { id: "y", total: -5, pago: -2, nao_pago: -1 },
      "pagar",
      opcoes,
    );
    expect(r?.gravar).toEqual([]);
    expect(r?.remover).toEqual(["y:p", "y:a"]);
  });

  it("valor que não é número descarta a parcela inteira", () => {
    expect(
      mapearParcela({ id: "z", total: Number.NaN }, "pagar", opcoes),
    ).toBeNull();
    expect(mapearParcela({ id: "z", total: "10" }, "pagar", opcoes)).toBeNull();
  });
});
