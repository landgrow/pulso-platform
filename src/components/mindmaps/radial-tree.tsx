"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Link2, Minus, Plus, StickyNote, X } from "lucide-react";
import {
  countDescendants,
  findNode,
  findParent,
  moveNode,
  neighborId,
  safeLink,
  type ArrowKey,
  type DropPosition,
} from "@/lib/mindmaps/tree-ops";
import { InlineText } from "@/components/layout/inline-text";
import { NodeToolbar } from "@/components/mindmaps/node-toolbar";
import {
  NodeDetails,
  type DetailField,
} from "@/components/mindmaps/node-details";
import { cn } from "@/lib/utils";
import {
  layoutMindTree,
  mindEdgePath,
  collectSubtreeIds,
  offsetLaidBranch,
  applyBranchDelta,
  arrowHeadPath,
  type LaidNode,
} from "@/lib/mindmaps/tree-layout";
import type { MindBranchSide, MindMapNode } from "@/types/mindmaps";

const PALETTE = [
  "#3b82f6",
  "#ec4899",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#06b6d4",
  "#ef4444",
  "#f97316",
  "#84cc16",
  "#14b8a6",
  "#7f1d1d",
  "#475569",
];

/** Onde fica o "+" de cada lado em volta do tópico. */
const ADD_HANDLES: { side: MindBranchSide; label: string; at: string }[] = [
  {
    side: "cima",
    label: "acima",
    at: "bottom-full left-1/2 mb-1 -translate-x-1/2",
  },
  {
    side: "baixo",
    label: "abaixo",
    at: "top-full left-1/2 mt-1 -translate-x-1/2",
  },
  {
    side: "esquerda",
    label: "à esquerda",
    at: "right-full top-1/2 mr-2.5 -translate-y-1/2",
  },
  {
    side: "direita",
    label: "à direita",
    at: "left-full top-1/2 ml-2.5 -translate-y-1/2",
  },
];

/** Posição do botão de recolher, na borda por onde o galho segue. */
function toggleAt(side: MindBranchSide | null): string {
  if (side === "cima") return "-top-2 left-1/2 -translate-x-1/2";
  if (side === "baixo") return "-bottom-2 left-1/2 -translate-x-1/2";
  if (side === "esquerda") return "-left-2 top-1/2 -translate-y-1/2";
  return "-right-2 top-1/2 -translate-y-1/2";
}

