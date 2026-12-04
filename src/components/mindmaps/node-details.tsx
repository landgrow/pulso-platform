"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { safeLink } from "@/lib/mindmaps/tree-ops";

export type DetailField = "note" | "link";

/** Campo de nota ou link do tópico. Grava ao fechar (Esc, outro botão ou clique fora). */
export function NodeDetails({
  field,
  value,
  onSave,
  onClose,
}: {
  field: DetailField;
  value: string;
  onSave: (value: string) => void;
  onClose: () => void;
}): JSX.Element {
  const [draft, setDraft] = useState(value);
  const latest = useRef({ draft, value, onSave });
  useEffect(() => {
    latest.current = { draft, value, onSave };
  });

  useEffect(
    () => () => {
      const { draft, value, onSave } = latest.current;
      const text = draft.trim();
      if (text === value) return;
      if (field === "note" || !text) return onSave(text);
      const link = safeLink(text);
      if (link) onSave(link);
      else toast.error("Link inválido. Use um endereço http ou https.");
    },
    [field],
  );

  // autoFocus rolaria a área do mapa e o deslocaria na tela.
  const focus = useCallback(
    (el: HTMLElement | null) => el?.focus({ preventScroll: true }),
    [],
  );

  const props = {
    ref: focus,
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onKeyDown: (e: { key: string }) => {
      if (e.key === "Escape" || (e.key === "Enter" && field === "link")) {
        onClose();
      }
    },
  };

  return (
    <div className="w-64 rounded-lg border border-border bg-surface-1 p-2 shadow-md">
      {field === "note" ? (
        <Textarea
          {...props}
          rows={4}
          maxLength={2000}
          aria-label="Nota do tópico"
          placeholder="Escreva a nota"
          className="text-xs"
        />
      ) : (
        <Input
          {...props}
          inputMode="url"
          aria-label="Link do tópico"
          placeholder="https://"
          className="h-8 text-xs"
        />
      )}
      <p className="mt-1 text-[10px] text-text-2">
        {field === "note"
          ? "Esc ou clique fora para guardar."
          : "Enter para guardar. Deixe vazio para remover."}
      </p>
    </div>
  );
}
