import { describe, expect, it } from "vitest";
import {
  acharPessoa,
  lerItensDeAcao,
  lerPrazo,
  MAX_ITENS_DE_ACAO,
} from "@/lib/boards/itens-de-acao";

describe("itens de ação da reunião", () => {
  it("lê ação, responsável e prazo separados por barra", () => {
    expect(
      lerItensDeAcao(
        "Enviar proposta | Cândido | 10/12/2026\nMarcar reunião | Nayara | a definir",
      ),
    ).toEqual([
      {
        titulo: "Enviar proposta",
        responsavel: "Cândido",
        prazo: "2026-12-10",
      },
      { titulo: "Marcar reunião", responsavel: "Nayara", prazo: null },
    ]);
  });

  it("aceita marcadores, ignora cabeçalho e linha vazia", () => {
    const texto =
      "Itens de ação:\n\n- Revisar contrato | Ana\n2. Pagar fornecedor\n* Ligar para cliente | a definir | 2026-12-15";
    expect(lerItensDeAcao(texto)).toEqual([
      { titulo: "Revisar contrato", responsavel: "Ana", prazo: null },
      { titulo: "Pagar fornecedor", responsavel: null, prazo: null },
      { titulo: "Ligar para cliente", responsavel: null, prazo: "2026-12-15" },
    ]);
  });

  it("limita a quantidade e o tamanho do título", () => {
    const muitos = Array.from({ length: 40 }, (_, i) => `Tarefa ${i}`).join(
      "\n",
    );
    expect(lerItensDeAcao(muitos)).toHaveLength(MAX_ITENS_DE_ACAO);
    expect(lerItensDeAcao("x".repeat(500))[0]!.titulo).toHaveLength(300);
  });

  it("texto vazio ou só 'a definir' não vira tarefa", () => {
    expect(lerItensDeAcao("")).toEqual([]);
    expect(lerItensDeAcao("a definir\n-")).toEqual([]);
  });

  it("valida o prazo", () => {
    expect(lerPrazo("2026-12-10")).toBe("2026-12-10");
    expect(lerPrazo("5/3/26")).toBe("2026-03-05");
    expect(lerPrazo("31/02/2026")).toBeNull();
    expect(lerPrazo("semana que vem")).toBeNull();
  });

  it("acha a pessoa pelo nome, sem acento, e não chuta quando há dúvida", () => {
    const equipe = [
      { name: "Nayara Cordeiro" },
      { name: "Cândido Neto" },
      { name: "Ana Souza" },
      { name: "Ana Lima" },
    ];
    expect(acharPessoa(equipe, "candido")?.name).toBe("Cândido Neto");
    expect(acharPessoa(equipe, "Nayara Cordeiro")?.name).toBe(
      "Nayara Cordeiro",
    );
    expect(acharPessoa(equipe, "Ana")).toBeNull();
    expect(acharPessoa(equipe, "Zé")).toBeNull();
    expect(acharPessoa(equipe, null)).toBeNull();
  });
});