export function RadialTree({
  tree,
  onChange,
}: {
  tree: MindMapNode;
  onChange: (next: MindMapNode) => void;
}): JSX.Element {
  const layout = useMemo(() => layoutMindTree(tree), [tree]);
  const rootLaid = layout.nodes.find((n) => n.depth === 0);
  const [selectedId, setSelectedId] = useState<string | null>(tree.id);
  const [altHeld, setAltHeld] = useState(false);
  const [nudge, setNudge] = useState<{
    ids: Set<string>;
    dx: number;
    dy: number;
  } | null>(null);
  const dragRef = useRef<{
    id: string;
    ids: Set<string>;
    startX: number;
    startY: number;
    pointerId: number;
    /** Alt só ajusta a posição; sem Alt o galho muda de lugar na árvore. */
    nudge: boolean;
    moved: boolean;
  } | null>(null);
  const [drop, setDrop] = useState<{
    id: string;
    where: DropPosition;
  } | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  // A barra só aparece depois que a pessoa toca num tópico.
  const [barOpen, setBarOpen] = useState(false);
  const [panel, setPanel] = useState<{ id: string; field: DetailField } | null>(
    null,
  );
  const suppressClickRef = useRef(false);
  const pendingEditRef = useRef<string | null>(null);
  // O teclado só age depois que a pessoa mexeu no mapa, para não prender o Tab.
  const keyboardActiveRef = useRef(false);
  // Duas gravações no mesmo evento (renomear + Tab) precisam da árvore mais nova.
  const treeRef = useRef(tree);
  useEffect(() => {
    treeRef.current = tree;
  }, [tree]);

  const display = nudge
    ? offsetLaidBranch(layout, nudge.ids, nudge.dx, nudge.dy)
    : layout;
  const selectedLaid = display.nodes.find((n) => n.id === selectedId);

  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key === "Alt") setAltHeld(event.type === "keydown");
    }
    function onBlur(): void {
      setAltHeld(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  function save(next: MindMapNode): void {
    treeRef.current = next;
    onChange(next);
  }

  function commit(mutator: (root: MindMapNode) => void): void {
    const next = structuredClone(treeRef.current);
    mutator(next);
    save(next);
  }

  function handleAdd(
    parentId: string,
    afterId?: string,
    grow?: MindBranchSide,
  ): void {
    const id = crypto.randomUUID();
    commit((root) => {
      const parent = findNode(root, parentId);
      if (!parent) return;
      parent.collapsed = false;
      const color =
        parent.id === root.id
          ? (PALETTE[parent.children.length % PALETTE.length] ?? "#3B82F6")
          : parent.color;
      const index = parent.children.findIndex((c) => c.id === afterId);
      const child: MindMapNode = {
        id,
        text: "Novo tópico",
        color,
        children: [],
      };
      // Irmão novo sai pelo mesmo lado do tópico de referência.
      const side = grow ?? parent.children[index]?.grow;
      if (side) child.grow = side;
      parent.children.splice(
        index < 0 ? parent.children.length : index + 1,
        0,
        child,
      );
    });
    setSelectedId(id);
    pendingEditRef.current = id;
    keyboardActiveRef.current = true;
  }

  function handleAddSibling(id: string): void {
    const parent = findParent(treeRef.current, id);
    if (!parent) return handleAdd(id);
    // No 1º nível entra no fim: inserir no meio trocaria os ramos de lado.
    const grow = findNode(treeRef.current, id)?.grow;
    const atEnd = parent.id === treeRef.current.id;
    handleAdd(parent.id, atEnd ? undefined : id, grow);
  }

  function handleDelete(id: string): void {
    const parent = findParent(treeRef.current, id);
    if (!parent) return;
    commit((root) => {
      const owner = findNode(root, parent.id);
      if (owner) owner.children = owner.children.filter((c) => c.id !== id);
    });
    setSelectedId(parent.id);
  }

  /** Ícones de nota e link dentro do tópico. */
  function extras(id: string): JSX.Element | null {
    const node = findNode(tree, id);
    const href = node?.link ? safeLink(node.link) : null;
    if (!node?.note && !href) return null;
    return (
      <span className="flex shrink-0 items-center gap-1">
        {node?.note ? (
          <button
            type="button"
            data-mm-control
            title={node.note}
            aria-label="Ver nota"
            onClick={() => {
              setSelectedId(id);
              setPanel({ id, field: "note" });
            }}
          >
            <StickyNote className="h-3 w-3" />
          </button>
        ) : null}
        {href ? (
          <a
            data-mm-control
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            title={href}
            aria-label="Abrir link"
          >
            <Link2 className="h-3 w-3" />
          </a>
        ) : null}
      </span>
    );
  }

  function nodeElement(id: string): HTMLElement | null {
    return (
      hostRef.current?.querySelector<HTMLElement>(`[data-node-id="${id}"]`) ??
      null
    );
  }

  function startEditing(id: string): void {
    nodeElement(id)
      ?.querySelector("[data-inline-text]")
      ?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  }

  // Tópico recém-criado já abre para digitar.
  useEffect(() => {
    const id = pendingEditRef.current;
    if (!id || !nodeElement(id)) return;
    pendingEditRef.current = null;
    startEditing(id);
  });

  function onKeyboard(event: KeyboardEvent): void {
    const target = event.target;
    if (!(target instanceof Element) || event.ctrlKey || event.metaKey) return;
    // Dentro da barra e dos campos dela o teclado é deles.
    if (target.closest("[data-node-bar]")) return;
    const inside = hostRef.current?.contains(target) ?? false;
    if (!keyboardActiveRef.current) {
      // Quem navega só por teclado entra no mapa com Enter sobre um tópico;
      // antes disso o Tab continua passando pela página.
      const id = target.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId;
      if (!inside || !id || event.key !== "Enter") return;
      if (target.closest("input, textarea, [data-mm-control]")) return;
      keyboardActiveRef.current = true;
      setSelectedId(id);
      event.preventDefault();
      return;
    }
    if (!inside && target !== document.body) return;
    if (event.altKey || !selectedId) return;
    if (!findNode(treeRef.current, selectedId)) return;

    if (target.closest("input, textarea")) {
      // Enter e Esc ficam com o campo; Tab grava o texto e cria o filho.
      if (event.key !== "Tab" || event.shiftKey) return;
      event.preventDefault();
      (target as HTMLElement).blur();
      handleAdd(selectedId);
      return;
    }
    if (target.closest("[data-mm-control]")) return;

    if (event.key === "Tab" && !event.shiftKey) handleAdd(selectedId);
    else if (event.key === "Enter") handleAddSibling(selectedId);
    else if (event.key === "F2") startEditing(selectedId);
    else if (event.key === "Delete" || event.key === "Backspace") {
      handleDelete(selectedId);
    } else if (event.key === "Escape") {
      setSelectedId(null);
      keyboardActiveRef.current = false;
      (target as HTMLElement).blur();
    } else if (event.key.startsWith("Arrow")) {
      const next = neighborId(layout, selectedId, event.key as ArrowKey);
      if (next) setSelectedId(next);
      (target as HTMLElement).blur();
    } else return;
    event.preventDefault();
  }

  const keyboardRef = useRef(onKeyboard);
  useEffect(() => {
    keyboardRef.current = onKeyboard;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void =>
      keyboardRef.current(event);
    const onPointerDown = (event: PointerEvent): void => {
      const onMap = Boolean(
        event.target instanceof Element &&
        event.target.closest("[data-map-node], [data-node-bar]"),
      );
      setBarOpen(onMap);
      if (!onMap) setPanel(null);
      keyboardActiveRef.current = Boolean(
        event.target instanceof Element &&
        event.target.closest("[data-map-viewport], [data-map-surface]") &&
        !event.target.closest("[data-map-item]"),
      );
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, []);

  function handleRename(id: string, text: string): void {
    commit((root) => {
      const node = findNode(root, id);
      if (node) node.text = text;
    });
  }

  function hiddenCount(id: string): number {
    const node = findNode(tree, id);
    return node ? countDescendants(node) : 0;
  }

  function paintBranch(id: string, color: string): void {
    commit((root) => {
      const node = findNode(root, id);
      if (!node) return;
      const paint = (item: MindMapNode): void => {
        item.color = color;
        item.children.forEach(paint);
      };
      // Na raiz muda só ela, para não apagar as cores dos ramos.
      if (node === root) node.color = color;
      else paint(node);
    });
  }

  function setDetail(id: string, field: DetailField, value: string): void {
    commit((root) => {
      const node = findNode(root, id);
      if (!node) return;
      if (value) node[field] = value;
      else delete node[field];
    });
  }

  function handleToggle(id: string): void {
    commit((root) => {
      const node = findNode(root, id);
      if (node) node.collapsed = !node.collapsed;
    });
  }

  function worldDelta(
    event: ReactPointerEvent<HTMLDivElement>,
    startX: number,
    startY: number,
  ): { dx: number; dy: number } {
    const host = event.currentTarget.closest("[data-map-viewport]");
    const raw =
      host instanceof HTMLElement
        ? host.style.getPropertyValue("--map-scale")
        : "";
    const scale = Number.parseFloat(raw) || 1;
    return {
      dx: (event.clientX - startX) / scale,
      dy: (event.clientY - startY) / scale,
    };
  }

  function isNodeControl(target: EventTarget | null): boolean {
    return Boolean(
      target instanceof Element && target.closest("[data-mm-control]"),
    );
  }

  function onNodePointerDown(
    event: ReactPointerEvent<HTMLDivElement>,
    node: LaidNode,
  ): void {
    if (event.button !== 0) return;
    suppressClickRef.current = false;
    if (isNodeControl(event.target)) return;
    if (
      event.target instanceof Element &&
      event.target.closest("input, textarea")
    ) {
      return;
    }
    setSelectedId(node.id);
    if (!event.altKey && node.depth === 0) return;
    if (event.altKey) {
      event.preventDefault();
      event.stopPropagation();
    }
    dragRef.current = {
      id: node.id,
      ids: new Set(collectSubtreeIds(tree, node.id)),
      startX: event.clientX,
      startY: event.clientY,
      pointerId: event.pointerId,
      nudge: event.altKey,
      moved: false,
    };
  }

  function onNodeClickCapture(event: ReactMouseEvent<HTMLDivElement>): void {
    if (!event.altKey && !suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  /** Sobre qual tópico o ponteiro está, e se é antes, dentro ou depois dele. */
  function dropAt(
    x: number,
    y: number,
    dragged: ReadonlySet<string>,
  ): { id: string; where: DropPosition } | null {
    for (const element of document.elementsFromPoint(x, y)) {
      const host = element.closest<HTMLElement>("[data-node-id]");
      const id = host?.dataset.nodeId;
      if (!host || !id || dragged.has(id)) continue;
      const rect = host.getBoundingClientRect();
      const part = (y - rect.top) / rect.height;
      if (id === tree.id) return { id, where: "child" };
      return {
        id,
        where: part < 0.3 ? "before" : part > 0.7 ? "after" : "child",
      };
    }
    return null;
  }

  function onNodePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.buttons === 0) {
      dragRef.current = null;
      return;
    }
    const { dx, dy } = worldDelta(event, drag.startX, drag.startY);
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setNudge({ ids: drag.ids, dx, dy });
    if (!drag.nudge) {
      setDrop(dropAt(event.clientX, event.clientY, drag.ids));
    }
  }

  function onNodePointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setNudge(null);
    setDrop(null);
    if (!drag.moved) return;
    suppressClickRef.current = true;
    if (event.type === "pointercancel") return;
    // Soltou sobre outro tópico: vira filho/irmão. No vazio: fica onde parou.
    const target = drag.nudge
      ? null
      : dropAt(event.clientX, event.clientY, drag.ids);
    if (target) {
      const next = moveNode(treeRef.current, drag.id, target.id, target.where);
      if (next !== treeRef.current) save(next);
      return;
    }
    const { dx, dy } = worldDelta(event, drag.startX, drag.startY);
    commit((root) => applyBranchDelta(root, drag.id, dx, dy));
  }

  return (
    <div
      ref={hostRef}
      className={cn("relative", altHeld && "cursor-grab")}
      style={{ width: display.width, height: display.height, minHeight: 320 }}
    >
      <svg
        className="absolute inset-0 overflow-visible pointer-events-none"
        width={display.width}
        height={display.height}
        aria-hidden
      >
        {display.edges.map((edge) => (
          <path
            key={`${edge.fromId}-${edge.toId}`}
            d={mindEdgePath(edge, tree.line)}
            fill="none"
            stroke={edge.color}
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeDasharray={tree.dashed ? "7 6" : undefined}
            opacity={0.7}
          />
        ))}
        {tree.arrow &&
          display.edges.map((edge) => (
            <path
              key={`seta-${edge.fromId}-${edge.toId}`}
              d={arrowHeadPath(edge, tree.line)}
              fill="none"
              stroke={edge.color}
              strokeWidth={2.25}
              strokeLinecap="round"
            />
          ))}
        {[
          // Um ponto em cada saída de linha, seja qual for o lado.
          ...new Map(
            display.edges.map((e) => [`${e.fromId}:${e.x1}:${e.y1}`, e]),
          ),
        ].map(([key, e]) => (
          <circle
            key={key}
            cx={e.x1}
            cy={e.y1}
            r={4}
            fill="var(--surface-1, #fff)"
            stroke={e.color}
            strokeWidth={2}
          />
        ))}
      </svg>

      {display.nodes.map((n) => {
        const selected = selectedId === n.id;
        const source = findNode(tree, n.id);
        const shape = source?.shape ?? (n.depth >= 2 ? "linha" : "arredondada");
        const leaf = shape === "linha";
        const outline = !leaf && Boolean(source?.outline);
        const filled = !leaf && !outline;
        const fill = n.color || "#27272a";
        return (
          <div
            key={n.id}
            data-map-node
            data-node-id={n.id}
            aria-current={selected ? "true" : undefined}
            data-depth={n.depth}
            data-side={n.side}
            className={cn(
              "group/node absolute max-w-[220px]",
              altHeld && "cursor-grab",
              nudge?.ids.has(n.id) && "cursor-grabbing opacity-70",
              drop?.id === n.id &&
                drop.where === "child" &&
                "rounded-lg outline-2 outline-dashed outline-primary",
              drop?.id === n.id &&
                drop.where === "before" &&
                "border-t-2 border-primary",
              drop?.id === n.id &&
                drop.where === "after" &&
                "border-b-2 border-primary",
            )}
            style={{
              left: n.x,
              top: n.y,
              transform: "translateY(-50%)",
              zIndex: selected ? 3 : n.depth === 0 ? 2 : 1,
              ["--node-color" as string]: fill,
            }}
            onPointerDownCapture={(e) => onNodePointerDown(e, n)}
            onPointerMove={onNodePointerMove}
            onPointerLeave={(e) => {
              // Arraste rápido sai do tópico antes do 1º movimento medido.
              if (dragRef.current?.pointerId === e.pointerId && e.buttons) {
                e.currentTarget.setPointerCapture(e.pointerId);
              }
            }}
            onPointerUp={onNodePointerUp}
            onPointerCancel={onNodePointerUp}
            onClickCapture={onNodeClickCapture}
          >
            <div
              className={cn(
                "relative flex min-w-10 items-center justify-center gap-1 font-semibold leading-[1.3] outline-none transition-[box-shadow] duration-100",
                !leaf &&
                  "shadow-[0_1px_3px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)]",
                !leaf && (n.depth === 0 ? "px-[18px] py-2.5" : "px-3.5 py-2"),
                n.depth === 0
                  ? "text-[14px]"
                  : n.depth === 1
                    ? "text-[12.5px]"
                    : "text-[13px]",
                shape === "arredondada" &&
                  (n.depth === 0 ? "rounded-xl" : "rounded-[9px]"),
                shape === "quadrada" && "rounded-none",
                shape === "pilula" && "rounded-full",
                filled && "text-white",
                outline && "border-2 bg-surface-1 text-text-1",
                leaf && "rounded-md px-0.5 py-1 hover:bg-surface-2",
                selected &&
                  !leaf &&
                  "shadow-[0_0_0_3px_var(--surface-1),0_0_0_5px_var(--node-color)]",
                selected && leaf && "bg-surface-2",
              )}
              // Mesmo tamanho usado pelo layout, para a linha encostar certo.
              style={{
                minWidth: n.w,
                minHeight: n.h,
                ...(leaf ? { color: fill } : {}),
                ...(filled ? { background: fill } : {}),
                ...(outline ? { borderColor: fill } : {}),
              }}
            >
              <InlineText
                wrap
                editOnDoubleClick
                value={n.text}
                onCommit={(text) => handleRename(n.id, text)}
                className={cn(
                  "block max-w-full text-left font-semibold leading-[1.3]",
                  n.depth === 0
                    ? "text-[14px]"
                    : n.depth === 1
                      ? "text-[12.5px]"
                      : "text-[13px]",
                  filled && "text-white",
                )}
                inputClassName={cn(
                  "h-7 w-full min-w-[7rem] text-sm font-semibold",
                  filled && "border-white/20 bg-white/15 text-white",
                )}
              />
              {extras(n.id)}
              {n.hasChildren && (
                <button
                  type="button"
                  data-mm-control
                  className={cn(
                    "absolute flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-[var(--bg)] px-0.5 text-[9px] font-bold leading-none text-white",
                    toggleAt(n.dir),
                  )}
                  style={{ background: fill }}
                  onClick={() => handleToggle(n.id)}
                  aria-label={
                    n.collapsed
                      ? `Expandir (${hiddenCount(n.id)} ocultos)`
                      : "Recolher"
                  }
                >
                  {n.collapsed ? (
                    hiddenCount(n.id)
                  ) : (
                    <Minus className="h-2.5 w-2.5" />
                  )}
                </button>
              )}
            </div>
            <div
              className={cn(
                "opacity-0 transition-opacity duration-100",
                "group-hover/node:opacity-100 group-focus-within/node:opacity-100",
                selected && "opacity-100",
              )}
            >
              {ADD_HANDLES.map(({ side, label, at }) => (
                <button
                  key={side}
                  type="button"
                  data-mm-control
                  className={cn(
                    "absolute flex h-[18px] w-[18px] items-center justify-center rounded-full border border-border bg-surface-1 text-text-2 shadow-sm hover:bg-surface-2 hover:text-text-1",
                    at,
                  )}
                  onClick={() => handleAdd(n.id, undefined, side)}
                  aria-label={`Adicionar tópico ${label}`}
                >
                  <Plus className="h-3 w-3" />
                </button>
              ))}
              {n.depth > 0 && (
                <button
                  type="button"
                  data-mm-control
                  className="absolute -top-2.5 -right-2.5 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-surface-1 text-text-2 shadow-sm hover:text-error"
                  onClick={() => handleDelete(n.id)}
                  aria-label="Excluir"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
          </div>
        );
      })}

      {barOpen && selectedLaid && !nudge && (
        <div
          data-node-bar
          className="absolute z-10"
          style={{
            left: selectedLaid.x,
            top: selectedLaid.y - 48,
            // Mesmo tamanho na tela em qualquer zoom, sempre acima do tópico.
            transform: "translateY(-100%) scale(calc(1 / var(--map-scale, 1)))",
            transformOrigin: "bottom left",
          }}
        >
          <NodeToolbar
            open={panel?.id === selectedLaid.id ? panel.field : null}
            onToggle={(field) =>
              setPanel((current) =>
                current?.id === selectedLaid.id && current.field === field
                  ? null
                  : { id: selectedLaid.id, field },
              )
            }
            colors={PALETTE}
            color={selectedLaid.color}
            line={tree.line ?? "curva"}
            direction={tree.direction ?? "ambos"}
            shape={
              findNode(tree, selectedLaid.id)?.shape ??
              (selectedLaid.depth >= 2 ? "linha" : "arredondada")
            }
            outline={Boolean(findNode(tree, selectedLaid.id)?.outline)}
            dashed={Boolean(tree.dashed)}
            arrow={Boolean(tree.arrow)}
            onShape={(shape) =>
              commit((root) => {
                const node = findNode(root, selectedLaid.id);
                if (node) node.shape = shape;
              })
            }
            onOutline={() =>
              commit((root) => {
                const node = findNode(root, selectedLaid.id);
                if (node) node.outline = !node.outline;
              })
            }
            onDashed={() =>
              commit((root) => {
                root.dashed = !root.dashed;
              })
            }
            onArrow={() =>
              commit((root) => {
                root.arrow = !root.arrow;
              })
            }
            onColor={(color) => paintBranch(selectedLaid.id, color)}
            onLine={(line) =>
              commit((root) => {
                root.line = line;
              })
            }
            onDirection={(direction) =>
              commit((root) => {
                root.direction = direction;
                // Posições arrastadas à mão não valem no novo desenho.
                const reset = (node: MindMapNode): void => {
                  delete node.pos;
                  delete node.offset;
                  // Ramos abertos para cima ou para baixo continuam lá.
                  if (node.grow === "direita" || node.grow === "esquerda") {
                    delete node.grow;
                  }
                  node.children.forEach(reset);
                };
                reset(root);
              })
            }
          />
        </div>
      )}

      {/* O campo abre abaixo do tópico, para não empurrar a barra para fora. */}
      {barOpen && selectedLaid && !nudge && panel?.id === selectedLaid.id && (
        <div
          data-node-bar
          className="absolute z-10"
          style={{
            left: selectedLaid.x,
            top: selectedLaid.y + 48,
            transform: "scale(calc(1 / var(--map-scale, 1)))",
            transformOrigin: "top left",
          }}
        >
          <NodeDetails
            key={`${panel.id}-${panel.field}`}
            field={panel.field}
            value={findNode(tree, panel.id)?.[panel.field] ?? ""}
            onSave={(value) => setDetail(panel.id, panel.field, value)}
            onClose={() => setPanel(null)}
          />
        </div>
      )}

      {display.nodes.length === 1 && rootLaid && (
        <p
          className="absolute max-w-[240px] rounded-md border border-dashed border-border bg-surface-1 px-3 py-2 text-[12px] leading-5 text-text-2"
          style={{ left: rootLaid.x, top: rootLaid.y + 56 }}
        >
          Clique em um + para ramificar para qualquer lado.
        </p>
      )}
    </div>
  );
}
