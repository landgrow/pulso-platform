"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

/** Texto clicável que vira input ao editar — título de mapa/coluna/item, nome de propriedade/coluna do kanban etc. */
export function InlineText({
  value,
  onCommit,
  className,
  inputClassName,
  wrap = false,
  editOnDoubleClick = false,
}: {
  value: string;
  onCommit: (text: string) => void;
  className?: string;
  inputClassName?: string;
  wrap?: boolean;
  /** Clique só seleciona (quem usa trata); duplo clique abre o texto já marcado. */
  editOnDoubleClick?: boolean;
}): JSX.Element {
  function startEditing(): void {
    setDraft(value);
    setEditing(true);
  }

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (editing) {
    return (
      <Input
        autoFocus
        onFocus={
          editOnDoubleClick ? (e) => e.currentTarget.select() : undefined
        }
        className={inputClassName}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setEditing(false);
          const text = draft.trim();
          if (text && text !== value) onCommit(text);
          else setDraft(value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={editOnDoubleClick ? undefined : startEditing}
      onDoubleClick={editOnDoubleClick ? startEditing : undefined}
      data-inline-text
      className={cn(
        "text-left",
        wrap ? "whitespace-normal" : "truncate",
        className,
      )}
      title={
        editOnDoubleClick ? "Duplo clique para editar" : "Clique para editar"
      }
    >
      {value}
    </button>
  );
}
