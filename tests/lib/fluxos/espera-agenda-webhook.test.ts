import { describe, expect, it } from "vitest";
import { agendamentoVence, variaveisDoWebhook } from "@/lib/fluxos/agenda";
import {
  estadoInicial,
  executarFluxo,
  retomarAposEspera,
  validarFluxo,
  type Executores,
  type Fluxo,
} from "@/lib/fluxos/engine";

const exec = (chamadas: string[]): Executores => ({
  agente: async () => "x",
  acao: async (a) => {
    chamadas.push(a.tipo);
  },
  pedirAprovacao: async () => {},
  valorDoCampo: async () => "",
  agora: () => "2026-12-02T10:00:00.000Z",
});

const comEspera = (quantidade: number, unidade: "horas" | "dias"): Fluxo => ({
  nos: [
    {
      id: "a",
      passo: { tipo: "acionador", gatilho: { tipo: "webhook" } },
      proximos: ["esp"],
    },
    {
      id: "esp",
      passo: { tipo: "aguardar", quantidade, unidade },
      proximos: ["fim"],
    },
    {
      id: "fim",
      passo: { tipo: "acao", acao: { tipo: "comentar", texto: "depois" } },
      proximos: [],
    },
  ],
});

describe("etapa Aguardar", () => {
  it("para o fluxo, guarda quando volta e segue depois", async () => {
    const chamadas: string[] = [];
    const f = comEspera(2, "dias");
    const pausado = await executarFluxo(
      f,
      estadoInicial(f, {}),
      exec(chamadas),
    );
    expect(pausado.status).toBe("aguardando_tempo");
    expect(pausado.retomarEm).toBe("2026-12-04T10:00:00.000Z");
    expect(chamadas).toEqual([]);

    const seguiu = await executarFluxo(
      f,
      retomarAposEspera(pausado),
      exec(chamadas),
    );
    expect(seguiu.status).toBe("concluida");
    expect(chamadas).toEqual(["comentar"]);
    expect(seguiu.log.find((l) => l.noId === "esp")?.detalhe).toBe(
      "tempo cumprido",
    );
  });

  it("horas valem em horas", async () => {
    const f = comEspera(3, "horas");
    const pausado = await executarFluxo(f, estadoInicial(f, {}), exec([]));
    expect(pausado.retomarEm).toBe("2026-12-02T13:00:00.000Z");
  });

  it("exige tempo entre 1 e 365", () => {
    expect(validarFluxo(comEspera(1, "dias"))).toEqual([]);
    expect(validarFluxo(comEspera(0, "dias")).map((p) => p.mensagem)).toContain(
      "Informe quanto tempo esperar",
    );
    expect(
      validarFluxo(comEspera(366, "dias")).map((p) => p.mensagem),
    ).toContain("Informe quanto tempo esperar");
  });
});

describe("agendamento", () => {
  const diaria = {
    tipo: "agendado",
    frequencia: "diaria",
    diaSemana: 1,
  } as const;
  const semanal = {
    tipo: "agendado",
    frequencia: "semanal",
    diaSemana: 3,
  } as const; // quarta

  it("diário roda no máximo uma vez por dia de Brasília", () => {
    const agora = new Date("2026-12-02T11:00:00Z"); // 8h em Brasília
    expect(agendamentoVence(diaria, agora, null)).toBe(true);
    expect(
      agendamentoVence(diaria, agora, new Date("2026-12-02T11:00:30Z")),
    ).toBe(false);
    expect(
      agendamentoVence(diaria, agora, new Date("2026-12-01T11:00:00Z")),
    ).toBe(true);
  });

  it("semanal só vence no dia da semana escolhido", () => {
    expect(
      agendamentoVence(semanal, new Date("2026-12-02T11:00:00Z"), null),
    ).toBe(true); // quarta
    expect(
      agendamentoVence(semanal, new Date("2026-12-03T11:00:00Z"), null),
    ).toBe(false); // quinta
  });

  it("usa o dia de Brasília, não o UTC (2h UTC ainda é o dia anterior aqui)", () => {
    const agora = new Date("2026-12-03T02:00:00Z"); // 23h de quarta em Brasília
    expect(agendamentoVence(semanal, agora, null)).toBe(true);
  });

  it("outro acionador nunca vence pelo relógio", () => {
    expect(agendamentoVence({ tipo: "webhook" }, new Date(), null)).toBe(false);
  });
});

describe("webhook", () => {
  it("entrega só texto simples, com chaves seguras e limites", () => {
    const v = variaveisDoWebhook({
      cliente: "Vale Serviços",
      valor: 1500,
      urgente: true,
      "chave inválida": "x",
      cardId: "ignorado",
      objeto: { a: 1 },
      lista: [1],
    });
    expect(v).toEqual({
      "entrada.cliente": "Vale Serviços",
      "entrada.valor": "1500",
      "entrada.urgente": "true",
    });
    expect(variaveisDoWebhook("texto")).toEqual({});
    expect(variaveisDoWebhook([1, 2])).toEqual({});
  });

  it("corta valor grande e limita a quantidade de campos", () => {
    const grande = variaveisDoWebhook({ a: "x".repeat(5000) });
    expect(grande["entrada.a"]).toHaveLength(2000);
    const muitos = Object.fromEntries(
      Array.from({ length: 50 }, (_, i) => [`k${i}`, "v"]),
    );
    expect(Object.keys(variaveisDoWebhook(muitos))).toHaveLength(30);
  });
});
