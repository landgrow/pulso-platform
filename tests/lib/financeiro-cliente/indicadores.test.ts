import { describe, expect, it } from "vitest";
import {
  calcularIndicadores,
  resumoFinanceiroParaIA,
  type LancamentoFin,
} from "@/lib/financeiro-cliente/indicadores";

const HOJE = "2026-12-10";

function lanc(p: Partial<LancamentoFin>): LancamentoFin {
  return {
    kind: "entrada",
    status: "previsto",
    amount: 100,
    competence_date: "2026-12-01",
    due_date: "2026-12-20",
    paid_at: null,
    description: "Vendas",
    counterparty_ref: "a",
    ...p,
  };
}

describe("indicadores do financeiro do cliente", () => {
  it("projeta caixa nas janelas de 30, 60 e 90 dias", () => {
    const ind = calcularIndicadores(
      [
        lanc({ amount: 100, due_date: "2026-12-20" }),
        lanc({ amount: 200, due_date: "2027-01-20" }),
        lanc({ amount: 300, due_date: "2027-02-20" }),
        lanc({ kind: "saida", amount: 50, due_date: "2026-12-15" }),
        lanc({ amount: 999, due_date: "2026-12-01" }),
      ],
      HOJE,
    );
    expect(ind.janelas.map((j) => j.aReceber)).toEqual([100, 300, 600]);
    expect(ind.janelas[0]?.aPagar).toBe(50);
    expect(ind.janelas[0]?.saldo).toBe(50);
  });

  it("mede inadimplência por faixa e peso do atraso", () => {
    const ind = calcularIndicadores(
      [
        lanc({ amount: 100, due_date: "2026-12-05" }),
        lanc({ amount: 200, due_date: "2026-10-20" }),
        lanc({ amount: 400, due_date: "2026-07-01" }),
        lanc({ amount: 300, due_date: "2026-12-30" }),
        lanc({ kind: "saida", amount: 70, due_date: "2026-12-01" }),
      ],
      HOJE,
    );
    expect(ind.inadimplencia.vencidoReceber).toBe(700);
    expect(ind.inadimplencia.faixas).toEqual({
      ate30: 100,
      ate60: 200,
      ate90: 0,
      acima90: 400,
    });
    expect(ind.inadimplencia.pesoDoAtrasoPct).toBe(70);
    expect(ind.inadimplencia.aPagarVencido).toBe(70);
  });

  it("ignora lançamento cancelado em tudo", () => {
    const ind = calcularIndicadores(
      [lanc({ status: "cancelado", amount: 5000, due_date: "2026-12-12" })],
      HOJE,
    );
    expect(ind.janelas[0]?.aReceber).toBe(0);
    expect(ind.categorias.entrada).toEqual([]);
  });

  it("compara realizado com total por mês de competência", () => {
    const ind = calcularIndicadores(
      [
        lanc({ status: "realizado", amount: 300, paid_at: "2026-12-05" }),
        lanc({ amount: 100 }),
        lanc({
          kind: "saida",
          status: "realizado",
          amount: 80,
          paid_at: "2026-12-02",
        }),
      ],
      HOJE,
    );
    const dez = ind.realizadoVsPrevisto.at(-1);
    expect(dez?.mes).toBe("2026-12");
    expect(dez?.entradaTotal).toBe(400);
    expect(dez?.entradaRealizada).toBe(300);
    expect(dez?.saidaRealizada).toBe(80);
    expect(ind.realizadoVsPrevisto).toHaveLength(6);
  });

  it("agrupa categorias no topo 5 e Outras, e acha o maior pagador", () => {
    const itens = ["A", "B", "C", "D", "E", "F", "G"].map((nome, i) =>
      lanc({ description: nome, amount: 100 - i, counterparty_ref: nome }),
    );
    const ind = calcularIndicadores(itens, HOJE);
    expect(ind.categorias.entrada).toHaveLength(6);
    expect(ind.categorias.entrada.at(-1)?.nome).toBe("Outras");
    const soma = ind.categorias.entrada.reduce((n, f) => n + f.pct, 0);
    expect(Math.round(soma)).toBe(100);
    expect(ind.concentracao.maiorPagadorPct).toBeGreaterThan(14);
    expect(ind.concentracao.maiorFornecedorPct).toBeNull();
  });

  it("calcula prazo médio de recebimento e parcela média", () => {
    const ind = calcularIndicadores(
      [
        lanc({
          status: "realizado",
          amount: 100,
          competence_date: "2026-11-01",
          paid_at: "2026-11-11",
        }),
        lanc({
          status: "realizado",
          amount: 300,
          competence_date: "2026-11-01",
          paid_at: "2026-11-21",
        }),
      ],
      HOJE,
    );
    expect(ind.prazos.prazoMedioRecebimentoDias).toBe(15);
    expect(ind.prazos.parcelaMediaReceber).toBe(200);
    expect(ind.prazos.prazoMedioPagamentoDias).toBeNull();
  });

  it("resumo para a IA tem só agregados, sem códigos de pessoas", () => {
    const texto = resumoFinanceiroParaIA(
      calcularIndicadores(
        [lanc({ counterparty_ref: "abc123secret", amount: 1000 })],
        HOJE,
      ),
    );
    expect(texto).toContain("Próximos 30 dias");
    expect(texto).not.toContain("abc123secret");
  });
});
