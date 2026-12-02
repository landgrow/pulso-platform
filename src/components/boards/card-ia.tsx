"use client";

import { Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { perguntarIA } from "@/app/actions/boards";
import { Button } from "@/components/ui/button";
import type { TurnoDaConversa } from "@/lib/boards/ia-contexto";
import { cn } from "@/lib/utils";

type Escopo = "card" | "quadro";

const SUGESTOES: Record<Escopo, string[]> = {
  card: [
    "Resuma esta atividade",
    "O que falta para concluir?",
    "Quais os riscos de atraso?",
  ],
  quadro: [
    "Quais atividades estão atrasadas?",
    "O que está sem responsável?",
    "O que devo priorizar esta semana?",
  ],
};

/**
 * Conversa com a IA sobre a atividade aberta ou sobre o quadro inteiro. A IA
 * só vê os dados do PULSO, apoia e não decide. A conversa não é gravada, a
 * não ser que você poste uma resposta como comentário.
 */
export function CardIA({
  cardId,
  onFechar,
  onPostar,
}: {
  cardId: string;
  onFechar: () => void;
  /** Posta o texto como comentário da atividade. */
  onPostar: (texto: string) => Promise<void>;
}): JSX.Element {
  const [escopo, setEscopo] = useState<Escopo>("card");
  const [conversa, setConversa] = useState<TurnoDaConversa[]>([]);
  const [pergunta, setPergunta] = useState("");
  const [pensando, setPensando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [conversa.length, pensando]);

  async function perguntar(texto: string): Promise<void> {
    const limpa = texto.trim();
    if (!limpa || pensando) return;
    const historico = conversa;
    setConversa([...historico, { papel: "usuario", texto: limpa }]);
    setPergunta("");
    setPensando(true);
    const resultado = await perguntarIA({
      cardId,
      escopo,
      pergunta: limpa,
      historico,
    });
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
    <div className="flex max-h-[24rem] min-h-[14rem] flex-col border-b border-border bg-surface-1">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden />
        <span className="text-sm font-medium">IA</span>
        <select
          value={escopo}
          aria-label="Sobre o que conversar"
          onChange={(event) => {
            setEscopo(event.target.value as Escopo);
            setConversa([]);
          }}
          className="ml-auto h-7 rounded-md border border-border bg-background px-1.5 text-xs"
        >
          <option value="card">Esta atividade</option>
          <option value="quadro">Todo o quadro</option>
        </select>
        <button type="button" onClick={onFechar} aria-label="Fechar a IA">
          <X className="h-4 w-4 text-text-2 hover:text-foreground" />
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-2.5 text-sm">
        {conversa.length === 0 ? (
          <div className="space-y-2">
            <p className="text-xs text-text-2">
              Pergunte sobre {escopo === "card" ? "esta atividade" : "o quadro"}
              . A IA responde só com o que está no PULSO.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SUGESTOES[escopo].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void perguntar(s)}
                  className="rounded-full border border-border px-2.5 py-1 text-xs hover:bg-surface-2"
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
                : "mr-6 bg-surface-2",
            )}
          >
            <p className="whitespace-pre-wrap leading-relaxed">{turno.texto}</p>
            {turno.papel === "ia" ? (
              <button
                type="button"
                onClick={() =>
                  void onPostar(`IA: ${turno.texto}`).then(() =>
                    toast.success("Resposta postada como comentário."),
                  )
                }
                className="mt-1.5 text-[11px] text-text-2 hover:text-foreground"
              >
                Postar como comentário
              </button>
            ) : null}
          </div>
        ))}
        {pensando ? <p className="text-xs text-text-2">Pensando…</p> : null}
        <div ref={fim} />
      </div>

      <form
        className="flex items-center gap-2 border-t border-border p-2"
        onSubmit={(event) => {
          event.preventDefault();
          void perguntar(pergunta);
        }}
      >
        <input
          value={pergunta}
          onChange={(event) => setPergunta(event.target.value)}
          placeholder="Pergunte à IA…"
          className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 text-sm outline-none focus:ring-1 focus:ring-primary"
        />
        <Button type="submit" size="sm" disabled={pensando || !pergunta.trim()}>
          <Send className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">Enviar pergunta</span>
        </Button>
      </form>
    </div>
  );
}
