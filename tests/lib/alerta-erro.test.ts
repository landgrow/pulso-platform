import { describe, expect, it, vi } from "vitest";

const enviar = vi.hoisted(() => vi.fn(async () => ({ ok: true, id: "1" })));
vi.mock("@/lib/notify/send-email", () => ({ sendTransactionalEmail: enviar }));

import { avisarErro } from "@/lib/alerta/erro";

const onde = { routePath: "/clientes/[slug]", routeType: "render" };

describe("aviso de erro", () => {
  it("calado sem destinatário; com ele, um por rota, sem dado do erro", async () => {
    await avisarErro(new Error("x"), "GET", onde);
    expect(enviar).not.toHaveBeenCalled();

    vi.stubEnv("ALERTA_ERRO_EMAIL", "suporte@exemplo.test");
    await avisarErro(new Error("cpf 000.000.000-00"), "GET", onde);
    await avisarErro(new Error("de novo"), "GET", onde);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(enviar.mock.calls)).not.toContain("cpf");
    vi.unstubAllEnvs();
  });
});
