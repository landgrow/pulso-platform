import { describe, expect, it } from "vitest";
import {
  contextoDoCard,
  contextoDoQuadro,
  INSTRUCAO_DA_IA,
  montarPrompt,
  type ResumoDeCard,
} from "@/lib/boards/ia-contexto";

const card = (
  titulo: string,
  extra: Partial<ResumoDeCard> = {},
): ResumoDeCard => ({
  titulo,
  status: "Em andamento",
  prioridade: "alta",
  responsavel: "Cândido",
  prazo: "2026-12-10",
  ...extra,
});

describe("contexto da IA nas atividades", () => {
  it("lista as atividades do quadro com status, responsável e prazo", () => {
    const texto = contextoDoQuadro({
      nome: "Plano de Ação",
      colunas: ["A FAZER", "Concluído"],
      cards: [
        card("Montar proposta"),
        card("Enviar contrato", { responsavel: null, prazo: null }),
      ],
    });
    expect(texto).toContain("Quadro: Plano de Ação");
    expect(texto).toContain(
      "- Montar proposta | status: Em andamento | prioridade: alta | responsável: Cândido | prazo: 2026-12-10",
    );
    expect(texto).toContain("responsável: ninguém | prazo: sem prazo");
  });

  it("corta o quadro grande e avisa", () => {
    const cards = Array.from({ length: 120 }, (_, i) => card(`Tarefa ${i}`));
    const texto = contextoDoQuadro({ nome: "Q", colunas: [], cards });
    expect(texto).toContain("mostrando 80 de 120");
    expect(texto).not.toContain("Tarefa 100");
  });

  it("monta o contexto da atividade com subtarefas, checklist e comentários", () => {
    const texto = contextoDoCard({
      card: {
        ...card("HUB Goiás"),
        setor: "Estratégico",
        observacoes: "Aguardando edital",
      },
      subtarefas: [card("Ver resultados", { status: "A FAZER" })],
      checklists: [
        {
          titulo: "Documentos",
          itens: [
            { texto: "CNPJ", done: true },
            { texto: "Contrato", done: false },
          ],
        },
      ],
      comentarios: [
        {
          autor: "Nayara",
          texto: "Sai resultado em abril",
          em: "2026-03-28T10:00:00Z",
        },
      ],
      historico: ["Você alterou o status de A FAZER para Em andamento"],
      dependencias: ["depende de: Fechar edital (Em andamento)"],
    });
    expect(texto).toContain("SUBTAREFAS");
    expect(texto).toContain("Documentos: 1/2");
    expect(texto).toContain("[x] CNPJ; [ ] Contrato");
    expect(texto).toContain("Nayara (2026-03-28): Sai resultado em abril");
    expect(texto).toContain("DEPENDÊNCIAS");
  });

  it("a instrução impede inventar e o prompt leva a pergunta e a conversa", () => {
    expect(INSTRUCAO_DA_IA).toMatch(/Nunca invente/);
    const prompt = montarPrompt(
      "DADOS-X",
      [
        { papel: "usuario", texto: "O que falta?" },
        { papel: "ia", texto: "Falta o contrato." },
      ],
      "E o prazo?",
    );
    expect(prompt).toContain("DADOS-X");
    expect(prompt).toContain("Gestor: O que falta?");
    expect(prompt).toContain("IA: Falta o contrato.");
    expect(prompt).toContain("PERGUNTA DO GESTOR: E o prazo?");
  });
});
