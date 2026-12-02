"use client";

import { CircleHelp } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Ícone "?" que abre uma explicação ao passar o mouse, ao focar com o teclado
 * ou ao tocar. O texto fica sempre disponível para leitor de tela.
 */
export function AjudaTooltip({
  titulo,
  children,
  className,
}: {
  titulo: string;
  children: ReactNode;
  className?: string;
}): JSX.Element {
  const [aberto, setAberto] = useState(false);
  const id = useId();

  return (
    <span
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setAberto(true)}
      onMouseLeave={() => setAberto(false)}
    >
      <button
        type="button"
        aria-label={`Ajuda: ${titulo}`}
        aria-describedby={id}
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
        onFocus={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setAberto(false);
        }}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-text-2 transition-colors hover:text-foreground focus-visible:text-foreground"
      >
        <CircleHelp className="h-4 w-4" aria-hidden />
      </button>
      <span
        id={id}
        role="tooltip"
        className={cn(
          "absolute left-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] space-y-2 rounded-lg border border-border bg-surface-1 p-3 text-left text-sm font-normal leading-relaxed text-text-1 shadow-lg",
          aberto ? "block" : "sr-only",
        )}
      >
        <span className="block text-sm font-semibold">{titulo}</span>
        {children}
      </span>
    </span>
  );
}
