"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Link2,
  MoveUpRight,
  PaintBucket,
  StickyNote,
} from "lucide-react";
import type { DetailField } from "@/components/mindmaps/node-details";
import { cn } from "@/lib/utils";
import type { MindDirection, MindLineStyle, MindShape } from "@/types/mindmaps";

const LINES: { value: MindLineStyle; label: string; path: string }[] = [
  { value: "curva", label: "Linha curva", path: "M1 12 C8 12 8 4 15 4" },
  { value: "reta", label: "Linha reta", path: "M1 12 L15 4" },
  { value: "cotovelo", label: "Linha em ângulo", path: "M1 12 H8 V4 H15" },
];

const DIRECTIONS = [
  { value: "esquerda", label: "Ramos à esquerda", Icon: ArrowLeft },
  { value: "ambos", label: "Ramos dos dois lados", Icon: ArrowLeftRight },
  { value: "direita", label: "Ramos à direita", Icon: ArrowRight },
  { value: "cima", label: "Ramos para cima", Icon: ArrowUp },
  { value: "baixo", label: "Ramos para baixo", Icon: ArrowDown },
] as const;

const SHAPES: { value: MindShape; label: string; className: string }[] = [
  { value: "linha", label: "Só texto", className: "h-px w-3.5 border-t" },
  { value: "quadrada", label: "Quadrada", className: "h-3 w-3.5 border" },
  {
    value: "arredondada",
    label: "Arredondada",
    className: "h-3 w-3.5 rounded border",
  },
  {
    value: "pilula",
    label: "Pílula",
    className: "h-3 w-4 rounded-full border",
  },
];

const BUTTON =
  "flex h-6 w-6 items-center justify-center rounded-md text-text-2 hover:bg-surface-2 hover:text-text-1";

/** Barra do tópico selecionado. Cor vale para o galho; linha e direção, para o mapa. */
export function NodeToolbar({
  colors,
  color,
  line,
  direction,
  onColor,
  onLine,
  onDirection,
  shape,
  outline,
  dashed,
  arrow,
  onShape,
  onOutline,
  onDashed,
  onArrow,
  open,
  onToggle,
}: {
  colors: readonly string[];
  color: string;
  line: MindLineStyle;
  direction: MindDirection;
  onColor: (color: string) => void;
  onLine: (line: MindLineStyle) => void;
  onDirection: (direction: MindDirection) => void;
  shape: MindShape;
  outline: boolean;
  dashed: boolean;
  arrow: boolean;
  onShape: (shape: MindShape) => void;
  onOutline: () => void;
  onDashed: () => void;
  onArrow: () => void;
  open: DetailField | null;
  onToggle: (field: DetailField) => void;
}): JSX.Element {
  return (
    <div
      data-node-bar
      data-mm-control
      role="toolbar"
      aria-label="Aparência do tópico"
      className="flex w-[22rem] flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-1 p-1 shadow-md"
      // Sem roubar o foco: o teclado continua agindo sobre o tópico.
      onMouseDown={(event) => event.preventDefault()}
    >
      {colors.map((option, index) => (
        <button
          key={option}
          type="button"
          className={cn(
            "h-5 w-5 rounded-full border border-border",
            option === color && "ring-2 ring-primary ring-offset-1",
          )}
          style={{ background: option }}
          onClick={() => onColor(option)}
          aria-label={`Cor ${index + 1} do galho`}
          aria-pressed={option === color}
        />
      ))}
      <span className="h-px w-full bg-border" aria-hidden />
      {SHAPES.map((option) => (
        <button
          key={option.value}
          type="button"
          className={cn(
            BUTTON,
            option.value === shape && "bg-surface-2 text-text-1",
          )}
          onClick={() => onShape(option.value)}
          aria-label={option.label}
          title={option.label}
          aria-pressed={option.value === shape}
        >
          {/* style: o border-color global vence a classe e apaga o ícone */}
          <span
            className={cn("block", option.className)}
            style={{ borderColor: "currentColor" }}
          />
        </button>
      ))}
      <button
        type="button"
        className={cn(BUTTON, outline && "bg-surface-2 text-text-1")}
        onClick={onOutline}
        aria-label="Só contorno"
        title="Só contorno"
        aria-pressed={outline}
      >
        <PaintBucket className="h-3.5 w-3.5" />
      </button>
      <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
      {LINES.map((option) => (
        <button
          key={option.value}
          type="button"
          className={cn(
            BUTTON,
            option.value === line && "bg-surface-2 text-text-1",
          )}
          onClick={() => onLine(option.value)}
          aria-label={option.label}
          title={`${option.label} (mapa todo)`}
          aria-pressed={option.value === line}
        >
          <svg width="16" height="16" aria-hidden>
            <path d={option.path} fill="none" stroke="currentColor" />
          </svg>
        </button>
      ))}
      <button
        type="button"
        className={cn(BUTTON, dashed && "bg-surface-2 text-text-1")}
        onClick={onDashed}
        aria-label="Linha tracejada"
        title="Linha tracejada (mapa todo)"
        aria-pressed={dashed}
      >
        <svg width="16" height="16" aria-hidden>
          <path d="M1 8 H15" stroke="currentColor" strokeDasharray="3 2" />
        </svg>
      </button>
      <button
        type="button"
        className={cn(BUTTON, arrow && "bg-surface-2 text-text-1")}
        onClick={onArrow}
        aria-label="Setas nas linhas"
        title="Setas nas linhas (mapa todo)"
        aria-pressed={arrow}
      >
        <MoveUpRight className="h-3.5 w-3.5" />
      </button>
      <span className="h-px w-full bg-border" aria-hidden />
      {DIRECTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          className={cn(
            BUTTON,
            value === direction && "bg-surface-2 text-text-1",
          )}
          onClick={() => onDirection(value)}
          aria-label={label}
          title={`${label} (mapa todo)`}
          aria-pressed={value === direction}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
      <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
      {(
        [
          ["note", "Nota", StickyNote],
          ["link", "Link", Link2],
        ] as const
      ).map(([field, label, Icon]) => (
        <button
          key={field}
          type="button"
          className={cn(BUTTON, open === field && "bg-surface-2 text-text-1")}
          onClick={() => onToggle(field)}
          aria-label={label}
          title={label}
          aria-pressed={open === field}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}
