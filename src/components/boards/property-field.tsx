"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { corDaOpcao } from "@/lib/boards/cores-opcoes";
import type { BoardProperty, CustomValue } from "@/types/boards";

export function PropertyField({
  property,
  value,
  onSave,
}: {
  property: BoardProperty;
  value: CustomValue;
  onSave: (value: CustomValue) => void;
}): JSX.Element {
  const [draft, setDraft] = useState<string>(
    typeof value === "string" ? value : "",
  );

  if (property.type === "checkbox") {
    return (
      <input
        type="checkbox"
        checked={value === true}
        onChange={(e) => onSave(e.target.checked)}
        className="h-4 w-4"
      />
    );
  }

  if (property.type === "select") {
    const atual = typeof value === "string" ? value : "";
    const cor = atual ? corDaOpcao(atual) : null;
    return (
      <div className="flex items-center gap-2">
        {cor ? (
          <span
            className="inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-medium"
            style={{ backgroundColor: cor.fundo, color: cor.texto }}
          >
            {atual}
          </span>
        ) : null}
        <Select
          value={atual}
          aria-label={property.label}
          onChange={(e) => onSave(e.target.value || null)}
          className={cor ? "w-10 shrink-0 px-1 text-transparent" : ""}
        >
          <option value="">—</option>
          {property.options.map((opt) => (
            <option key={opt} value={opt} className="text-foreground">
              {opt}
            </option>
          ))}
        </Select>
      </div>
    );
  }

  if (property.type === "multiselect") {
    const selected = Array.isArray(value) ? value : [];
    return (
      <div className="flex flex-wrap gap-1.5">
        {property.options.map((opt) => {
          const checked = selected.includes(opt);
          const cor = corDaOpcao(opt);
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={checked}
              onClick={() =>
                onSave(
                  checked
                    ? selected.filter((o) => o !== opt)
                    : [...selected, opt],
                )
              }
              className="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium transition-opacity"
              style={
                checked
                  ? {
                      backgroundColor: cor.fundo,
                      color: cor.texto,
                      borderColor: cor.fundo,
                    }
                  : { borderColor: "var(--border, #3f3f46)", opacity: 0.7 }
              }
            >
              {opt}
            </button>
          );
        })}
      </div>
    );
  }

  if (property.type === "number") {
    return (
      <Input
        type="number"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => onSave(draft === "" ? null : Number(draft))}
      />
    );
  }

  if (property.type === "date") {
    return (
      <Input
        type="date"
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onSave(e.target.value || null)}
      />
    );
  }

  const inputType =
    property.type === "email"
      ? "email"
      : property.type === "phone"
        ? "tel"
        : property.type === "url"
          ? "url"
          : "text";

  return (
    <Input
      type={inputType}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onSave(draft || null)}
    />
  );
}
