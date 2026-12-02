import { describe, expect, it } from "vitest";
import {
  consultaDeTarefa,
  inserirTarefa,
  segmentarTarefas,
  tarefasCitadas,
  tokenDeTarefa,
} from "@/lib/boards/comment-tokens";
import { comSeparadores, diaDe, montarFeed } from "@/lib/boards/feed";

const ID = "123e4567-e89b-12d3-a456-426614174000";

describe("menção de tarefa no comentário", () => {
  it("monta o token e limpa caracteres que quebrariam o formato", () => {
    expect(tokenDeTarefa(ID, "Fechar [contrato] | final")).toBe(
      `[[tarefa:${ID}|Fechar contrato final]]`,
    );
    expect(tokenDeTarefa(ID, "   ")).toBe(`[[tarefa:${ID}|Tarefa]]`);
  });

  it("separa texto e tarefas citadas", () => {
    const texto = `Veja ${tokenDeTarefa(ID, "Proposta")} antes de ${tokenDeTarefa(ID, "Proposta")}.`;
    const partes = segmentarTarefas(texto);
    expect(partes.map((p) => p.tipo)).toEqual([
      "texto",
      "tarefa",
      "texto",
      "tarefa",
      "texto",
    ]);
    expect(tarefasCitadas(texto)).toEqual([ID]);
    expect(segmentarTarefas("sem nada")).toEqual([
      { tipo: "texto", texto: "sem nada" },
    ]);
  });

  it("não confunde token malformado", () => {
    expect(segmentarTarefas("[[tarefa:xyz|Oi]]")).toEqual([
      { tipo: "texto", texto: "[[tarefa:xyz|Oi]]" },
    ]);
  });

  it("acha a consulta depois do # e troca pelo token", () => {
    const texto = "Olhe #prop";
    const achado = consultaDeTarefa(texto, texto.length);
    expect(achado).toEqual({ inicio: 5, consulta: "prop" });
    const novo = inserirTarefa(
      texto,
      achado!.inicio,
      texto.length,
      tokenDeTarefa(ID, "Proposta"),
    );
    expect(novo.texto).toBe(`Olhe [[tarefa:${ID}|Proposta]] `);
    expect(consultaDeTarefa("sem hash", 8)).toBeNull();
    expect(consultaDeTarefa("a#b", 3)).toBeNull();
  });
});

describe("feed da atividade", () => {
  const comentarios = [
    {
      id: "1",
      autor_nome: "Cândido",
      texto: "oi",
      created_at: "2026-11-18T14:00:00Z",
    },
    {
      id: "2",
      autor_nome: "Nayara",
      texto: "ok",
      created_at: "2026-11-19T09:00:00Z",
    },
  ];
  const eventos = [
    {
      id: "a",
      texto: "Você alterou o status",
      createdAt: "2026-11-18T14:30:00Z",
    },
  ];

  it("junta comentários e eventos em ordem de data", () => {
    const feed = montarFeed(comentarios, eventos);
    expect(feed.map((i) => i.id)).toEqual(["c-1", "e-a", "c-2"]);
  });

  it("põe um separador por dia", () => {
    const blocos = comSeparadores(montarFeed(comentarios, eventos));
    expect(blocos.filter((b) => b.tipo === "dia")).toHaveLength(2);
    expect(blocos[0]!.tipo).toBe("dia");
    expect(diaDe("2026-11-18T14:00:00Z")).toBe("2026-11-18");
  });
});
