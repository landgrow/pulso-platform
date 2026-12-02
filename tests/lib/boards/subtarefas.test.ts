import { describe, expect, it } from "vitest";
import {
  alternarColuna,
  dataCurta,
  dataValida,
  lerColunas,
  progressoSubtarefas,
  SUBTAREFA_COLUNAS_PADRAO,
} from "@/lib/boards/subtarefas";

describe("colunas da tabela de subtarefas", () => {
  it("sem preferência usa responsável, vencimento e prioridade", () => {
    expect(lerColunas(null)).toEqual([...SUBTAREFA_COLUNAS_PADRAO]);
  });

  it("preferência corrompida volta ao padrão", () => {
    expect(lerColunas("{ruim")).toEqual([...SUBTAREFA_COLUNAS_PADRAO]);
    expect(lerColunas('"texto"')).toEqual([...SUBTAREFA_COLUNAS_PADRAO]);
  });

  it("ignora coluna desconhecida e mantém a ordem do catálogo", () => {
    expect(lerColunas('["prioridade","xyz","responsavel"]')).toEqual([
      "responsavel",
      "prioridade",
    ]);
  });

  it("liga e desliga uma coluna sem bagunçar a ordem", () => {
    expect(alternarColuna(["responsavel"], "prioridade")).toEqual([
      "responsavel",
      "prioridade",
    ]);
    expect(
      alternarColuna(["responsavel", "prioridade"], "responsavel"),
    ).toEqual(["prioridade"]);
    expect(alternarColuna([], "data_criada")).toEqual(["data_criada"]);
  });
});

describe("subtarefas: progresso e datas", () => {
  it("conta feitas e percentual", () => {
    const subs = [
      { id: "1", texto: "a", done: true },
      { id: "2", texto: "b", done: false },
    ];
    expect(progressoSubtarefas(subs)).toEqual({
      feitas: 1,
      total: 2,
      percentual: 50,
    });
    expect(progressoSubtarefas([])).toEqual({
      feitas: 0,
      total: 0,
      percentual: 0,
    });
  });

  it("valida e formata datas", () => {
    expect(dataValida("2026-12-02")).toBe("2026-12-02");
    expect(dataValida("02/12/2026")).toBeNull();
    expect(dataValida("")).toBeNull();
    expect(dataCurta("2026-12-02")).toBe("02/12/2026");
    expect(dataCurta("2026-12-02T10:00:00Z")).toBe("02/12/2026");
    expect(dataCurta(null)).toBe("");
  });
});
