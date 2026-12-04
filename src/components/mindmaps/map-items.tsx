"use client";

import {
  useEffect,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Circle,
  Diamond,
  Frame,
  Smile,
  Square,
  StickyNote,
  Trash2,
} from "lucide-react";
import {
  anchor,
  connectorPath,
  type Box,
  type Side,
} from "@/lib/mindmaps/connectors";
import { cn } from "@/lib/utils";
import type { MindConnector, MindItem, MindItemKind } from "@/types/mindmaps";

type Point = { x: number; y: number };

const COLORS = [
  "#fde047",
  "#fdba74",
  "#f9a8d4",
  "#c4b5fd",
  "#93c5fd",
  "#86efac",
  "#ef4444",
  "#3b82f6",
  "#475569",
  "#ffffff",
];

const EMOJIS = [
  "✅",
  "❌",
  "⚠️",
  "⭐",
  "🔥",
  "💡",
  "🎯",
  "🚀",
  "💰",
  "📈",
  "📌",
  "❓",
  "👍",
  "👀",
  "🤝",
  "⏰",
];

const KINDS: {
  kind: MindItemKind;
  label: string;
  Icon: typeof Square;
  w: number;
  h: number;
  color: string;
}[] = [
  {
    kind: "postit",
    label: "Post-it",
    Icon: StickyNote,
    w: 160,
    h: 160,
    color: "#fde047",
  },
  {
    kind: "retangulo",
    label: "Retângulo",
    Icon: Square,
    w: 180,
    h: 90,
    color: "#93c5fd",
  },
  {
    kind: "circulo",
    label: "Círculo",
    Icon: Circle,
    w: 120,
    h: 120,
    color: "#86efac",
  },
  {
    kind: "losango",
    label: "Losango",
    Icon: Diamond,
    w: 140,
    h: 140,
    color: "#c4b5fd",
  },
  {
    kind: "quadro",
    label: "Quadro",
    Icon: Frame,
    w: 420,
    h: 280,
    color: "#3b82f6",
  },
];

const SIDES: { side: Side; className: string }[] = [
  { side: "cima", className: "-top-5 left-1/2 -translate-x-1/2" },
  { side: "direita", className: "-right-5 top-1/2 -translate-y-1/2" },
  { side: "baixo", className: "-bottom-5 left-1/2 -translate-x-1/2" },
  { side: "esquerda", className: "-left-5 top-1/2 -translate-y-1/2" },
];

/** Id do elemento ou tópico sob o ponteiro; quadro só se não houver outro. */
function targetAt(x: number, y: number, from: string): string | null {
  let frame: string | null = null;
  for (const element of document.elementsFromPoint(x, y)) {
    const host = element.closest<HTMLElement>("[data-item-id], [data-node-id]");
    const id = host?.dataset.itemId ?? host?.dataset.nodeId;
    if (!id || id === from) continue;
    if (host?.dataset.kind !== "quadro") return id;
    frame = id;
  }
  return frame;
}

const BUTTON =
  "rounded-md p-1.5 text-text-2 hover:bg-surface-2 hover:text-text-1";

function mapScale(from: Element): number {
  const host = from.closest<HTMLElement>("[data-map-viewport]");
  return (
    Number.parseFloat(host?.style.getPropertyValue("--map-scale") ?? "") || 1
  );
}

/** Centro da área visível, nas coordenadas dos elementos soltos. */
function viewCenter(button: Element, origin: Point): Point {
  // A barra fica fora da área rolável: o mapa é o vizinho dela.
  const column = button.closest("[data-map-toolbar]")?.parentElement;
  const surface = column?.querySelector("[data-map-surface]");
  const layer = surface?.querySelector("[data-map-viewport] > .relative");
  if (!surface || !layer) return { x: 0, y: 160 };
  const area = surface.getBoundingClientRect();
  const base = layer.getBoundingClientRect();
  const scale = mapScale(layer);
  return {
    x: (area.left + area.width / 2 - base.left) / scale - origin.x,
    y: (area.top + area.height / 2 - base.top) / scale - origin.y,
  };
}

