import { describe, expect, it } from "vitest";
import { parseNotificationPrefs } from "@/lib/settings/notifications";
import {
  destinatariosDeMencao,
  PREFERENCIA_DO_TIPO,
  notificacaoDeAtribuicao,
  notificacoesDeMencao,
  previewCurto,
  rotuloDoContador,
} from "@/lib/notify/inbox-core";

describe("notificações do sino", () => {
  it("quem é marcado recebe; o autor e repetidos não", () => {
    expect(
      destinatariosDeMencao(["a", "b", "a", "autor", ""], "autor"),
    ).toEqual(["a", "b"]);
  });

  it("menção numa atividade vira um aviso por pessoa, com chave de idempotência", () => {
    const avisos = notificacoesDeMencao({
      ids: ["u1", "u2", "autor"],
      autorId: "autor",
      autorNome: "Nayara",
      tipo: "mencao_card",
      onde: "Fechar contrato",
      texto: "  @Ana  veja isso\npor favor ",
      href: "/admin/atividades",
      entidadeTipo: "card_comentario",
      entidadeId: "c1",
    });
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toMatchObject({
      userId: "u1",
      tipo: "mencao_card",
      titulo: "Nayara marcou você em Fechar contrato",
      corpo: "@Ana veja isso por favor",
      chave: "mencao_card:c1",
    });
  });

  it("menção na Sala usa o tipo e o destino da Sala", () => {
    const [aviso] = notificacoesDeMencao({
      ids: ["u1"],
      autorId: "autor",
      autorNome: "Cândido",
      tipo: "mencao_sala",
      onde: "#geral",
      texto: "bom dia",
      href: "/admin/sala",
      entidadeTipo: "sala_mensagem",
      entidadeId: "m1",
    });
    expect(aviso?.tipo).toBe("mencao_sala");
    expect(aviso?.href).toBe("/admin/sala");
  });

  it("atribuir a si mesmo não notifica", () => {
    expect(
      notificacaoDeAtribuicao({
        userId: "eu",
        autorId: "eu",
        autorNome: "Eu",
        atividade: "x",
        href: "/admin/atividades",
        cardId: "c1",
      }),
    ).toBeNull();
    const aviso = notificacaoDeAtribuicao({
      userId: "outro",
      autorId: "eu",
      autorNome: "Eu",
      atividade: "Montar proposta",
      href: "/admin/atividades",
      cardId: "c1",
    });
    expect(aviso?.chave).toBe("atribuicao_card:c1:outro");
  });

  it("corta texto longo e mostra o contador", () => {
    expect(previewCurto("x".repeat(300), 20)).toHaveLength(20);
    expect(rotuloDoContador(0)).toBe("");
    expect(rotuloDoContador(3)).toBe("3");
    expect(rotuloDoContador(25)).toBe("9+");
  });

  it("cada tipo de aviso do sino responde a uma preferência", () => {
    expect(PREFERENCIA_DO_TIPO.mencao_card).toBe("sinoMencao");
    expect(PREFERENCIA_DO_TIPO.mencao_sala).toBe("sinoMencao");
    expect(PREFERENCIA_DO_TIPO.atribuicao_card).toBe("sinoAtribuicao");
    expect(PREFERENCIA_DO_TIPO.automacao).toBe("sinoAutomacao");
  });

  it("as preferências do sino vêm ligadas e respeitam o que foi salvo", () => {
    expect(parseNotificationPrefs(undefined).sinoMencao).toBe(true);
    expect(parseNotificationPrefs({ sinoMencao: false }).sinoMencao).toBe(
      false,
    );
    expect(parseNotificationPrefs({ sinoMencao: false }).sinoAtribuicao).toBe(
      true,
    );
  });
});
