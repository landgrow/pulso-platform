"use client";

import { AtSign, Hash, Paperclip, Send, Smile, Sparkles } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  commentSegments,
  extractMentionIds,
  insertMention,
  mentionQuery,
  personLabel,
  type CardPerson,
} from "@/lib/boards/card-people";
import {
  consultaDeTarefa,
  inserirTarefa,
  segmentarTarefas,
  tokenDeTarefa,
} from "@/lib/boards/comment-tokens";
import { cn } from "@/lib/utils";

const EMOJIS = [
  "👍",
  "🙏",
  "✅",
  "🎯",
  "🔥",
  "👏",
  "😀",
  "🤝",
  "⚠️",
  "💡",
  "📌",
  "🚀",
];

export function CommentText({
  text,
  people,
  onOpenCard,
}: {
  text: string;
  people: CardPerson[];
  /** Abre a atividade citada com [[tarefa:…]]. */
  onOpenCard?: (cardId: string) => void;
}): JSX.Element {
  return (
    <p className="mt-0.5 whitespace-pre-wrap leading-relaxed">
      {segmentarTarefas(text).map((trecho, i) => {
        if (trecho.tipo === "tarefa") {
          return (
            <button
              key={`t-${i}`}
              type="button"
              disabled={!onOpenCard}
              onClick={() => onOpenCard?.(trecho.cardId)}
              className="mx-0.5 inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 align-baseline text-xs font-medium text-primary hover:bg-surface-3 disabled:cursor-default"
              title="Abrir atividade"
            >
              <Hash className="h-3 w-3 shrink-0" aria-hidden />
              <span className="truncate">{trecho.titulo}</span>
            </button>
          );
        }
        return commentSegments(trecho.texto, people).map((part, index) =>
          part.mention ? (
            <span key={`m-${i}-${index}`} className="font-medium text-primary">
              {part.text}
            </span>
          ) : (
            <span key={`p-${i}-${index}`}>{part.text}</span>
          ),
        );
      })}
    </p>
  );
}

