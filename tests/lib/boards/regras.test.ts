import { describe, expect, it } from "vitest";
import {
  descreverRegra,
  lerAcao,
  lerAcoes,
  lerGatilho,
  lerPrioridadeDoModelo,
  regrasQueDisparam,
  type Regra,
} from "@/lib/boards/regras";

const regra = (over: Partial<Regra> & Pick<Regra, "gatilho">): Regra => ({
  id: "r1",
  nome: "x",
  ativo: true,
  acoes: [{ tipo: "priorizar_com_ia" }],
  ...over,
});

describe("automações do quadro", () => {
  it("dispara só a regra cujo gatilho casa com o evento", () => {
    const regras = [
      regra({ id: "a", gatilho: { tipo: "card_criado" } }),
      regra({ id: "b", gatilho: { tipo: "card_movido", colunaId: "col1" } }),
      regra({ id: "c", gatilho: { tipo: "card_movido", colunaId: "col2" } }),
    ];
    expect(
      regrasQueDisparam(regras, { tipo: "card_criado" }).map((r) => r.id),
    ).toEqual(["a"]);
    expect(
      regrasQueDisparam(regras, { tipo: "card_movido", colunaId: "col2" }).map(
        (r) => r.id,
      ),
    ).toEqual(["c"]);
  });

  it("regra desligada não dispara", () => {
    expect(
      regrasQueDisparam(
        [regra({ ativo: false, gatilho: { tipo: "card_criado" } })],
        {
          tipo: "card_criado",
        },
      ),
    ).toEqual([]);
  });

  it("prioridade alterada pode filtrar o valor novo", () => {
    const so = regra({
      gatilho: { tipo: "prioridade_alterada", para: "alta" },
    });
    const qualquer = regra({
      id: "q",
      gatilho: { tipo: "prioridade_alterada" },
    });
    const evento = {
      tipo: "prioridade_alterada",
      prioridade: "baixa",
    } as const;
    expect(regrasQueDisparam([so, qualquer], evento).map((r) => r.id)).toEqual([
      "q",
    ]);
    expect(
      regrasQueDisparam([so], {
        tipo: "prioridade_alterada",
        prioridade: "alta",
      }),
    ).toHaveLength(1);
  });

  it("lê gatilho e ação e descarta formato inválido", () => {
    expect(lerGatilho({ tipo: "card_movido", colunaId: "c" })).toEqual({
      tipo: "card_movido",
      colunaId: "c",
    });
    expect(lerGatilho({ tipo: "card_movido" })).toBeNull();
    expect(lerGatilho({ tipo: "xyz" })).toBeNull();
    expect(
      lerGatilho({ tipo: "prioridade_alterada", para: "urgente" }),
    ).toEqual({
      tipo: "prioridade_alterada",
    });
    expect(lerAcao({ tipo: "definir_prioridade", prioridade: "alta" })).toEqual(
      {
        tipo: "definir_prioridade",
        prioridade: "alta",
      },
    );
    expect(
      lerAcao({ tipo: "definir_prioridade", prioridade: "nope" }),
    ).toBeNull();
    expect(lerAcao({ tipo: "comentar", texto: "   " })).toBeNull();
    expect(
      lerAcoes([{ tipo: "priorizar_com_ia" }, { tipo: "lixo" }, 3]),
    ).toEqual([{ tipo: "priorizar_com_ia" }]);
  });

  it("descreve a regra em uma frase", () => {
    const frase = descreverRegra(
      {
        gatilho: { tipo: "card_movido", colunaId: "c1" },
        acoes: [
          { tipo: "definir_prioridade", prioridade: "alta" },
          { tipo: "notificar", userId: "u1" },
        ],
      },
      () => "Em andamento",
      () => "Nayara",
    );
    expect(frase).toBe(
      "Quando uma tarefa entra em Em andamento, definir prioridade alta e notificar Nayara",
    );
  });

  it("só aceita alta, média ou baixa na resposta do modelo", () => {
    expect(lerPrioridadeDoModelo("Prioridade: ALTA")).toBe("alta");
    expect(lerPrioridadeDoModelo("média")).toBe("media");
    expect(lerPrioridadeDoModelo("não sei")).toBeNull();
  });

  it("ação de criar tarefas exige a lista e guarda se é subtarefa", () => {
    expect(lerAcao({ tipo: "criar_tarefas", texto: "  " })).toBeNull();
    expect(
      lerAcao({ tipo: "criar_tarefas", texto: "Enviar proposta | Ana" }),
    ).toEqual({
      tipo: "criar_tarefas",
      texto: "Enviar proposta | Ana",
      comoSubtarefas: false,
    });
    expect(
      lerAcao({ tipo: "criar_tarefas", texto: "x", comoSubtarefas: true }),
    ).toMatchObject({
      comoSubtarefas: true,
    });
    expect(
      descreverRegra(
        {
          gatilho: { tipo: "card_criado" },
          acoes: [{ tipo: "criar_tarefas", texto: "x", comoSubtarefas: true }],
        },
        () => "",
        () => "",
      ),
    ).toBe("Quando uma tarefa é criada, criar subtarefas da lista");
  });
});
