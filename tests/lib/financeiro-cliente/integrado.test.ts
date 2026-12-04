import { describe, expect, it, vi } from "vitest";

const admin = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/org-access", () => ({
  authorizeClientSlug: async () => ({
    ok: true,
    org: { id: "o1" },
    access: { user: { id: "u1" }, memberRole: "client_owner" },
  }),
}));
vi.mock("@/lib/acesso/recursos", () => ({
  podeVerFinanceiroDoCliente: () => true,
}));
vi.mock("@/lib/financeiro-cliente/acesso", () => ({
  verificadoEmDuasEtapas: async () => true,
}));
vi.mock("@/lib/integracoes/modulos", () => ({
  modosDaEmpresa: async () => ({ financeiro: "integrado" }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: async () => ({ from: admin }),
}));

import {
  confirmarImportacao,
  criarLancamentoDoCliente,
  previaImportacao,
} from "@/app/actions/financeiro-cliente";

const LANCAMENTO = {
  data: "2026-11-05",
  tipo: "saida",
  valor: 10,
  descricao: "Aluguel",
  status: "realizado",
};

describe("empresa integrada", () => {
  it("recusa arquivo e lançamento manual no servidor, sem gravar nada", async () => {
    const respostas = await Promise.all([
      previaImportacao("empresa", { linhas: [["data"]] }),
      confirmarImportacao("empresa", {
        itens: [{ ...LANCAMENTO, linha: 2, incluir: true, visto: "novo" }],
      }),
      criarLancamentoDoCliente("empresa", LANCAMENTO),
    ]);
    for (const r of respostas) {
      expect(r).toMatchObject({
        success: false,
        error: expect.stringContaining("sistema conectado"),
      });
    }
    expect(admin).not.toHaveBeenCalled();
  });
});
