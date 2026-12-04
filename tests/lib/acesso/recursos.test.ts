import { describe, expect, it } from "vitest";
import {
  podeVerFinanceiroDoCliente,
  RECURSOS_PADRAO_EQUIPE,
  filtrarMenuPorRecursos,
  limparRecursos,
  podeVerRecurso,
  recursoDoLink,
} from "@/lib/acesso/recursos";
import { clientNav } from "@/lib/nav/destinations";

describe("recursos do portal", () => {
  it("limparRecursos tira ids inválidos e repetidos", () => {
    expect(limparRecursos(["bin", "bin", "xyz", 3, "crm"])).toEqual([
      "bin",
      "crm",
    ]);
    expect(limparRecursos("bin")).toEqual([]);
  });

  it("equipe nova começa sem financeiro nem CRM", () => {
    expect(RECURSOS_PADRAO_EQUIPE).not.toContain("financeiro");
    expect(RECURSOS_PADRAO_EQUIPE).not.toContain("crm");
    expect(RECURSOS_PADRAO_EQUIPE).toContain("atividades");
  });

  it("null significa sem restrição; lista vazia bloqueia tudo", () => {
    expect(podeVerRecurso(null, "financeiro")).toBe(true);
    expect(podeVerRecurso([], "bin")).toBe(false);
    expect(podeVerRecurso(["bin"], "bin")).toBe(true);
  });

  it("liga cada link do menu ao recurso; Painel e Ajustes ficam livres", () => {
    expect(recursoDoLink("acme", "/clientes/acme/central-ia")).toBe(
      "central_ia",
    );
    expect(recursoDoLink("acme", "/clientes/acme/projeto")).toBe("projeto");
    expect(recursoDoLink("acme", "/clientes/acme")).toBeNull();
    expect(recursoDoLink("acme", "/configuracoes")).toBeNull();
  });

  it("filtra o menu pelo que foi liberado", () => {
    const menu = clientNav("acme");
    const limitado = filtrarMenuPorRecursos(menu, "acme", ["atividades"]);
    const rotulos = limitado.map((i) => i.label);
    expect(rotulos).toContain("Painel");
    expect(rotulos).toContain("Atividades");
    expect(rotulos).toContain("Ajustes");
    expect(rotulos).not.toContain("BIN");
    expect(rotulos).not.toContain("Métricas");
    expect(filtrarMenuPorRecursos(menu, "acme", null)).toHaveLength(
      menu.length,
    );
  });
});

describe("podeVerFinanceiroDoCliente", () => {
  const dono = {
    platformRole: null,
    memberRole: "client_owner",
    recursos: null,
  };

  it("libera a própria empresa", () => {
    expect(podeVerFinanceiroDoCliente(dono)).toBe(true);
  });

  it("barra a equipe Land Grow, mesmo sendo membro da empresa", () => {
    for (const platformRole of ["platform_admin", "consultant"]) {
      expect(podeVerFinanceiroDoCliente({ ...dono, platformRole })).toBe(false);
    }
  });

  it("barra quem não é membro ou não tem o recurso", () => {
    expect(podeVerFinanceiroDoCliente({ ...dono, memberRole: null })).toBe(
      false,
    );
    expect(
      podeVerFinanceiroDoCliente({
        ...dono,
        memberRole: "client_member",
        recursos: [],
      }),
    ).toBe(false);
  });
});
