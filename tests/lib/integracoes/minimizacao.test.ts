import { describe, expect, it } from "vitest";
import {
  descricaoDeLancamento,
  erroSeguro,
  limitarTexto,
  removerDadosPessoais,
  textoSeguro,
} from "@/lib/integracoes/minimizacao";

describe("removerDadosPessoais", () => {
  it.each([
    ["CPF com pontos", "Cliente 123.456.789-09 pagou"],
    ["CPF sem pontos", "Cliente 12345678909 pagou"],
    ["CNPJ com pontos", "Empresa 12.345.678/0001-90 pagou"],
    ["CNPJ sem pontos", "Empresa 12345678000190 pagou"],
    ["e-mail", "Contato maria.silva@exemplo.com.br pagou"],
    ["telefone com DDD", "Ligar (67) 99999-8888 hoje"],
    ["telefone sem pontuação", "Ligar 67999998888 hoje"],
    ["link", "Ver https://exemplo.com/boleto/abc123 hoje"],
  ])("remove %s", (_nome, texto) => {
    const saida = removerDadosPessoais(texto);
    expect(saida).toContain("[removido]");
    expect(saida).not.toMatch(/\d{5,}/);
    expect(saida).not.toContain("@");
    expect(saida).not.toContain("http");
  });

  it("mantém texto comum", () => {
    expect(removerDadosPessoais("Aluguel da sala 12 em março")).toBe(
      "Aluguel da sala 12 em março",
    );
  });
});

describe("limitarTexto e textoSeguro", () => {
  it("encurta e junta espaços", () => {
    expect(limitarTexto("a   b\n\nc", 10)).toBe("a b c");
    expect(limitarTexto("x".repeat(100), 10)).toHaveLength(10);
  });

  it("vazio vira vazio", () => {
    expect(textoSeguro(null)).toBe("");
    expect(textoSeguro(undefined)).toBe("");
  });

  it("limpa antes de limitar", () => {
    expect(textoSeguro("Pago por joao@x.com")).not.toContain("@");
  });
});

describe("descricaoDeLancamento", () => {
  it("usa a categoria quando existe", () => {
    expect(descricaoDeLancamento({ tipo: "saida", categoria: "Aluguel" })).toBe(
      "Aluguel",
    );
  });

  it("cai em texto genérico sem categoria", () => {
    expect(descricaoDeLancamento({ tipo: "entrada" })).toBe(
      "Recebimento importado",
    );
    expect(descricaoDeLancamento({ tipo: "saida", categoria: "" })).toBe(
      "Pagamento importado",
    );
  });

  it("não deixa dado pessoal passar pela categoria", () => {
    expect(
      descricaoDeLancamento({ tipo: "entrada", categoria: "12345678909" }),
    ).toBe("Recebimento importado");
  });
});

describe("erroSeguro", () => {
  it("tira token e e-mail da mensagem", () => {
    const msg = erroSeguro(
      new Error("401 Bearer abcdef1234567890XYZ para joao@x.com"),
    );
    expect(msg).not.toContain("abcdef1234567890XYZ");
    expect(msg).not.toContain("joao@x.com");
  });

  it("aceita valor que não é Error", () => {
    expect(erroSeguro("falhou")).toBe("falhou");
  });

  it("limita o tamanho", () => {
    expect(erroSeguro("x ".repeat(400)).length).toBeLessThanOrEqual(200);
  });
});
