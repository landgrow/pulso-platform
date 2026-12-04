import { describe, expect, it } from "vitest";
import { mascarar } from "@/lib/financeiro-cliente/mascarar";
import { gerarCsv } from "@/lib/financeiro-cliente/exportar";
import { resumirPorMes } from "@/lib/financeiro-cliente/resumo-mes";
import { lerPlanilha } from "@/lib/financeiro-cliente/importar";

describe("mascarar", () => {
  it.each([
    ["Pix joao.silva@email.com.br", "Pix [e-mail]"],
    ["TED 123.456.789-09 ref", "TED [CPF] ref"],
    ["NF 12.345.678/0001-90", "NF [CNPJ]"],
    ["Pix 12345678909", "Pix ••••"],
    ["Contato (67) 99999-1234", "Contato [telefone]"],
    ["Ag 1234 Conta: 56789-0", "Ag •••• Conta: ••••"],
    ["chave 3f2b8c1a-9d4e-4f6a-b2c1-8e7d6a5f4c3b", "chave [chave Pix]"],
  ])("esconde %s", (entrada, saida) => {
    expect(mascarar(entrada)).toBe(saida);
    expect(mascarar(mascarar(entrada))).toBe(saida);
  });

  it("não mexe em texto comum", () => {
    const texto = "Matéria-prima NF 4521 parcela 2/3 de 05/11/2026";
    expect(mascarar(texto)).toBe(texto);
  });
});

describe("lerPlanilha com centro de custo", () => {
  it("lê o centro e já devolve a descrição mascarada", () => {
    const r = lerPlanilha(
      [
        ["Data", "Valor", "Descrição", "Centro de Custo"],
        ["05/11/2026", -100, "Pagto 123.456.789-09", "Produção"],
      ],
      "2026-12-04",
    );
    expect(r.itens[0]).toMatchObject({
      descricao: "Pagto [CPF]",
      centro: "Produção",
      tipo: "saida",
    });
  });
});

describe("resumirPorMes", () => {
  it("soma por mês e centro, só o realizado, sem erro de centavos", () => {
    const base = { status: "realizado", data: "2026-11-05" };
    const [mes] = resumirPorMes([
      { ...base, tipo: "saida", valor: 0.1, centro: "Produção" },
      { ...base, tipo: "saida", valor: 0.2, centro: "produção" },
      { ...base, tipo: "entrada", valor: 10, centro: null },
      { ...base, tipo: "saida", valor: 99, centro: null, status: "previsto" },
    ]);
    expect(mes).toEqual({
      mes: "2026-11",
      entrou: 10,
      saiu: 0.3,
      centros: [
        { nome: "Produção", entrou: 0, saiu: 0.3 },
        { nome: "Sem centro de custo", entrou: 10, saiu: 0 },
      ],
    });
  });
});

describe("gerarCsv", () => {
  it("não deixa a descrição virar fórmula", () => {
    const csv = gerarCsv([
      {
        data: "2026-11-05",
        tipo: "saida",
        status: "realizado",
        valor: 1234.5,
        descricao: '=HYPERLINK("x")',
        centro: "A;B",
      },
    ]);
    expect(csv).toContain(
      '05/11/2026;saida;realizado;1234,50;"\'=HYPERLINK(""x"")";"A;B"',
    );
  });
});
