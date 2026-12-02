"use client";

import { useEffect, useRef, useState } from "react";
import { listarAtividades } from "@/app/actions/boards";
import { CommentText } from "@/components/boards/comment-box";
import { textoDaAtividade, type AtividadeCard } from "@/lib/boards/atividades";
import type { CardPerson } from "@/lib/boards/card-people";
import { comSeparadores, montarFeed } from "@/lib/boards/feed";
import type { Comentario } from "@/types/boards";
import { formatDate, getInitials } from "@/lib/utils";

/**
 * Linha do tempo da atividade: comentários e histórico juntos, com um
 * separador por dia, como no ClickUp.
 */
export function CardFeed({
  cardId,
  comentarios,
  people,
  versao,
  onOpenCard,
}: {
  cardId: string;
  comentarios: Comentario[];
  people: CardPerson[];
  /** Muda quando algo na atividade mudou, para recarregar o histórico. */
  versao: string;
  onOpenCard: (cardId: string) => void;
}): JSX.Element {
  const [eventos, setEventos] = useState<AtividadeCard[]>([]);
  const [meuId, setMeuId] = useState<string | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelado = false;
    function carregar(): void {
      void listarAtividades(cardId).then((resultado) => {
        if (cancelado || !resultado.success) return;
        setEventos(resultado.data.eventos);
        setMeuId(resultado.data.meuId);
      });
    }
    carregar();
    // O servidor grava o histórico logo depois da mudança: confere de novo.
    const timer = window.setTimeout(carregar, 1200);
    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
  }, [cardId, versao]);

  const itens = montarFeed(
    comentarios,
    eventos.map((e) => ({
      id: e.id,
      texto: textoDaAtividade(e, meuId),
      createdAt: e.createdAt,
    })),
  );
  const blocos = comSeparadores(itens);

  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [blocos.length]);

  if (blocos.length === 0) {
    return (
      <div className="flex-1 px-4 py-3">
        <p className="text-xs text-text-2">Nenhum comentário ainda.</p>
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
      {blocos.map((bloco) => {
        if (bloco.tipo === "dia") {
          return (
            <div
              key={`d-${bloco.chave}`}
              className="flex items-center gap-2 pt-1"
            >
              <span className="h-px flex-1 bg-border" />
              <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] capitalize text-text-2">
                {bloco.rotulo}
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>
          );
        }
        const { item } = bloco;
        if (item.tipo === "evento") {
          return (
            <div
              key={item.id}
              className="flex items-baseline justify-between gap-3 text-xs text-text-2"
            >
              <span>{item.texto}</span>
              <span className="shrink-0 tabular-nums">
                {formatDate(item.em, { timeStyle: "short" })}
              </span>
            </div>
          );
        }
        return (
          <div key={item.id} className="flex gap-2.5 text-sm">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-white">
              {getInitials(item.autor)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-text-2">
                <span className="font-medium text-text-1">{item.autor}</span>
                {" · "}
                {formatDate(item.em, { timeStyle: "short" })}
              </p>
              <CommentText
                text={item.texto}
                people={people}
                onOpenCard={onOpenCard}
              />
            </div>
          </div>
        );
      })}
      <div ref={fim} />
    </div>
  );
}