/** Botões de inserir post-it, formas, quadro e emoji. */
export function AddItemMenu({
  origin,
  onAdd,
}: {
  origin: Point;
  onAdd: (item: MindItem) => void;
}): JSX.Element {
  const [emojis, setEmojis] = useState(false);
  // Cada inserção desce um pouco, para uma não esconder a outra.
  const [count, setCount] = useState(0);

  function add(
    button: Element,
    kind: MindItemKind,
    w: number,
    h: number,
    color: string,
    text = "",
  ): void {
    const center = viewCenter(button, origin);
    const step = (count % 6) * 24;
    setCount(count + 1);
    setEmojis(false);
    onAdd({
      id: crypto.randomUUID(),
      kind,
      x: Math.round(center.x - w / 2 + step),
      y: Math.round(center.y - h / 2 + step),
      w,
      h,
      text,
      color,
    });
  }

  return (
    <div className="relative ml-1 flex items-center border-l border-border pl-1">
      {KINDS.map(({ kind, label, Icon, w, h, color }) => (
        <button
          key={kind}
          type="button"
          className={BUTTON}
          onClick={(e) => add(e.currentTarget, kind, w, h, color)}
          aria-label={`Inserir ${label}`}
          title={label}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
      <button
        type="button"
        className={BUTTON}
        onClick={() => setEmojis((open) => !open)}
        aria-label="Inserir emoji"
        title="Emoji"
        aria-expanded={emojis}
      >
        <Smile className="h-3.5 w-3.5" />
      </button>
      {emojis && (
        <div className="absolute top-full right-0 z-40 mt-2 grid w-56 grid-cols-8 gap-0.5 rounded-lg border border-border bg-surface-1 p-2 shadow-lg">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="rounded text-lg hover:bg-surface-2"
              onClick={(e) =>
                add(e.currentTarget, "emoji", 64, 64, "#ffffff", emoji)
              }
              aria-label={`Inserir ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Elementos soltos e as setas entre eles e os tópicos. */
export function MapItems({
  items,
  connectors = [],
  topics = [],
  origin,
  onChange,
}: {
  items: MindItem[];
  connectors?: MindConnector[];
  /** Caixas dos tópicos, nas coordenadas da camada. */
  topics?: Box[];
  origin: Point;
  onChange: (items: MindItem[], connectors: MindConnector[]) => void;
}): JSX.Element {
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    id: string;
    resize: boolean;
    /** Lado de onde a seta está sendo puxada. */
    connect: Side | null;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    scale: number;
  } | null>(null);

  useEffect(() => {
    const onDown = (event: PointerEvent): void => {
      if (
        event.target instanceof Element &&
        !event.target.closest("[data-map-item]")
      ) {
        setSelected(null);
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);

  function update(id: string, patch: Partial<MindItem>): void {
    onChange(
      items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
      connectors,
    );
  }

  function remove(id: string): void {
    onChange(
      items.filter((i) => i.id !== id),
      connectors.filter((c) => c.from !== id && c.to !== id),
    );
  }

  function disconnect(id: string): void {
    onChange(
      items,
      connectors.filter((c) => c.id !== id),
    );
  }

  function connect(from: string, to: string): void {
    if (connectors.some((c) => c.from === from && c.to === to)) return;
    onChange(items, [...connectors, { id: crypto.randomUUID(), from, to }]);
  }

  function shown(item: MindItem): MindItem {
    if (drag?.id !== item.id || drag.connect) return item;
    if (drag.resize) {
      const w = Math.max(48, Math.round(item.w + drag.dx));
      const h = Math.max(48, Math.round(item.h + drag.dy));
      return { ...item, w, h };
    }
    return {
      ...item,
      x: Math.round(item.x + drag.dx),
      y: Math.round(item.y + drag.dy),
    };
  }

  function onPointerDown(
    event: ReactPointerEvent<HTMLDivElement>,
    id: string,
  ): void {
    if (event.button !== 0) return;
    const target = event.target as Element;
    if (target.closest("textarea, button")) return;
    setSelected(id);
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({
      id,
      resize: Boolean(target.closest("[data-resize]")),
      connect:
        (target.closest<HTMLElement>("[data-connect]")?.dataset.connect as
          Side | undefined) ?? null,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      scale: mapScale(event.currentTarget),
    });
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!drag) return;
    setDrag({
      ...drag,
      dx: (event.clientX - drag.startX) / drag.scale,
      dy: (event.clientY - drag.startY) / drag.scale,
    });
  }

  function onPointerUp(
    event: ReactPointerEvent<HTMLDivElement>,
    item: MindItem,
  ): void {
    if (!drag || drag.id !== item.id) return;
    setDrag(null);
    if (Math.hypot(drag.dx, drag.dy) < 3) return;
    if (drag.connect) {
      const to = targetAt(event.clientX, event.clientY, item.id);
      if (to) connect(item.id, to);
      return;
    }
    const { x, y, w, h } = shown(item);
    update(item.id, { x, y, w, h });
  }

  const boxOf = (item: MindItem): Box => ({
    id: item.id,
    x: origin.x + item.x,
    y: origin.y + item.y,
    w: item.w,
    h: item.h,
  });
  const boxes = new Map(
    [...topics, ...items.map((i) => boxOf(shown(i)))].map((b) => [b.id, b]),
  );
  // Seta em andamento: do lado puxado até o ponteiro.
  const source = drag?.connect ? boxes.get(drag.id) : undefined;
  let preview: string | null = null;
  if (drag?.connect && source) {
    const a = anchor(source, drag.connect);
    preview = `M ${a.x} ${a.y} l ${drag.dx} ${drag.dy}`;
  }

  return (
    <>
      <svg
        className="pointer-events-none absolute top-0 left-0 z-[3] overflow-visible"
        width="1"
        height="1"
      >
        {connectors.map((c) => {
          const from = boxes.get(c.from);
          const to = boxes.get(c.to);
          // Ponta apagada (tópico excluído): a seta some junto.
          if (!from || !to) return null;
          const { line, head, middle } = connectorPath(from, to);
          const active = selected === c.id;
          return (
            <g
              key={c.id}
              data-map-item
              data-kind="seta"
              tabIndex={0}
              role="group"
              aria-label="Seta"
              className={active ? "text-primary" : "text-text-2"}
              // O contorno de foco global vira um retângulo solto; a cor da
              // seta já mostra o foco.
              style={{ outline: "none" }}
              onFocus={() => setSelected(c.id)}
              onPointerDown={(e) => {
                setSelected(c.id);
                e.currentTarget.focus({ preventScroll: true });
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Delete" || event.key === "Backspace") {
                  event.preventDefault();
                  disconnect(c.id);
                }
              }}
            >
              <path
                d={line}
                fill="none"
                stroke="transparent"
                strokeWidth="14"
                className="pointer-events-auto cursor-pointer"
              />
              <path
                d={`${line} ${head}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={active ? 3 : 2}
              />
              {active && (
                <g
                  role="button"
                  aria-label="Excluir seta"
                  className="pointer-events-auto cursor-pointer"
                  onClick={() => disconnect(c.id)}
                >
                  <circle
                    cx={middle.x}
                    cy={middle.y}
                    r="9"
                    className="fill-surface-1"
                    stroke="currentColor"
                  />
                  <path
                    d={`M ${middle.x - 3} ${middle.y - 3} l 6 6 m 0 -6 l -6 6`}
                    stroke="currentColor"
                  />
                </g>
              )}
            </g>
          );
        })}
        {preview && (
          <path
            d={preview}
            fill="none"
            strokeWidth="2"
            strokeDasharray="5 4"
            className="stroke-primary"
          />
        )}
      </svg>
      {items.map((original) => {
        const item = shown(original);
        const active = selected === item.id;
        const emoji = item.kind === "emoji";
        const frame = item.kind === "quadro";
        const dark = ["#ef4444", "#3b82f6", "#475569"].includes(item.color);
        return (
          <div
            key={item.id}
            data-map-item
            data-item-id={item.id}
            data-kind={item.kind}
            tabIndex={0}
            aria-label={`${item.kind} ${item.text}`}
            className={cn(
              "absolute cursor-grab touch-none select-none outline-none",
              active && "ring-2 ring-primary",
            )}
            style={{
              left: origin.x + item.x,
              top: origin.y + item.y,
              width: item.w,
              height: item.h,
              zIndex: frame ? 0 : active ? 5 : 4,
            }}
            onPointerDown={(e) => onPointerDown(e, item.id)}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => onPointerUp(e, original)}
            onPointerCancel={() => setDrag(null)}
            onDoubleClick={() => !emoji && setEditing(item.id)}
            onKeyDown={(event) => {
              if (editing) return;
              // O teclado é do elemento: não pode apagar um tópico junto.
              event.stopPropagation();
              if (event.key === "Delete" || event.key === "Backspace") {
                event.preventDefault();
                remove(item.id);
              }
            }}
          >
            {emoji ? (
              <span
                className="flex h-full w-full items-center justify-center leading-none"
                style={{ fontSize: Math.min(item.w, item.h) * 0.8 }}
              >
                {item.text}
              </span>
            ) : (
              <>
                <span
                  className={cn(
                    "absolute inset-0",
                    item.kind === "postit" && "shadow-md",
                    item.kind === "retangulo" && "rounded-lg",
                    item.kind === "circulo" && "rounded-full",
                    frame && "rounded-xl border-2",
                  )}
                  style={
                    frame
                      ? {
                          borderColor: item.color,
                          background: `color-mix(in oklab, ${item.color} 8%, transparent)`,
                        }
                      : {
                          background: item.color,
                          clipPath:
                            item.kind === "losango"
                              ? "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)"
                              : undefined,
                        }
                  }
                />
                <div
                  className={cn(
                    "relative flex h-full w-full overflow-hidden p-3 text-sm font-medium whitespace-pre-wrap",
                    frame
                      ? "items-start text-text-1"
                      : "items-center justify-center text-center",
                    !frame && (dark ? "text-white" : "text-zinc-900"),
                    item.kind === "losango" && "px-8",
                  )}
                >
                  {editing === item.id ? (
                    <textarea
                      ref={(el) => el?.focus({ preventScroll: true })}
                      defaultValue={item.text}
                      maxLength={2000}
                      aria-label="Texto do elemento"
                      className="h-full w-full resize-none bg-transparent text-center outline-none"
                      onBlur={(e) => {
                        setEditing(null);
                        const text = e.currentTarget.value.trim();
                        if (text !== item.text) update(item.id, { text });
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Escape") e.currentTarget.blur();
                      }}
                    />
                  ) : (
                    item.text || (frame ? "Quadro" : "")
                  )}
                </div>
              </>
            )}
            {active && (
              <>
                {SIDES.map(({ side, className }) => (
                  <span
                    key={side}
                    data-connect={side}
                    title="Puxe para ligar"
                    className={cn(
                      "absolute h-3 w-3 cursor-crosshair rounded-full border-2 border-surface-1 bg-primary",
                      className,
                    )}
                  />
                ))}
                <span
                  data-resize
                  aria-hidden
                  className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-full border-2 border-primary bg-surface-1"
                />
                <div
                  className="absolute bottom-full left-0 mb-7 flex w-max items-center gap-1 rounded-lg border border-border bg-surface-1 p-1 shadow-md"
                  style={{
                    transform: "scale(calc(1 / var(--map-scale, 1)))",
                    transformOrigin: "bottom left",
                  }}
                >
                  {!emoji &&
                    COLORS.map((color, index) => (
                      <button
                        key={color}
                        type="button"
                        className="h-5 w-5 rounded-full border border-border"
                        style={{ background: color }}
                        onClick={() => update(item.id, { color })}
                        aria-label={`Cor ${index + 1}`}
                        aria-pressed={color === item.color}
                      />
                    ))}
                  <button
                    type="button"
                    className="rounded-md p-1 text-text-2 hover:text-error"
                    onClick={() => remove(item.id)}
                    aria-label="Excluir elemento"
                    title="Excluir (Delete)"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
