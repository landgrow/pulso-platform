import { describe, expect, it } from "vitest";
import { textoDaAtividade } from "@/lib/boards/atividades";
import {
  adicionarItem,
  alternarItem,
  criarChecklist,
  lerChecklists,
  progressoChecklist,
  removerChecklist,
  removerItem,
  renomearChecklist,
} from "@/lib/boards/checklists";

describe("checklists", () => {
  it("cria, adiciona, marca, remove e renomeia", () => {
    let listas = criarChecklist([], "Documentos");
    const id = listas[0]!.id;
    listas = adicionarItem(listas, id, "  Contrato social ");
    listas = adicionarItem(listas, id, "Cartão CNPJ");
    listas = adicionarItem(listas, id, "   ");
    expect(listas[0]!.itens.map((i) => i.texto)).toEqual([
      "Contrato social",
      "Cartão CNPJ",
    ]);
    listas = alternarItem(listas, id, listas[0]!.itens[0]!.id);
    expect(progressoChecklist(listas[0]!)).toEqual({ feitos: 1, total: 2 });
    listas = removerItem(listas, id, listas[0]!.itens[1]!.id);
    expect(listas[0]!.itens).toHaveLength(1);
    listas = renomearChecklist(listas, id, "Papelada");
    expect(listas[0]!.titulo).toBe("Papelada");
    expect(removerChecklist(listas, id)).toEqual([]);
  });

  it("título vazio vira Checklist", () => {
    expect(criarChecklist([], "  ")[0]!.titulo).toBe("Checklist");
  });

  it("descarta lixo ao ler do banco", () => {
    expect(lerChecklists(null)).toEqual([]);
    expect(
      lerChecklists([
        {
          id: "a",
          titulo: "Ok",
          itens: [{ id: "1", texto: "x", done: true }, { x: 1 }],
        },
        { titulo: "sem id" },
        "texto",
      ]),
    ).toEqual([
      { id: "a", titulo: "Ok", itens: [{ id: "1", texto: "x", done: true }] },
    ]);
  });
});

describe("histórico da atividade", () => {
  const base = {
    autorId: "u1",
    autorNome: "Nayara",
    de: null,
    para: null,
    detalhe: null,
  };

  it("fala em primeira pessoa quando é quem está lendo", () => {
    expect(
      textoDaAtividade(
        { ...base, tipo: "status", de: "Em andamento", para: "Concluído" },
        "u1",
      ),
    ).toBe("Você alterou o status de Em andamento para Concluído");
    expect(
      textoDaAtividade(
        { ...base, tipo: "status", de: "A fazer", para: "Em andamento" },
        "u2",
      ),
    ).toBe("Nayara alterou o status de A fazer para Em andamento");
  });

  it("descreve responsável, prazo e prioridade", () => {
    expect(
      textoDaAtividade({ ...base, tipo: "responsavel", para: "Cândido" }, "u2"),
    ).toBe("Nayara atribuiu esta atividade a Cândido");
    expect(textoDaAtividade({ ...base, tipo: "responsavel" }, "u1")).toBe(
      "Você tirou o responsável desta atividade",
    );
    expect(
      textoDaAtividade({ ...base, tipo: "prazo", para: "27/11/2026" }, "u1"),
    ).toBe("Você definiu o vencimento como 27/11/2026");
    expect(
      textoDaAtividade(
        { ...base, tipo: "prioridade", de: "Média", para: "Alta" },
        "u1",
      ),
    ).toBe("Você alterou a prioridade de Média para Alta");
  });

  it("usa 'Alguém' sem nome e o detalhe nos demais tipos", () => {
    expect(
      textoDaAtividade(
        {
          ...base,
          autorId: null,
          autorNome: null,
          tipo: "subtarefa",
          detalhe: "criou a subtarefa X",
        },
        "u1",
      ),
    ).toBe("Alguém criou a subtarefa X");
  });
});
