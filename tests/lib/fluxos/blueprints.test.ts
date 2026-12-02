import { describe, expect, it } from "vitest";
import { BLUEPRINTS, colunaPorRotulo } from "@/lib/fluxos/blueprints";
import { temCiclo, validarFluxo } from "@/lib/fluxos/engine";

const colunas = [
  { id: "c1", label: "A FAZER" },
  { id: "c2", label: "EM ANDAMENTO" },
  { id: "c3", label: "REVISÃO INTERNA" },
  { id: "c4", label: "REVISÃO DO CLIENTE" },
  { id: "c5", label: "Concluído" },
];

describe("blueprints de fluxo", () => {
  it("têm ids únicos e textos para a galeria", () => {
    const ids = BLUEPRINTS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const b of BLUEPRINTS) {
      expect(b.titulo.length).toBeGreaterThan(5);
      expect(b.descricao.length).toBeGreaterThan(20);
      expect(b.completar.length).toBeGreaterThan(3);
    }
  });

  it("são fluxos válidos: um acionador, sem ciclo e sem ligação quebrada", () => {
    for (const b of BLUEPRINTS) {
      const { definicao } = b.montar(colunaPorRotulo(colunas));
      expect(temCiclo(definicao)).toBe(false);
      const estruturais = validarFluxo(definicao).filter(
        (p) =>
          p.mensagem.includes("acionador") ||
          p.mensagem.includes("não existe") ||
          p.mensagem.includes("ciclo") ||
          p.mensagem.includes("repetida"),
      );
      expect(estruturais, b.id).toEqual([]);
    }
  });

  it("com as colunas do Plano de Ação, só falta escolher pessoas", () => {
    for (const b of BLUEPRINTS) {
      const { definicao } = b.montar(colunaPorRotulo(colunas));
      const pendentes = validarFluxo(definicao).map((p) => p.mensagem);
      for (const msg of pendentes) {
        expect(
          ["Escolha quem aprova", "Complete a ação"],
          `${b.id}: ${msg}`,
        ).toContain(msg);
      }
    }
  });

  it("os blueprints sem pessoa nem coluna já nascem prontos", () => {
    for (const id of [
      "resumir-tarefa",
      "triagem-tarefa-nova",
      "reuniao-itens-de-acao",
    ]) {
      const b = BLUEPRINTS.find((x) => x.id === id)!;
      expect(
        validarFluxo(b.montar(colunaPorRotulo(colunas)).definicao),
      ).toEqual([]);
    }
  });

  it("acha a coluna sem ligar para acento e caixa; coluna ausente fica para configurar", () => {
    const achar = colunaPorRotulo(colunas);
    expect(achar("revisao interna")).toBe("c3");
    expect(achar("CONCLUIDO")).toBe("c5");
    const sem = BLUEPRINTS.find(
      (b) => b.id === "revisao-interna-cliente",
    )!.montar(colunaPorRotulo([]));
    expect(validarFluxo(sem.definicao).map((p) => p.mensagem)).toContain(
      "Escolha a coluna",
    );
  });

  it("o blueprint da reunião cria as tarefas a partir da lista da IA", () => {
    const b = BLUEPRINTS.find((x) => x.id === "reuniao-itens-de-acao")!;
    const { definicao } = b.montar(colunaPorRotulo(colunas));
    const criar = definicao.nos.find(
      (n) => n.passo.tipo === "acao" && n.passo.acao.tipo === "criar_tarefas",
    );
    expect(criar).toBeTruthy();
    expect(validarFluxo(definicao)).toEqual([]);
  });
});
