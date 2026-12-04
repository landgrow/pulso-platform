"use client";

import { Bot, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { TurnoDaConversa } from "@/lib/boards/ia-contexto";
import { cn } from "@/lib/utils";

type Resposta =
  | { success: true; data: { resposta: string } }
  | { success: false; error: string };

/**
 * Conversa com o SID ao lado de um recurso. Cada recurso entrega as sugestões e
 * a função que pergunta; a conversa não é gravada.
 */
export function SidPanel({
  assunto,
  sugestoes,
  perguntar,
  onFechar,
}: {
  /** "este mapa", "este quadro"... */
  assunto: string;
  sugestoes: readonly string[];
  perguntar: (
    pergunta: string,
    historico: TurnoDaConversa[],
  ) => Promise<Resposta>;
  onFechar: () => void;
}): JSX.Element {
  const [conversa, setConversa] = useState<TurnoDaConversa[]>([]);
  const [pergunta, setPergunta] = useState("");
  const [pensando, setPensando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fim.current?.scrollIntoView?.({ block: "end" });
  }, [conversa.length, pensando]);

  async function enviar(texto: string): Promise<void> {
    const limpa = texto.trim();
    if (!limpa || pensando) return;
    const historico = conversa;
    setConversa([...historico, { papel: "usuario", texto: limpa }]);
    setPergunta("");
    setPensando(true);
    const resultado = await perguntar(limpa, historico).catch((): Resposta => ({
      success: false,
      error: "O SID não respondeu. Tente de novo.",
    }));
    setPensando(false);
    if (!resultado.success) {
      toast.error(resultado.error);
      setConversa(historico);
      setPergunta(limpa);
      return;
    }
    setConversa((atual) => [
      ...atual,
      { papel: "ia", texto: resultado.data.resposta },
    ]);
  }

  return (
    <aside
      aria-label="SID"
      className="flex w-80 min-h-0 shrink-0 flex-col border-l border-border bg-surface-1"
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Bot className="h-4 w-4 text-primary" aria-hidden />
        <span className="text-sm font-semibold">SID</span>
        <button
          type="button"
          onClick={onFechar}
          aria-label="Fechar o SID"
          className="ml-auto"
        >
          <X className="h-4 w-4 text-text-2 hover:text-foreground" />
        </button>
      </div>

      <div
        aria-live="polite"
        className="flex-1 space-y-2.5 overflow-y-auto px-3 py-2.5 text-sm"
      >
        {conversa.length === 0 ? (
          <div className="space-y-2">
            <p className="text-xs text-text-2">
              Peça insights sobre {assunto}. O SID apoia, e a decisão é sua.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {sugestoes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void enviar(s)}
                  className="rounded-full border border-border px-2.5 py-1 text-left text-xs hover:bg-surface-2"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {conversa.map((turno, i) => (
          <div
            key={i}
            className={cn(
              "rounded-lg px-3 py-2",
              turno.papel === "usuario"
                ? "ml-6 bg-primary/10"
                : "mr-2 bg-surface-2",
            )}
          >
            <p className="whitespace-pre-wrap leading-relaxed">{turno.texto}</p>
          </div>
        ))}
        {pensando ? <p className="text-xs text-text-2">Pensando…</p> : null}
        <div ref={fim} />
      </div>

      <form
        className="flex items-center gap-2 border-t border-border p-2"
        onSubmit={(event) => {
          event.preventDefault();
          void enviar(pergunta);
        }}
      >
        <input
          value={pergunta}
          onChange={(event) => setPergunta(event.target.value)}
          maxLength={1000}
          aria-label="Pergunta ao SID"
          placeholder="Pergunte ao SID…"
          className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 text-sm outline-none focus:ring-1 focus:ring-primary"
        />
        <Button type="submit" size="sm" disabled={pensando || !pergunta.trim()}>
          <Send className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">Enviar pergunta</span>
        </Button>
      </form>
    </aside>
  );
}
