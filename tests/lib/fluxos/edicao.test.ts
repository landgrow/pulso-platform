import { describe, expect, it } from "vitest";
import {
  ACIONADOR_ID,
  adicionarEtapa,
  atualizarPasso,
  desenharFluxo,
  ligacoesDoFluxo,
  novoFluxo,
  removerEtapa,
} from "@/lib/fluxos/edicao";
import { validarFluxo } from "@/lib/fluxos/engine";

describe("edição do fluxo", () => {
  it("começa só com o acionador manual", () => {
    const f = novoFluxo();
    expect(f.nos).toHaveLength(1);
    expect(f.nos[0]!.passo.tipo).toBe("acionador");
    expect(validarFluxo(f)).toEqual([]);
  });

  it("adiciona etapa depois de outra e em paralelo", () => {
    let f = novoFluxo();
    const a = adicionarEtapa(f, ACIONADOR_ID, {
      tipo: "agente",
      instrucoes: "x",
    });
    const b = adicionarEtapa(a.fluxo, ACIONADOR_ID, {
      tipo: "agente",
      instrucoes: "y",
    });
    f = b.fluxo;
    expect(f.nos.find((n) => n.id === ACIONADOR_ID)!.proximos).toEqual([
      a.id,
      b.id,
    ]);
    expect(new Set(f.nos.map((n) => n.id)).size).toBe(3);
  });

  it("condição recebe etapas nos ramos sim e não", () => {
    const c = adicionarEtapa(novoFluxo(), ACIONADOR_ID, {
      tipo: "condicao",
      campo: "prioridade",
      operador: "igual",
      valor: "alta",
    });
    const sim = adicionarEtapa(c.fluxo, c.id, { tipo: "mesclagem" }, "sim");
    const nao = adicionarEtapa(sim.fluxo, c.id, { tipo: "mesclagem" }, "nao");
    const no = nao.fluxo.nos.find((n) => n.id === c.id)!;
    expect(no.sim).toEqual([sim.id]);
    expect(no.nao).toEqual([nao.id]);
    expect(ligacoesDoFluxo(nao.fluxo).map((l) => l.rotulo)).toEqual([
      null,
      "sim",
      "nao",
    ]);
  });

  it("remover religa quem vinha antes com o que vinha depois", () => {
    const a = adicionarEtapa(novoFluxo(), ACIONADOR_ID, {
      tipo: "agente",
      instrucoes: "x",
    });
    const b = adicionarEtapa(a.fluxo, a.id, { tipo: "mesclagem" });
    const sem = removerEtapa(b.fluxo, a.id);
    expect(sem.nos.map((n) => n.id)).toEqual([ACIONADOR_ID, b.id]);
    expect(sem.nos[0]!.proximos).toEqual([b.id]);
  });

  it("não remove o acionador", () => {
    const f = novoFluxo();
    expect(removerEtapa(f, ACIONADOR_ID)).toBe(f);
  });

  it("trocar a etapa para condição cria os dois ramos, e sair dela os tira", () => {
    const a = adicionarEtapa(novoFluxo(), ACIONADOR_ID, { tipo: "mesclagem" });
    const cond = atualizarPasso(a.fluxo, a.id, {
      tipo: "condicao",
      campo: "titulo",
      operador: "contem",
      valor: "x",
    });
    expect(cond.nos.find((n) => n.id === a.id)!.sim).toEqual([]);
    const volta = atualizarPasso(cond, a.id, { tipo: "mesclagem" });
    expect(volta.nos.find((n) => n.id === a.id)!.sim).toBeUndefined();
  });

  it("desenha um nível por linha e centraliza os caminhos paralelos", () => {
    const a = adicionarEtapa(novoFluxo(), ACIONADOR_ID, {
      tipo: "agente",
      instrucoes: "x",
    });
    const b = adicionarEtapa(a.fluxo, ACIONADOR_ID, {
      tipo: "agente",
      instrucoes: "y",
    });
    const d = desenharFluxo(b.fluxo);
    expect(d.posicoes[ACIONADOR_ID]!.nivel).toBe(0);
    expect(d.posicoes[a.id]!.nivel).toBe(1);
    expect(d.posicoes[a.id]!.y).toBe(d.posicoes[b.id]!.y);
    expect(d.posicoes[a.id]!.x).toBeLessThan(d.posicoes[b.id]!.x);
    const meio = d.posicoes[ACIONADOR_ID]!.x;
    expect(meio).toBeGreaterThan(0);
    expect(d.largura).toBeGreaterThan(d.posicoes[b.id]!.x);
  });
});
