import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "crypto";
import {
  chaveDeIntegracaoConfigurada,
  criptografarSegredo,
  descriptografarSegredo,
  referenciaPseudonima,
} from "@/lib/integracoes/seguranca";

const original = process.env.INTEGRATIONS_ENC_KEY;

beforeEach(() => {
  process.env.INTEGRATIONS_ENC_KEY = randomBytes(32).toString("base64");
});
afterEach(() => {
  if (original === undefined) delete process.env.INTEGRATIONS_ENC_KEY;
  else process.env.INTEGRATIONS_ENC_KEY = original;
});

describe("criptografia dos segredos", () => {
  it("ida e volta devolve o mesmo segredo", () => {
    const enc = criptografarSegredo(
      { access_token: "abc", refresh: "xyz" },
      "c1",
    );
    expect(descriptografarSegredo(enc, "c1")).toEqual({
      access_token: "abc",
      refresh: "xyz",
    });
  });

  it("o texto guardado não contém o segredo", () => {
    const enc = criptografarSegredo(
      { access_token: "SEGREDO-MUITO-LONGO" },
      "c1",
    );
    expect(enc).not.toContain("SEGREDO-MUITO-LONGO");
    expect(enc.startsWith("v1.")).toBe(true);
  });

  it("não abre quando o texto é copiado para outra conexão", () => {
    const enc = criptografarSegredo({ a: 1 }, "conexao-1");
    expect(() => descriptografarSegredo(enc, "conexao-2")).toThrow();
  });

  it("detecta adulteração", () => {
    const enc = criptografarSegredo({ a: 1 }, "c1");
    const partes = enc.split(".");
    partes[3] = Buffer.from("adulterado").toString("base64url");
    expect(() => descriptografarSegredo(partes.join("."), "c1")).toThrow();
  });

  it("dois envios do mesmo segredo geram textos diferentes", () => {
    const a = criptografarSegredo({ a: 1 }, "c1");
    const b = criptografarSegredo({ a: 1 }, "c1");
    expect(a).not.toEqual(b);
  });

  it("recusa chave ausente ou do tamanho errado", () => {
    process.env.INTEGRATIONS_ENC_KEY = "curta";
    expect(chaveDeIntegracaoConfigurada()).toBe(false);
    expect(() => criptografarSegredo({ a: 1 }, "c1")).toThrow(
      /INTEGRATIONS_ENC_KEY/,
    );
    delete process.env.INTEGRATIONS_ENC_KEY;
    expect(chaveDeIntegracaoConfigurada()).toBe(false);
  });
});

describe("referência pseudonimizada", () => {
  it("é estável na mesma empresa, ignorando caixa e pontuação", () => {
    const a = referenciaPseudonima("org-1", "12.345.678/0001-90");
    const b = referenciaPseudonima("org-1", "12345678000190");
    expect(a).toBe(b);
    expect(a).toHaveLength(20);
  });

  it("muda de uma empresa para outra", () => {
    expect(referenciaPseudonima("org-1", "Maria Silva")).not.toBe(
      referenciaPseudonima("org-2", "Maria Silva"),
    );
  });

  it("não contém o valor original", () => {
    expect(referenciaPseudonima("org-1", "maria")).not.toContain("maria");
  });

  it("devolve null para valor vazio", () => {
    expect(referenciaPseudonima("org-1", "  --  ")).toBeNull();
  });
});
