"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Calendar,
  Upload,
  Zap,
  Lock,
  Loader2,
  Plus,
  Target,
  Workflow,
} from "lucide-react";
import { useBoardList } from "@/hooks/use-board-list";
import { useQueryParams } from "@/hooks/use-query-params";
import { BoardContent } from "@/components/boards/board-content";
import { AtividadesDashboard } from "@/components/atividades/atividades-dashboard";
import { MeetingsPanel } from "@/components/atividades/meetings-panel";
import { ImportPanel } from "@/components/atividades/import-panel";
import { AutomationsPanel } from "@/components/atividades/automations-panel";
import { FluxosPanel } from "@/components/atividades/fluxos-panel";
import { WorksmartPanel } from "@/components/atividades/worksmart-panel";
import { FadeSwap } from "@/components/ui/fade-swap";
import { cn } from "@/lib/utils";
import { CollapsibleSubnav } from "@/components/layout/nav-collapse";
import { BoardListRow } from "@/components/layout/list-secondary-panel";

type Nav =
  | { kind: "dashboard" }
  | { kind: "worksmart" }
  | { kind: "meetings" }
  | { kind: "import" }
  | { kind: "board"; boardId: string }
  | { kind: "automations" }
  | { kind: "fluxos" };

type View = Exclude<Nav["kind"], "board">;
const VIEWS: readonly View[] = [
  "dashboard",
  "worksmart",
  "meetings",
  "import",
  "automations",
  "fluxos",
];

