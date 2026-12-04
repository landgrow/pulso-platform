import { describe, expect, it } from "vitest";
import { MODO_PADRAO } from "@/lib/integracoes/catalogo";

describe("padrão dos módulos", () => {
  it("não libera o financeiro para empresa sem escolha gravada", () => {
    expect(MODO_PADRAO.financeiro).toBe("desligado");
  });
});
