"use client";

import { useEffect, useState } from "react";
import { listarAtividades } from "@/app/actions/boards";
import { textoDaAtividade, type AtividadeCard } from "@/lib/boards/atividades";
import { formatDate } from "@/lib/utils";

/**
 * Histórico da atividade ("Você alterou o status de X para Y"). Some sozinho
 * enquanto a migration 0058 não existir no banco.
 */
export function CardAtividades({
  cardId,
  versao,
}: {
  cardId: string;
  /** Muda quando algo na atividade mudou, para recarregar o histórico. */
  versao: string;
}): JSX.Element | null {
  const [eventos, setEventos] = useState<AtividadeCard[]>([]);
  const [meuId, setMeuId] = useState<string | null>(null);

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

  if (eventos.length === 0) return null;

  return (
    <ol className="space-y-1.5 border-b border-border px-4 py-3 text-xs text-text-2">
      {eventos.map((evento) => (
        <li
          key={evento.id}
          className="flex items-baseline justify-between gap-3"
        >
          <span>{textoDaAtividade(evento, meuId)}</span>
          <span className="shrink-0 tabular-nums">
            {formatDate(evento.createdAt, {
              dateStyle: "short",
              timeStyle: "short",
            })}
          </span>
        </li>
      ))}
    </ol>
  );
}