/** Shell de Atividades: WorkSmart (objetivo → SMART → KR → 5H2W) + Plano de Ação. Sem BIN por enquanto. */
export function AtividadesShell({
  orgId,
  variant = "staff",
  showWorksmart = true,
}: {
  orgId: string;
  variant?: "staff" | "client";
  /** Objetivos e Reuniões no submenu — falso quando têm item próprio no menu lateral. */
  showWorksmart?: boolean;
}): JSX.Element {
  // A tela aberta (lista, Dashboard, Importar…) mora na URL: o "Voltar" do
  // navegador devolve a tela anterior, e voltar de outra página não reinicia
  // na primeira lista.
  const query = useQueryParams();
  const vistaParam = query.get("vista");
  const listaParam = query.get("lista");
  const [initialList] = useState(listaParam);

  const {
    boards,
    activeBoardId,
    board,
    loading,
    openBoard,
    handleNewBoard,
    handleDeleteBoard,
    handleRenameBoard,
    refreshCurrentBoard,
    updateBoardOptimistic,
  } = useBoardList(orgId, "atividades", initialList);

  const view = VIEWS.find((v) => v === vistaParam) ?? null;
  const listaValid =
    listaParam !== null &&
    (boards.length === 0 || boards.some((b) => b.id === listaParam));
  const nav: Nav =
    view && (showWorksmart || (view !== "worksmart" && view !== "meetings"))
      ? { kind: view }
      : listaValid && listaParam
        ? { kind: "board", boardId: listaParam }
        : showWorksmart
          ? { kind: "worksmart" }
          : activeBoardId || loading
            ? { kind: "board", boardId: activeBoardId ?? "" }
            : { kind: "dashboard" };

  // "Voltar"/"Avançar" trocam a lista na URL: abre a que a URL pede.
  useEffect(() => {
    if (nav.kind !== "board" || !nav.boardId || !activeBoardId) return;
    if (nav.boardId !== activeBoardId) void openBoard(nav.boardId);
  }, [nav.kind, nav.kind === "board" ? nav.boardId : "", activeBoardId]); // eslint-disable-line react-hooks/exhaustive-deps

  function selectBoard(id: string): void {
    query.update({ vista: null, lista: id });
    void openBoard(id);
  }

  function selectView(next: View): void {
    query.update({ vista: next, lista: null });
  }

  async function newBoard(): Promise<void> {
    const id = await handleNewBoard();
    if (id) query.update({ vista: null, lista: id });
  }

  async function removeBoard(id: string): Promise<void> {
    const next = await handleDeleteBoard(id);
    if (next) query.update({ vista: null, lista: next }, "replace");
  }

  return (
    <div className="flex w-full min-w-0 items-stretch">
      <h1 className="sr-only">Atividades</h1>
      <CollapsibleSubnav storageKey="pulso-nav-atividades">
        <aside className="flex h-full min-h-[calc(100vh-9rem)] flex-col border-r border-border bg-surface-1">
          <div className="flex-1 overflow-y-auto p-2">
            {showWorksmart ? (
              <>
                <p className="px-2 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-2">
                  WorkSmart
                </p>
                <nav className="space-y-0.5">
                  <NavButton
                    icon={<Target className="h-4 w-4" />}
                    label="Objetivos"
                    active={nav.kind === "worksmart"}
                    onClick={() => selectView("worksmart")}
                  />
                  <NavButton
                    icon={<Calendar className="h-4 w-4" />}
                    label="Reuniões"
                    active={nav.kind === "meetings"}
                    onClick={() => selectView("meetings")}
                  />
                </nav>

                <div className="h-px bg-border my-2" />
              </>
            ) : null}
            <p className="px-2 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-2">
              Plano de Ação
            </p>
            <nav className="space-y-0.5">
              {boards.map((b) => {
                const canDelete =
                  boards.filter((x) => x.kind !== "admin_only").length > 1 &&
                  b.kind !== "admin_only" &&
                  nav.kind === "board" &&
                  nav.boardId === b.id;
                return (
                  <BoardListRow
                    key={b.id}
                    name={b.name}
                    active={nav.kind === "board" && nav.boardId === b.id}
                    onSelect={() => selectBoard(b.id)}
                    onRename={(next) => handleRenameBoard(b.id, next)}
                    {...(canDelete
                      ? { onDelete: () => void removeBoard(b.id) }
                      : {})}
                    marker={
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] leading-none"
                        style={{ background: b.color }}
                      >
                        {b.icon}
                      </span>
                    }
                  />
                );
              })}
            </nav>
            <button
              onClick={() => void newBoard()}
              className="w-full mt-1 flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-text-2 hover:bg-surface-2 hover:text-text-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova lista
            </button>

            <div className="h-px bg-border my-2" />
            <nav className="space-y-0.5">
              <NavButton
                icon={<LayoutDashboard className="h-4 w-4" />}
                label="Dashboard"
                active={nav.kind === "dashboard"}
                onClick={() => selectView("dashboard")}
              />
              <NavButton
                icon={<Upload className="h-4 w-4" />}
                label="Importar Dados"
                active={nav.kind === "import"}
                onClick={() => selectView("import")}
              />
              {variant === "staff" ? (
                <>
                  <NavButton
                    icon={<Zap className="h-4 w-4" />}
                    label="Automações"
                    active={nav.kind === "automations"}
                    onClick={() => selectView("automations")}
                  />
                  <NavButton
                    icon={<Workflow className="h-4 w-4" />}
                    label="Fluxos de trabalho"
                    active={nav.kind === "fluxos"}
                    onClick={() => selectView("fluxos")}
                  />
                  <Link
                    href="/admin/equipe"
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-text-2 hover:bg-surface-2 hover:text-text-1"
                  >
                    <Lock className="h-4 w-4 shrink-0" />
                    <span>Permissões</span>
                  </Link>
                </>
              ) : null}
            </nav>
          </div>
        </aside>
      </CollapsibleSubnav>

      <div className="min-w-0 w-full flex-1 pl-3 sm:pl-4">
        <FadeSwap
          swapKey={nav.kind === "board" ? `board:${nav.boardId}` : nav.kind}
        >
          {nav.kind === "dashboard" && <AtividadesDashboard orgId={orgId} />}
          {nav.kind === "worksmart" && (
            <WorksmartPanel orgId={orgId} onOpenBoard={selectBoard} />
          )}
          {nav.kind === "meetings" && <MeetingsPanel orgId={orgId} />}
          {nav.kind === "import" && <ImportPanel boards={boards} />}
          {nav.kind === "automations" && variant === "staff" && (
            <AutomationsPanel boards={boards} />
          )}
          {nav.kind === "fluxos" && variant === "staff" && (
            <FluxosPanel boards={boards} />
          )}
          {nav.kind === "board" &&
            (loading ? (
              <div className="flex items-center justify-center py-16 text-text-2">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                Carregando board...
              </div>
            ) : board ? (
              <BoardContent
                isStaff={variant === "staff"}
                board={board}
                onChanged={() => void refreshCurrentBoard()}
                updateBoardOptimistic={updateBoardOptimistic}
              />
            ) : (
              <p className="text-sm text-text-2">
                Não foi possível carregar o board.
              </p>
            ))}
        </FadeSwap>
      </div>
    </div>
  );
}

function NavButton({
  icon,
  label,
  active,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-left",
        active
          ? "bg-primary/10 text-primary font-medium"
          : "text-text-2 hover:bg-surface-2 hover:text-text-1",
      )}
    >
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}