export function CommentBox({
  people,
  candidatos = [],
  sending,
  error,
  onSend,
  onAttach,
  anexando = false,
  iaAberta = false,
  onToggleIA,
}: {
  people: CardPerson[];
  /** Atividades que podem ser citadas com #. */
  candidatos?: { id: string; titulo: string }[];
  sending: boolean;
  error: string | null;
  onSend: (texto: string, mentions: string[]) => Promise<void>;
  /** Anexa um arquivo à atividade. Devolve o nome para citar no comentário. */
  onAttach?: (file: File) => Promise<string | null>;
  anexando?: boolean;
  iaAberta?: boolean;
  onToggleIA?: () => void;
}): JSX.Element {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [emojiAberto, setEmojiAberto] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const query = mentionQuery(text, caret);
  const consulta = consultaDeTarefa(text, caret);

  const suggestions = useMemo(() => {
    if (!query) return [];
    const needle = query.query.toLowerCase();
    return people
      .filter((person) => person.name.toLowerCase().includes(needle))
      .slice(0, 6);
  }, [people, query]);

  const tarefas = useMemo(() => {
    if (!consulta) return [];
    const needle = consulta.consulta.toLowerCase();
    return candidatos
      .filter((c) => c.titulo.toLowerCase().includes(needle))
      .slice(0, 6);
  }, [candidatos, consulta]);

  function focar(posicao: number): void {
    requestAnimationFrame(() => {
      const node = areaRef.current;
      if (!node) return;
      node.focus();
      node.setSelectionRange(posicao, posicao);
    });
  }

  function aplicarPessoa(person: CardPerson): void {
    const next = insertMention(text, caret, person.name);
    setText(next.text);
    setCaret(next.caret);
    focar(next.caret);
  }

  function aplicarTarefa(card: { id: string; titulo: string }): void {
    if (!consulta) return;
    const next = inserirTarefa(
      text,
      consulta.inicio,
      caret,
      tokenDeTarefa(card.id, card.titulo),
    );
    setText(next.texto);
    setCaret(next.cursor);
    focar(next.cursor);
  }

  function inserirNoCursor(trecho: string): void {
    const antes = text.slice(0, caret);
    const depois = text.slice(caret);
    const proximo = `${antes}${trecho}${depois}`;
    const posicao = antes.length + trecho.length;
    setText(proximo);
    setCaret(posicao);
    focar(posicao);
  }

  async function submit(): Promise<void> {
    const texto = text.trim();
    if (!texto || sending) return;
    await onSend(texto, extractMentionIds(texto, people));
    setText("");
    setCaret(0);
  }

  const botao =
    "inline-flex h-7 w-7 items-center justify-center rounded-md text-text-2 transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-50";

  return (
    <div className="space-y-2 border-t border-border p-3">
      <div className="relative">
        <textarea
          ref={areaRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart);
          }}
          onKeyUp={(e) => setCaret(e.currentTarget.selectionStart)}
          onClick={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void submit();
            }
            if (
              e.key === "Escape" &&
              (suggestions.length > 0 || tarefas.length > 0)
            ) {
              e.preventDefault();
              setCaret(text.length);
            }
          }}
          rows={3}
          className="w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
          placeholder="Escreva um comentário… @ marca alguém, # cita uma atividade"
          disabled={sending}
        />
        {suggestions.length > 0 ? (
          <div className="absolute bottom-full left-0 right-0 z-20 mb-1 overflow-hidden rounded-md border border-border bg-surface-1 shadow-md">
            {suggestions.map((person) => (
              <button
                key={person.userId}
                type="button"
                className={cn(
                  "block w-full px-3 py-1.5 text-left text-sm hover:bg-surface-2",
                )}
                onMouseDown={(e) => {
                  e.preventDefault();
                  aplicarPessoa(person);
                }}
              >
                {personLabel(person)}
              </button>
            ))}
          </div>
        ) : null}
        {tarefas.length > 0 ? (
          <div className="absolute bottom-full left-0 right-0 z-20 mb-1 overflow-hidden rounded-md border border-border bg-surface-1 shadow-md">
            {tarefas.map((c) => (
              <button
                key={c.id}
                type="button"
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-2"
                onMouseDown={(e) => {
                  e.preventDefault();
                  aplicarTarefa(c);
                }}
              >
                <Hash
                  className="h-3.5 w-3.5 shrink-0 text-text-2"
                  aria-hidden
                />
                <span className="truncate">{c.titulo}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {error ? <p className="text-xs text-error">{error}</p> : null}

      <div className="relative flex items-center gap-0.5">
        {onAttach ? (
          <label
            className={cn(botao, "cursor-pointer", anexando && "opacity-50")}
            title="Anexar arquivo"
          >
            <Paperclip className="h-4 w-4" aria-hidden />
            <span className="sr-only">Anexar arquivo</span>
            <input
              type="file"
              className="sr-only"
              disabled={anexando}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void onAttach(file).then((nome) => {
                  if (nome) inserirNoCursor(`📎 ${nome} `);
                });
              }}
            />
          </label>
        ) : null}
        <button
          type="button"
          className={botao}
          title="Mencionar pessoa"
          aria-label="Mencionar pessoa"
          onClick={() =>
            inserirNoCursor(
              caret > 0 && !/\s$/.test(text.slice(0, caret)) ? " @" : "@",
            )
          }
        >
          <AtSign className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          className={botao}
          title="Citar uma atividade"
          aria-label="Citar uma atividade"
          onClick={() =>
            inserirNoCursor(
              caret > 0 && !/\s$/.test(text.slice(0, caret)) ? " #" : "#",
            )
          }
        >
          <Hash className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          className={botao}
          title="Emoji"
          aria-label="Emoji"
          aria-expanded={emojiAberto}
          onClick={() => setEmojiAberto((v) => !v)}
        >
          <Smile className="h-4 w-4" aria-hidden />
        </button>
        {onToggleIA ? (
          <button
            type="button"
            className={cn(botao, iaAberta && "bg-surface-2 text-primary")}
            title="Conversar com a IA sobre esta atividade ou o quadro"
            aria-label="Conversar com a IA"
            aria-pressed={iaAberta}
            onClick={onToggleIA}
          >
            <Sparkles className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
        {emojiAberto ? (
          <div className="absolute bottom-full left-0 z-20 mb-1 grid grid-cols-6 gap-1 rounded-md border border-border bg-surface-1 p-2 shadow-md">
            {EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="h-7 w-7 rounded hover:bg-surface-2"
                onClick={() => {
                  inserirNoCursor(emoji);
                  setEmojiAberto(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        ) : null}
        <Button
          size="sm"
          className="ml-auto"
          onClick={() => void submit()}
          disabled={sending || !text.trim()}
        >
          <Send className="mr-1.5 h-3.5 w-3.5" />
          {sending ? "Enviando..." : "Enviar"}
        </Button>
      </div>
    </div>
  );
}
