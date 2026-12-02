import { describe, expect, it } from "vitest";
import {
  aprovar,
  avaliarCondicao,
  estadoInicial,
  executarFluxo,
  interpolar,
  lerFluxo,
  temCiclo,
  validarFluxo,
  type Executores,
  type Fluxo,
} from "@/lib/fluxos/engine";

const fluxoBase = (): Fluxo => ({
  nos: [
    {
      id: "a",
      passo: { tipo: "acionador", gatilho: { tipo: "card_criado" } },
      proximos: ["ia"],
    },
    {
      id: "ia",
      passo: { tipo: "agente", instrucoes: "Resuma {{tarefa.titulo}}" },
      proximos: ["acao"],
    },
    {
      id: "acao",
      passo: { tipo: "acao", acao: { tipo: "comentar", texto: "{{agente}}" } },
      proximos: [],
    },
  ],
});

function executores(
  over: Partial<Executores> = {},
): Executores & { chamadas: string[] } {
  const chamadas: string[] = [];
  return {
    chamadas,
    agente: async (instrucoes) => {
      chamadas.push(`agente:${instrucoes}`);
      return "resumo pronto";
    },
    acao: async (acao) => {
      chamadas.push(`acao:${acao.tipo}`);
    },
    pedirAprovacao: async (passo) => {
      chamadas.push(`aprovacao:${passo.userId}`);
    },
    valorDoCampo: async () => "alta",
    agora: () => "2026-12-02T10:00:00Z",
    ...over,
  };
}

describe("fluxos de trabalho: validação", () => {
  it("fluxo completo não tem problema", () => {
    expect(validarFluxo(fluxoBase())).toEqual([]);
  });

  it("aponta etapa sem configurar", () => {
    const fluxo = fluxoBase();
    fluxo.nos[1] = {
      id: "ia",
      passo: { tipo: "agente", instrucoes: " " },
      proximos: ["acao"],
    };
    fluxo.nos.push({
      id: "ap",
      passo: { tipo: "aprovacao", userId: "", mensagem: "ok?" },
      proximos: [],
    });
    const msgs = validarFluxo(fluxo).map((p) => p.mensagem);
    expect(msgs).toContain("Adicione as instruções da IA");
    expect(msgs).toContain("Escolha quem aprova");
  });

  it("exige exatamente um acionador e recusa ligação quebrada", () => {
    expect(validarFluxo({ nos: [] }).map((p) => p.mensagem)).toContain(
      "O fluxo precisa de exatamente um acionador",
    );
    const fluxo = fluxoBase();
    fluxo.nos[0]!.proximos = ["nao-existe"];
    expect(validarFluxo(fluxo).map((p) => p.mensagem)).toContain(
      "Ligação para etapa que não existe",
    );
  });

  it("detecta ciclo", () => {
    const fluxo = fluxoBase();
    fluxo.nos[2]!.proximos = ["ia"];
    expect(temCiclo(fluxo)).toBe(true);
    expect(validarFluxo(fluxo).map((p) => p.mensagem)).toContain(
      "O fluxo volta para uma etapa anterior (ciclo)",
    );
  });
});

describe("fluxos de trabalho: variáveis e condição", () => {
  it("troca {{chave}} e esvazia a desconhecida", () => {
    expect(interpolar("Oi {{nome}}, {{x}}!", { nome: "Ana" })).toBe(
      "Oi Ana, !",
    );
  });

  it("avalia igual, diferente e contém", () => {
    const base = {
      tipo: "condicao",
      campo: "prioridade",
      valor: "Alta",
    } as const;
    expect(avaliarCondicao({ ...base, operador: "igual" }, "alta", {})).toBe(
      true,
    );
    expect(
      avaliarCondicao({ ...base, operador: "diferente" }, "alta", {}),
    ).toBe(false);
    expect(
      avaliarCondicao(
        {
          tipo: "condicao",
          campo: "titulo",
          operador: "contem",
          valor: "contrato",
        },
        "Enviar Contrato final",
        {},
      ),
    ).toBe(true);
    expect(
      avaliarCondicao(
        { tipo: "condicao", campo: "titulo", operador: "contem", valor: "" },
        "x",
        {},
      ),
    ).toBe(false);
  });
});

