import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  registros: [] as unknown[],
  semHistorico: false,
}));

type Linha = Record<string, unknown>;
const TABELAS: Record<string, Linha[]> = {
  organizations: [
    { id: "a", slug: "alfa", name: "Alfa", plan: null, deleted_at: null },
    { id: "b", slug: "beta", name: "Beta", plan: null, deleted_at: null },
  ],
  boards: [
    { id: "qa", org_id: "a", module: "atividades" },
    { id: "qb", org_id: "b", module: "atividades" },
    { id: "qcrm", org_id: "a", module: "crm" },
  ],
  board_columns: [
    { id: "ca", board_id: "qa", label: "A fazer" },
    { id: "ok", board_id: "qa", label: "Concluído" },
    { id: "cb", board_id: "qb", label: "A fazer" },
    { id: "cc", board_id: "qcrm", label: "Lead" },
  ],
  board_cards: [
    { board_id: "qa", column_id: "ca", titulo: "da Alfa", prazo: "2000-01-01" },
    { board_id: "qa", column_id: "ok", titulo: "pronta", prazo: null },
    { board_id: "qb", column_id: "cb", titulo: "da Beta", prazo: null },
    { board_id: "qcrm", column_id: "cc", titulo: "lead", prazo: null },
  ],
};

/** Banco de mentira que respeita os filtros, para provar o recorte. */
function banco() {
  const lidas: string[] = [];
  return {
    lidas,
    from(tabela: string) {
      lidas.push(tabela);
      const filtros: ((l: Linha) => boolean)[] = [];
      const q = {
        select: () => q,
        order: () => q,
        gte: () => q,
        eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
        is: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
        in: (c: string, v: unknown[]) => (
          filtros.push((l) => v.includes(l[c])),
          q
        ),
        range: async () => ({
          data: (TABELAS[tabela] ?? []).filter((l) =>
            filtros.every((f) => f(l)),
          ),
          error: null,
        }),
      };
      return q;
    },
  };
}

const db = vi.hoisted(() => ({ atual: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: async () => db.atual,
}));
vi.mock("@/lib/mcp/acesso", () => ({
  registrarDoConector: async (...args: unknown[]) => {
    m.registros.push(args);
    return !m.semHistorico;
  },
  verificarToken: async (token: string) => {
    if (token !== "bom") {
      const { OAuthError, OAuthErrorCode } =
        await import("@modelcontextprotocol/server");
      throw new OAuthError(OAuthErrorCode.InvalidToken, "não");
    }
    return {
      token,
      clientId: "c1",
      scopes: [],
      expiresAt: 2_000_000_000,
      extra: { userId: "u1" },
    };
  },
}));

import { POST } from "@/app/api/mcp/route";
import { atividadesAbertas } from "@/lib/mcp/consultas";

function chamar(metodo: string, params: unknown, token = "bom") {
  return POST(
    new Request("https://pulso.test/api/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }),
    }),
  );
}

describe("servidor do Claude", () => {
  it("empresa pedida não traz dado de outra, nem CRM, nem concluída", async () => {
    const fake = banco();
    const lista = await atividadesAbertas(fake as never, "alfa");
    expect(lista.map((a) => a.titulo)).toEqual(["da Alfa"]);
    expect(lista[0]!.atrasada).toBe(true);
    expect(fake.lidas.join()).not.toMatch(/finance|contratos/);
  });

  it("sem token válido: 401 que aponta onde fazer login", async () => {
    const res = await chamar("tools/list", {}, "ruim");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(
      "/.well-known/oauth-protected-resource/api/mcp",
    );
  });

  it("oferece só as cinco leituras", async () => {
    const corpo = await (await chamar("tools/list", {})).text();
    for (const nome of [
      "listar_empresas",
      "listar_atividades",
      "listar_objetivos",
      "listar_reunioes",
      "indicadores",
    ]) {
      expect(corpo).toContain(nome);
    }
    expect(corpo.match(/"inputSchema"/g)).toHaveLength(5);
  });

  it("registra cada consulta e não lê se não conseguir registrar", async () => {
    db.atual = banco();
    const params = {
      name: "listar_atividades",
      arguments: { empresa: "alfa" },
    };
    const ok = await (await chamar("tools/call", params)).text();
    expect(ok).toContain("da Alfa");
    expect(ok).not.toContain("da Beta");
    expect(m.registros).toHaveLength(1);

    m.semHistorico = true;
    const fake = banco();
    db.atual = fake;
    const negado = await (await chamar("tools/call", params)).text();
    expect(negado).not.toContain("da Alfa");
    expect(fake.lidas).toEqual([]);
  });
});
