"use client";

import { AjudaTooltip } from "@/components/ui/ajuda-tooltip";

export const MAP_COMMANDS = [
  { keys: ["Arrastar fundo"], label: "Mover o mapa" },
  { keys: ["Ctrl", "scroll"], label: "Zoom" },
  { keys: ["scroll"], label: "Rolar o mapa" },
  { keys: ["Duplo clique"], label: "Editar o texto (ou F2)" },
  { keys: ["Tab"], label: "Criar tópico filho" },
  { keys: ["Enter"], label: "Criar tópico irmão" },
  { keys: ["Setas"], label: "Navegar entre tópicos" },
  { keys: ["Delete"], label: "Excluir tópico e galho" },
  { keys: ["Esc"], label: "Sair da seleção" },
  { keys: ["Arrastar tópico"], label: "Soltar onde quiser" },
  { keys: ["Soltar em outro"], label: "Virar filho dele" },
  { keys: ["Alt", "arrastar"], label: "Só mover, mesmo por cima" },
  { keys: ["Ctrl", "Z"], label: "Desfazer" },
  { keys: ["Ctrl", "Y"], label: "Refazer" },
] as const;

export function MapCommandKbd({
  keys,
}: {
  keys: readonly string[];
}): JSX.Element {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key, index) => (
        <span key={key} className="inline-flex items-center gap-1">
          {index > 0 ? <span className="text-text-3">+</span> : null}
          <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border bg-surface-2 px-1.5 text-[10px] font-semibold text-text-1">
            {key}
          </kbd>
        </span>
      ))}
    </span>
  );
}

/** "?" ao lado do título "Mapas": os atalhos só aparecem sob demanda. */
export function MapHelp(): JSX.Element {
  return (
    <AjudaTooltip titulo="Como usar">
      {MAP_COMMANDS.map((row) => (
        <span
          key={row.label}
          className="flex items-center justify-between gap-3 text-[12px] leading-5 text-text-2"
        >
          <MapCommandKbd keys={row.keys} />
          <span className="text-right">{row.label}</span>
        </span>
      ))}
    </AjudaTooltip>
  );
}