describe("fluxos de trabalho: execução", () => {
  it("roda as etapas em ordem e passa a saída da IA adiante", async () => {
    const ex = executores();
    const fluxo = fluxoBase();
    const fim = await executarFluxo(
      fluxo,
      estadoInicial(fluxo, { "tarefa.titulo": "Proposta" }),
      ex,
    );
    expect(fim.status).toBe("concluida");
    expect(ex.chamadas).toEqual(["agente:Resuma Proposta", "acao:comentar"]);
    expect(fim.variaveis.agente).toBe("resumo pronto");
    expect(fim.log.map((l) => l.resultado)).toEqual(["ok", "ok"]);
  });

  it("condição escolhe o caminho sim ou não", async () => {
    const fluxo: Fluxo = {
      nos: [
        {
          id: "a",
          passo: { tipo: "acionador", gatilho: { tipo: "card_criado" } },
          proximos: ["c"],
        },
        {
          id: "c",
          passo: {
            tipo: "condicao",
            campo: "prioridade",
            operador: "igual",
            valor: "alta",
          },
          proximos: [],
          sim: ["urgente"],
          nao: ["normal"],
        },
        {
          id: "urgente",
          passo: { tipo: "acao", acao: { tipo: "notificar", userId: "u1" } },
          proximos: [],
        },
        {
          id: "normal",
          passo: { tipo: "acao", acao: { tipo: "comentar", texto: "ok" } },
          proximos: [],
        },
      ],
    };
    const sim = executores({ valorDoCampo: async () => "alta" });
    await executarFluxo(fluxo, estadoInicial(fluxo, {}), sim);
    expect(sim.chamadas).toEqual(["acao:notificar"]);
    const nao = executores({ valorDoCampo: async () => "baixa" });
    await executarFluxo(fluxo, estadoInicial(fluxo, {}), nao);
    expect(nao.chamadas).toEqual(["acao:comentar"]);
  });

  it("caminhos paralelos rodam todos e a mesclagem roda uma vez só", async () => {
    const fluxo: Fluxo = {
      nos: [
        {
          id: "a",
          passo: { tipo: "acionador", gatilho: { tipo: "card_criado" } },
          proximos: ["x", "y"],
        },
        {
          id: "x",
          passo: { tipo: "acao", acao: { tipo: "comentar", texto: "x" } },
          proximos: ["m"],
        },
        {
          id: "y",
          passo: { tipo: "acao", acao: { tipo: "comentar", texto: "y" } },
          proximos: ["m"],
        },
        { id: "m", passo: { tipo: "mesclagem" }, proximos: ["fim"] },
        {
          id: "fim",
          passo: { tipo: "acao", acao: { tipo: "notificar", userId: "u" } },
          proximos: [],
        },
      ],
    };
    const ex = executores();
    const fim = await executarFluxo(fluxo, estadoInicial(fluxo, {}), ex);
    expect(ex.chamadas).toEqual([
      "acao:comentar",
      "acao:comentar",
      "acao:notificar",
    ]);
    expect(fim.log.filter((l) => l.noId === "m")).toHaveLength(1);
  });

  it("aprovação pausa o fluxo e, aprovada, segue; reprovada, encerra", async () => {
    const fluxo: Fluxo = {
      nos: [
        {
          id: "a",
          passo: {
            tipo: "acionador",
            gatilho: { tipo: "manual", perguntas: [] },
          },
          proximos: ["ap"],
        },
        {
          id: "ap",
          passo: {
            tipo: "aprovacao",
            userId: "u1",
            mensagem: "Pode publicar?",
          },
          proximos: ["depois"],
        },
        {
          id: "depois",
          passo: {
            tipo: "acao",
            acao: { tipo: "comentar", texto: "publicado" },
          },
          proximos: [],
        },
      ],
    };
    const ex = executores();
    const pausado = await executarFluxo(fluxo, estadoInicial(fluxo, {}), ex);
    expect(pausado.status).toBe("aguardando_aprovacao");
    expect(pausado.aguardandoNo).toBe("ap");
    expect(ex.chamadas).toEqual(["aprovacao:u1"]);

    const seguiu = await executarFluxo(fluxo, aprovar(pausado, "ap", true), ex);
    expect(seguiu.status).toBe("concluida");
    expect(ex.chamadas).toEqual(["aprovacao:u1", "acao:comentar"]);

    const parou = aprovar(pausado, "ap", false);
    expect(parou.fila).toEqual([]);
    expect(parou.log.find((l) => l.noId === "ap")?.detalhe).toBe("reprovado");
  });

  it("erro numa etapa para o fluxo e guarda o motivo", async () => {
    const fluxo = fluxoBase();
    const ex = executores({
      agente: async () => {
        throw new Error("Sem chave do modelo");
      },
    });
    const fim = await executarFluxo(fluxo, estadoInicial(fluxo, {}), ex);
    expect(fim.status).toBe("erro");
    expect(fim.erro).toBe("Sem chave do modelo");
    expect(fim.log.at(-1)?.resultado).toBe("erro");
  });

  it("lê o fluxo do banco descartando lixo", () => {
    expect(lerFluxo(null)).toEqual({ nos: [] });
    const lido = lerFluxo({
      nos: [
        { id: "a", passo: { tipo: "mesclagem" }, proximos: ["b", 3] },
        { x: 1 },
      ],
    });
    expect(lido.nos).toEqual([
      { id: "a", passo: { tipo: "mesclagem" }, proximos: ["b"] },
    ]);
  });
});
