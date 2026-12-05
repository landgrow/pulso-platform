import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  email: "dona@exemplo.test" as string,
  loginErro: null as { message: string } | null,
  claims: {} as Record<string, unknown>,
  papel: "platform_admin" as string,
  trava: { data: false, error: null } as { data: unknown; error: unknown },
  decisao: null as { action: string; created_at: string } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({
        data: { user: m.loginErro ? null : { id: "u1", email: m.email } },
        error: m.loginErro,
      }),
      getClaims: async () => ({ data: { claims: m.claims } }),
    },
    rpc: async () => m.trava,
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: async () => ({
    from: (tabela: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        in: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({
          data: tabela === "platform_roles" ? { role: m.papel } : m.decisao,
          error: null,
        }),
      };
      return q;
    },
  }),
}));

import { verificarToken } from "@/lib/mcp/acesso";
import {
  autorizacaoVale,
  emailLiberado,
  enderecoDoClaude,
} from "@/lib/mcp/regras";

const agora = () => new Date().toISOString();

describe("quem usa a conexão do Claude", () => {
  beforeEach(() => {
    vi.stubEnv("MCP_EMAILS_LIBERADOS", "dona@exemplo.test");
    m.email = "dona@exemplo.test";
    m.loginErro = null;
    m.claims = { sub: "u1", client_id: "c1", exp: 2_000_000_000 };
    m.papel = "platform_admin";
    m.trava = { data: false, error: null };
    m.decisao = { action: "autorizou", created_at: agora() };
  });

  it("aceita quando tudo confere", async () => {
    await expect(verificarToken("t")).resolves.toMatchObject({
      clientId: "c1",
      extra: { userId: "u1" },
    });
  });

  it.each([
    ["login encerrado", () => (m.loginErro = { message: "x" })],
    ["token comum, sem conector", () => (m.claims = { sub: "u1", exp: 1 })],
    ["e-mail fora da lista", () => (m.email = "outro@exemplo.test")],
    ["lista vazia", () => vi.stubEnv("MCP_EMAILS_LIBERADOS", "")],
    ["não é administradora", () => (m.papel = "consultant")],
    [
      "banco sem a trava",
      () => (m.trava = { data: null, error: { message: "não existe" } }),
    ],
    ["trava liberando", () => (m.trava = { data: true, error: null })],
    ["nunca autorizou na tela", () => (m.decisao = null)],
    [
      "desconectado",
      () => (m.decisao = { action: "desconectou", created_at: agora() }),
    ],
  ])("recusa: %s", async (_nome, estragar) => {
    estragar();
    await expect(verificarToken("t")).rejects.toThrow();
  });

  it("a autorização vence em 7 dias", () => {
    const dia = 24 * 60 * 60 * 1000;
    const ha = (dias: number) => ({
      action: "autorizou",
      created_at: new Date(Date.now() - dias * dia).toISOString(),
    });
    expect(autorizacaoVale(ha(6))).toBe(true);
    expect(autorizacaoVale(ha(8))).toBe(false);
  });

  it("só volta para o Claude e lista vazia não libera", () => {
    expect(enderecoDoClaude("https://claude.ai/api/mcp/auth_callback")).toBe(
      true,
    );
    expect(enderecoDoClaude("https://claude.ai.exemplo.test/cb")).toBe(false);
    expect(enderecoDoClaude("http://claude.ai/cb")).toBe(false);
    expect(emailLiberado("a@b.test", "")).toBe(false);
  });
});
