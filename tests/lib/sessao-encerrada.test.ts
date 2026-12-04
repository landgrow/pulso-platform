import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const signOut = vi.fn(async () => ({ error: null }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "u1" } }, error: null }),
      signOut,
    },
  }),
}));
vi.mock("@/lib/auth/client-portal", () => ({
  ACTIVE_ORG_COOKIE: "org",
  resolveHomePath: async () => "/clientes/empresa",
}));

import { proxy } from "@/proxy";
import { cookiesDeSessao, sessaoEncerrada } from "@/lib/auth/sessao";

function pedir(caminho: string, cookie = ""): NextRequest {
  return new NextRequest(`https://pulso.test${caminho}`, {
    headers: cookie ? { cookie } : {},
  });
}

const ABERTA = "pulso_navegador=1; pulso_ativo=1";

describe("login não fica aberto sozinho", () => {
  beforeEach(() => signOut.mockClear());

  it("exige os dois cookies", () => {
    const tem = (nomes: string[]) => (nome: string) => nomes.includes(nome);
    expect(sessaoEncerrada(tem(["pulso_navegador", "pulso_ativo"]))).toBe(
      false,
    );
    // Navegador fechado (mesmo restaurando abas) ou parado além do prazo.
    expect(sessaoEncerrada(tem(["pulso_ativo"]))).toBe(true);
    expect(sessaoEncerrada(tem(["pulso_navegador"]))).toBe(true);
  });

  it("só o cookie de atividade tem prazo", () => {
    const [navegador, atividade] = cookiesDeSessao();
    expect(navegador!.options.maxAge).toBeUndefined();
    expect(atividade!.options.maxAge).toBe(30 * 60);
  });

  it("token válido sem os cookies vai para o login e encerra só este navegador", async () => {
    const res = await proxy(pedir("/clientes/empresa/financeiro"));
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(res.headers.get("location")).toContain("/login?expired=1");
  });

  it("abrir o link do login não entra sozinho", async () => {
    const res = await proxy(pedir("/login"));
    expect(signOut).toHaveBeenCalled();
    expect(res.headers.get("location")).toBeNull();
  });

  it("em uso, segue normalmente", async () => {
    const res = await proxy(pedir("/clientes/empresa/financeiro", ABERTA));
    expect(signOut).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBeNull();
  });

  it("não atrapalha a troca de senha vinda do email", async () => {
    await proxy(pedir("/reset-password"));
    expect(signOut).not.toHaveBeenCalled();
  });
});
