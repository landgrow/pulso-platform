import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  conferir,
  lerData,
  lerPlanilha,
  lerValor,
  type Celula,
} from "@/lib/financeiro-cliente/importar";

const HOJE = "2026-12-04";

describe("lerValor e lerData", () => {
  it("lê formatos brasileiros, americanos e negativos", () => {
    expect(lerValor("R$ 1.234,56")).toBe(1234.56);
    expect(lerValor("1,234.56")).toBe(1234.56);
    expect(lerValor("1234.56")).toBe(1234.56);
    expect(lerValor("1.234")).toBe(1234);
    expect(lerValor("-10,00")).toBe(-10);
    expect(lerValor("(10,00)")).toBe(-10);
    expect(lerValor("10,00 D")).toBe(-10);
    expect(lerValor("abc")).toBeNull();
  });

  it("recusa data que não existe", () => {
    expect(lerData("05/11/2026")).toBe("2026-11-05");
    expect(lerData("31/02/2026")).toBeNull();
    expect(lerData(12)).toBeNull();
  });
});

describe("lerPlanilha", () => {
  it("lê um Excel de verdade, com título antes do cabeçalho", () => {
    const aba = XLSX.utils.aoa_to_sheet(
      [
        ["Extrato da conta"],
        [],
        ["Data", "Histórico", "Valor (R$)"],
        [new Date(Date.UTC(2026, 10, 5)), "Aluguel", -3500],
        [new Date(Date.UTC(2026, 10, 6)), "Venda balcão", 120.5],
        [new Date(Date.UTC(2026, 10, 6)), "SALDO DO DIA", 900],
      ],
      { UTC: true },
    );
    const livro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(livro, aba, "Extrato");
    const arquivo = XLSX.write(livro, { type: "array", bookType: "xlsx" });
    const lido = XLSX.read(arquivo, { type: "array" });
    const matriz = XLSX.utils.sheet_to_json<Celula[]>(
      lido.Sheets[lido.SheetNames[0]!]!,
      { header: 1, raw: true, defval: null },
    );

    const r = lerPlanilha(matriz, HOJE);
    expect(r.erro).toBeNull();
    expect(r.itens.map((i) => [i.data, i.tipo, i.valor])).toEqual([
      ["2026-11-05", "saida", 3500],
      ["2026-11-06", "entrada", 120.5],
    ]);
    expect(r.ignoradas).toEqual([{ linha: 6, motivo: "linha de saldo" }]);
  });

  it("lê CSV com ponto e vírgula sem trocar dia por mês", () => {
    const csv = ["data;descrição;valor", "05/11/2026;Energia;-1.234,56"];
    const livro = XLSX.read(csv.join("\n"), { type: "string", raw: true });
    const matriz = XLSX.utils.sheet_to_json<Celula[]>(
      livro.Sheets[livro.SheetNames[0]!]!,
      { header: 1, raw: true, defval: null },
    );
    expect(lerPlanilha(matriz, HOJE).itens[0]).toMatchObject({
      data: "2026-11-05",
      descricao: "Energia",
      valor: 1234.56,
      tipo: "saida",
    });
  });

  it("pergunta o tipo quando não dá para saber", () => {
    const matriz = [
      ["vencimento", "descrição", "valor", "situação"],
      ["10/12/2026", "Fornecedor", "100,00", "em aberto"],
    ];
    expect(lerPlanilha(matriz, HOJE).precisaTipo).toBe(true);
    expect(lerPlanilha(matriz, HOJE, "saida").itens[0]).toMatchObject({
      tipo: "saida",
      status: "previsto",
    });
  });

  it("avisa quando falta coluna", () => {
    expect(lerPlanilha([["nome", "idade"]], HOJE).erro).toContain("cabeçalho");
  });
});

describe("conferir", () => {
  const linha = (data: string, valor: number, descricao: string) => ({
    linha: 1,
    data,
    tipo: "saida" as const,
    valor,
    descricao,
    status: "realizado" as const,
    centro: "",
  });

  it("marca repetido, parecido e novo, um para um", () => {
    const gravados = [linha("2026-11-05", 3500, "Aluguel")];
    const r = conferir(
      [
        linha("2026-11-07", 3500, "PIX imobiliária"),
        linha("2026-11-05", 3500, "ALUGUEL"),
        linha("2026-11-20", 80, "Café"),
        linha("2026-11-20", 80, "Café"),
      ],
      gravados,
    );
    // O igual leva o único par gravado; o de outro texto passa a ser novo.
    expect(r.map((i) => i.situacao)).toEqual([
      "novo",
      "repetido",
      "novo",
      "parecido",
    ]);
  });

  it("marca como parecido o mesmo gasto descrito de outro jeito", () => {
    const r = conferir(
      [linha("2026-11-07", 3500, "PIX imobiliária")],
      [linha("2026-11-05", 3500, "Aluguel")],
    );
    expect(r[0]!.situacao).toBe("parecido");
  });
});
