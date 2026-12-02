"use client";

import { CardIA } from "@/components/boards/card-ia";
import { CardFeed } from "@/components/boards/card-feed";
import { RegrasAutomacao } from "@/components/atividades/regras-automacao";
import { CardChecklists } from "@/components/boards/card-checklists";
import { SubtarefasTabela } from "@/components/boards/subtarefas-tabela";
import { CardRelacionados } from "@/components/boards/card-relacionados";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import { toast } from "sonner";
import {
  MessageSquare,
  ListChecks,
  X,
  Calendar,
  Link2,
  Flag,
  UserRound,
  CircleDot,
  Tag,
  Paperclip,
  Plus,
  Loader2,
  Zap,
  Type,
  Hash,
  SquareCheck,
  Mail,
  Phone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MenuSelect } from "@/components/ui/menu-select";
import { Badge } from "@/components/ui/badge";
import { TaskModal } from "@/components/ui/task-modal";
import { FadeSwap } from "@/components/ui/fade-swap";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { parse5h2wNotes } from "@/lib/worksmart/cascade";
import {
  createCard,
  listCardAssignees,
  updateCard,
  deleteCard,
  moveCard,
  addComentario,
  updateCardCustomValue,
  convertCardToClient,
} from "@/app/actions/boards";
import {
  deleteCardFile,
  getCardFileUrl,
  linkDriveFileToCard,
  openOrgDriveFolder,
  uploadCardFile,
} from "@/app/actions/drive";
import {
  PRIORIDADE_LABELS,
  type Board,
  type BoardCard,
  type BoardColumn,
  type BoardProperty,
  type CustomValue,
} from "@/types/boards";
import { formatDate, cn, getInitials, isOverdue } from "@/lib/utils";
import { SETOR_COLORS } from "@/lib/constants";
import {
  applyFilters,
  getCardColorOverride,
  groupCards,
  sortCards,
} from "@/lib/board-view";
import { useQueryParams } from "@/hooks/use-query-params";
import { BoardTableView } from "@/components/boards/board-table-view";
import { BoardPanelView } from "@/components/boards/board-panel-view";
import { BoardSettingsPanel } from "@/components/boards/board-settings-panel";
import { BoardFilterBar } from "@/components/boards/board-filter-bar";
import { PropertyField } from "@/components/boards/property-field";
import { BoardExportButton } from "@/components/boards/board-export-button";
import { PeoplePicker } from "@/components/boards/people-picker";
import { CommentBox } from "@/components/boards/comment-box";
import {
  isShownBoardProperty,
  personGivenName,
  type CardPerson,
} from "@/lib/boards/card-people";

type BoardView = "board" | "table" | "panel";
const VIEW_TABS: { key: BoardView; label: string }[] = [
  { key: "board", label: "Quadro" },
  { key: "table", label: "Tabela" },
  { key: "panel", label: "Painel" },
];

const PRIORIDADE_BADGE_CLASS: Record<string, string> = {
  alta: "bg-error/10 text-error",
  media: "bg-warning/10 text-warning",
  baixa: "bg-surface-2 text-text-2",
};

function DraggableCard({
  card,
  boardCards,
  subcards,
  colorOverride,
  onOpen,
}: {
  card: BoardCard;
  boardCards: BoardCard[];
  subcards: BoardCard[];
  colorOverride?: string | null;
  onOpen: (card: BoardCard) => void;
}): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: card.id });
  const style: CSSProperties = {
    ...(transform
      ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
      : {}),
    ...(colorOverride ? { borderLeft: `3px solid ${colorOverride}` } : {}),
  };

  const minhasSubs = subcards.filter((c) => c.parent_card_id === card.id);
  const subTotal = minhasSubs.length || card.subtarefas.length;
  const doneCount = minhasSubs.length
    ? minhasSubs.filter((c) => c.concluida_em).length
    : card.subtarefas.filter((s) => s.done).length;
  const overdue = isOverdue(card.prazo);
  const setorColor = card.setor ? SETOR_COLORS[card.setor] : undefined;
  const blockingCard = card.bloqueada_por
    ? boardCards.find((c) => c.id === card.bloqueada_por)
    : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={() => onOpen(card)}
      className={cardClassName(isDragging)}
    >
      <p className="text-sm font-medium leading-snug">{card.titulo}</p>
      <div className="flex items-center gap-1.5 flex-wrap">
        <span
          className={cn(
            "inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide",
            PRIORIDADE_BADGE_CLASS[card.prioridade],
          )}
        >
          {PRIORIDADE_LABELS[card.prioridade]}
        </span>
        {card.setor && (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-surface-2 text-text-2">
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0"
              style={{ background: setorColor ?? "var(--text-faint)" }}
            />
            {card.setor}
          </span>
        )}
        {card.related_org_name && (
          <Badge variant="outline">{card.related_org_name}</Badge>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
        <div className="flex items-center gap-3 flex-wrap text-[11px] text-text-2">
          {card.prazo && (
            <span
              className={cn(
                "inline-flex items-center gap-1",
                overdue && "text-error font-medium",
              )}
            >
              <Calendar className="h-3 w-3 opacity-70" />
              {formatDate(card.prazo)}
            </span>
          )}
          {subTotal > 0 && (
            <span className="inline-flex items-center gap-1">
              <ListChecks className="h-3 w-3 opacity-70" />
              {doneCount}/{subTotal}
            </span>
          )}
          {card.comentarios.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3 w-3 opacity-70" />
              {card.comentarios.length}
            </span>
          )}
          {blockingCard && (
            <span className="inline-flex items-center gap-1 text-warning">
              <Link2 className="h-3 w-3" />
              {blockingCard.titulo}
            </span>
          )}
        </div>
        {(card.responsaveis ?? []).length > 0 ? (
          <div className="flex -space-x-1.5">
            {(card.responsaveis ?? []).slice(0, 3).map((person) => (
              <span
                key={person.userId}
                className="h-6 w-6 rounded-full bg-primary text-white text-[10px] font-semibold shrink-0 flex items-center justify-center border-2 border-surface-1"
                title={person.name}
              >
                {getInitials(person.name)}
              </span>
            ))}
          </div>
        ) : card.responsavel_nome ? (
          <span
            className="h-6 w-6 rounded-full bg-primary text-white text-[10px] font-semibold shrink-0 flex items-center justify-center border-2 border-surface-1"
            title={card.responsavel_nome}
          >
            {getInitials(card.responsavel_nome)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function cardClassName(isDragging: boolean): string {
  return [
    "rounded-lg border border-border bg-surface-1 p-3 space-y-2 cursor-pointer select-none",
    "hover:border-text-2/40 transition-colors",
    isDragging ? "opacity-40" : "",
  ].join(" ");
}

function DroppableColumn({
  columnId,
  children,
}: {
  columnId: string;
  children: ReactNode;
}): JSX.Element {
  const { setNodeRef, isOver } = useDroppable({ id: columnId });
  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col gap-2 min-h-[80px] rounded-lg p-1 transition-colors ${isOver ? "bg-primary/5" : ""}`}
    >
      {children}
    </div>
  );
}

/** Conteúdo de um kanban aberto — abas Quadro/Tabela/Painel, configurações e o card sheet. Não sabe nada sobre a lista de kanbans (isso é do useBoardList/painel lateral do chamador). */
export function BoardContent({
  board,
  onChanged,
  updateBoardOptimistic,
  isStaff = false,
}: {
  board: Board;
  onChanged: () => void;
  updateBoardOptimistic?: (updater: (b: Board) => Board) => void;
  isStaff?: boolean;
}): JSX.Element {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  // Link direto (notificação): /admin/atividades?card=ID abre o cartão.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("card");
    if (!id) return;
    if ([...board.cards, ...board.subcards].some((c) => c.id === id)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedCardId(id);
    }
    // só no primeiro carregamento do quadro
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Tarefa recém-criada pelo "+ Nova tarefa": abre já com o título selecionado.
  const [freshCardId, setFreshCardId] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  // Aba Quadro/Tabela/Painel fica na URL (sem empilhar histórico): voltar de
  // outra página reabre na mesma aba.
  const query = useQueryParams();
  const abaParam = query.get("aba");
  const view: BoardView =
    abaParam === "tabela" ? "table" : abaParam === "painel" ? "panel" : "board";
  function setView(next: BoardView): void {
    query.update(
      { aba: next === "table" ? "tabela" : next === "panel" ? "painel" : null },
      "replace",
    );
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  // Coluna nova entra sempre no fim da linha (overflow-x-auto) — sem isso ela
  // fica "invisível" fora da área visível e parece que o botão não fez nada.
  const columnRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const knownColumnIdsRef = useRef<Set<string>>(
    new Set(board.columns.map((c) => c.id)),
  );
  useEffect(() => {
    const currentIds = board.columns.map((c) => c.id);
    const newIds = currentIds.filter(
      (id) => !knownColumnIdsRef.current.has(id),
    );
    knownColumnIdsRef.current = new Set(currentIds);
    const lastNewId = newIds[newIds.length - 1];
    if (lastNewId) {
      columnRefs.current[lastNewId]?.scrollIntoView({
        behavior: "smooth",
        inline: "end",
        block: "nearest",
      });
    }
  }, [board.columns]);

  const groupBy = board.view_config.groupBy;
  const visibleCards = sortCards(
    applyFilters(board.cards, board.view_config.filters, board),
    board.view_config.sort,
    board,
  );
  const groups = groupCards(visibleCards, groupBy, board);
  const tableAndPanelBoard: Board = { ...board, cards: visibleCards };
  const selectedCard = selectedCardId
    ? (board.cards.find((c) => c.id === selectedCardId) ??
      board.subcards.find((c) => c.id === selectedCardId) ??
      null)
    : null;

  const newCardLabel = board.module === "crm" ? "Novo card" : "Nova tarefa";

  async function handleAddCard(columnId: string): Promise<void> {
    setAddingTo(columnId);
    const result = await createCard({
      boardId: board.id,
      columnId,
      titulo: newCardLabel,
    });
    setAddingTo(null);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    // O modal abre assim que a lista recarregada trouxer a tarefa nova.
    setFreshCardId(result.data.id);
    setSelectedCardId(result.data.id);
    onChanged();
  }

  function closeCard(): void {
    setSelectedCardId(null);
    setFreshCardId(null);
  }

  async function handleDragEnd(event: DragEndEvent): Promise<void> {
    const { active, over } = event;
    if (!over) return;
    const card = board.cards.find((c) => c.id === active.id);
    if (!card) return;
    const groupKey = String(over.id);

    if (groupBy === "status") {
      if (card.column_id === groupKey) return;
      const newPosition = board.cards.filter(
        (c) => c.column_id === groupKey,
      ).length;
      updateBoardOptimistic?.((prev) => ({
        ...prev,
        cards: prev.cards.map((c) =>
          c.id === card.id
            ? { ...c, column_id: groupKey, position: newPosition }
            : c,
        ),
      }));
      const result = await moveCard({
        cardId: card.id,
        columnId: groupKey,
        position: newPosition,
      });
      if (!result.success) toast.error(result.error);
      onChanged();
      return;
    }

    const patch: Record<string, unknown> = {};
    if (groupBy === "prioridade") {
      if (card.prioridade === groupKey) return;
      patch.prioridade = groupKey;
    } else if (groupBy === "responsavel") {
      const current = card.responsavel_id ?? "__none__";
      if (current === groupKey) return;
      patch.responsavelId = groupKey === "__none__" ? null : groupKey;
    } else if (groupBy === "setor") {
      const current = card.setor ?? "__none__";
      if (current === groupKey) return;
      patch.setor = groupKey === "__none__" ? null : groupKey;
    }

    const result = await updateCard({ cardId: card.id, ...patch });
    if (!result.success) toast.error(result.error);
    onChanged();
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <span
          className="h-7 w-7 rounded-md flex items-center justify-center text-sm shrink-0"
          style={{ background: board.color }}
        >
          {board.icon}
        </span>
        <h2 className="text-base font-semibold truncate">{board.name}</h2>
      </div>

      <div className="flex items-center gap-1 mb-4 border-b border-border">
        {VIEW_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setView(tab.key)}
            className={cn(
              "px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors",
              view === tab.key
                ? "border-primary text-primary"
                : "border-transparent text-text-2 hover:text-text-1",
            )}
          >
            {tab.label}
          </button>
        ))}
        <div className="ml-auto pb-2 flex items-center gap-2">
          <BoardExportButton boardId={board.id} />
          <BoardSettingsPanel board={board} onChanged={onChanged} />
        </div>
      </div>

      <div className="mb-4">
        <BoardFilterBar board={board} onChanged={onChanged} />
      </div>

      <FadeSwap swapKey={view}>
        {view === "table" && (
          <BoardTableView
            board={tableAndPanelBoard}
            onOpenCard={(card) => setSelectedCardId(card.id)}
            onChanged={onChanged}
          />
        )}
        {view === "panel" && <BoardPanelView board={tableAndPanelBoard} />}

        {view === "board" && (
          <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
            <div className="flex gap-4 overflow-x-auto pb-2">
              {groups.map((group) => (
                <div
                  key={group.key}
                  ref={(el) => {
                    columnRefs.current[group.key] = el;
                  }}
                  className="w-72 shrink-0"
                >
                  <div className="flex items-center gap-2 mb-2 px-1">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ background: group.color }}
                    />
                    <span className="text-sm font-semibold">{group.label}</span>
                    <span className="text-xs text-text-2">
                      {group.cards.length}
                    </span>
                  </div>
                  <DroppableColumn columnId={group.key}>
                    {group.cards.map((card) => (
                      <DraggableCard
                        key={card.id}
                        card={card}
                        boardCards={board.cards}
                        subcards={board.subcards}
                        colorOverride={getCardColorOverride(
                          card,
                          board.view_config.colorRules,
                        )}
                        onOpen={(card) => setSelectedCardId(card.id)}
                      />
                    ))}
                  </DroppableColumn>
                  {groupBy === "status" && (
                    <button
                      type="button"
                      onClick={() => void handleAddCard(group.key)}
                      disabled={addingTo !== null}
                      className="mt-2 flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1 disabled:cursor-wait"
                    >
                      {addingTo === group.key ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      {newCardLabel}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </DndContext>
        )}
      </FadeSwap>

      <TaskModal open={!!selectedCard} onClose={closeCard}>
        {selectedCard && (
          <CardDetail
            key={selectedCard.id}
            card={selectedCard}
            autoFocusTitle={selectedCard.id === freshCardId}
            columns={board.columns}
            properties={board.properties}
            module={board.module}
            orgId={board.org_id}
            onChanged={onChanged}
            onClose={closeCard}
            isStaff={isStaff}
            candidatos={[...board.cards, ...board.subcards].map((c) => ({
              id: c.id,
              titulo: c.titulo,
            }))}
            boardId={board.id}
            subcards={board.subcards}
            parentCard={
              selectedCard.parent_card_id
                ? (board.cards.find(
                    (c) => c.id === selectedCard.parent_card_id,
                  ) ?? null)
                : null
            }
            onOpenCard={(id) => setSelectedCardId(id)}
          />
        )}
      </TaskModal>
    </div>
  );
}

/** Ícone do campo personalizado pelo tipo, como no ClickUp. */
function iconeDoCampo(
  tipo: BoardProperty["type"],
): ComponentType<{ className?: string }> {
  switch (tipo) {
    case "text":
      return Type;
    case "number":
      return Hash;
    case "date":
      return Calendar;
    case "select":
      return CircleDot;
    case "multiselect":
      return Tag;
    case "checkbox":
      return SquareCheck;
    case "url":
      return Link2;
    case "email":
      return Mail;
    case "phone":
      return Phone;
    default:
      return ListChecks;
  }
}

const GHOST_FIELD =
  "h-8 border-0 bg-transparent px-1 text-text-1 shadow-none focus-visible:ring-1";

function PropertyRow({
  icon: Icon,
  label,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="flex min-h-9 items-center gap-2.5">
      <Icon className="h-4 w-4 shrink-0 text-text-2" />
      <span className="w-[7.25rem] shrink-0 text-sm text-text-2">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function CardDetail({
  card,
  columns,
  properties,
  module,
  orgId,
  onChanged,
  onClose,
  isStaff = false,
  autoFocusTitle = false,
  candidatos = [],
  boardId,
  subcards = [],
  parentCard = null,
  onOpenCard,
}: {
  card: BoardCard;
  columns: BoardColumn[];
  properties: BoardProperty[];
  module: Board["module"];
  orgId: string;
  onChanged: () => void;
  onClose: () => void;
  /** A pasta é no Drive da Land Grow — cliente não tem acesso. */
  isStaff?: boolean;
  /** Tarefa acabou de ser criada: foca e seleciona o título para nomear. */
  autoFocusTitle?: boolean;
  /** Outras atividades do quadro, para vincular dependências. */
  candidatos?: { id: string; titulo: string }[];
  boardId: string;
  /** Todas as subtarefas do quadro; a tela filtra as deste cartão. */
  subcards?: BoardCard[];
  /** Cartão principal, quando este é uma subtarefa. */
  parentCard?: BoardCard | null;
  onOpenCard: (id: string) => void;
}): JSX.Element {
  const [titulo, setTitulo] = useState(card.titulo);
  const [columnId, setColumnId] = useState(card.column_id);
  const [prioridade, setPrioridade] = useState(card.prioridade);
  const [responsavelIds, setResponsavelIds] = useState<string[]>(
    (card.responsaveis ?? []).map((person) => person.userId),
  );
  const [setor, setSetor] = useState(card.setor ?? "");
  const [prazo, setPrazo] = useState(card.prazo ?? "");
  const [observacoes, setObservacoes] = useState(card.observacoes ?? "");
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentSending, setCommentSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [automatizando, setAutomatizando] = useState(false);
  const [iaAberta, setIaAberta] = useState(false);
  const [team, setTeam] = useState<CardPerson[]>([]);
  const [convertEmail, setConvertEmail] = useState("");
  const [converting, setConverting] = useState(false);
  const [driveLink, setDriveLink] = useState("");
  const [fileBusy, setFileBusy] = useState(false);
  const [confirmNode, confirm] = useConfirm();

  useEffect(() => {
    void listCardAssignees(orgId).then((result) => {
      if (result.success) {
        setTeam(
          result.data.map((t) => ({
            userId: t.userId,
            name: t.name,
            kind: t.kind,
          })),
        );
      }
    });
  }, [orgId]);

  async function save(patch: Record<string, unknown>): Promise<void> {
    setSaving(true);
    const result = await updateCard({ cardId: card.id, ...patch });
    setSaving(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    onChanged();
  }

  async function saveCustom(
    propertyKey: string,
    value: CustomValue,
  ): Promise<void> {
    const result = await updateCardCustomValue({
      cardId: card.id,
      propertyKey,
      value,
    });
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    onChanged();
  }

  async function handleStatusChange(nextColumnId: string): Promise<void> {
    if (nextColumnId === columnId) return;
    setColumnId(nextColumnId);
    const result = await moveCard({
      cardId: card.id,
      columnId: nextColumnId,
      position: 0,
    });
    if (!result.success) {
      setColumnId(card.column_id);
      toast.error(result.error);
      return;
    }
    onChanged();
  }

  async function handleConvert(): Promise<void> {
    const ownerEmail = convertEmail.trim();
    if (!ownerEmail) return;
    setConverting(true);
    const result = await convertCardToClient({ cardId: card.id, ownerEmail });
    setConverting(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Cliente criado e vinculado ao card.");
    onChanged();
  }

  async function handleDeleteCard(): Promise<void> {
    const ok = await confirm({
      title: "Excluir esta tarefa?",
      description:
        "A tarefa, as subtarefas e os comentários somem para todo mundo. Não dá para desfazer.",
      confirmLabel: "Excluir tarefa",
    });
    if (!ok) return;
    const result = await deleteCard(card.id);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    onChanged();
    onClose();
  }

  const visibleProperties = properties.filter((p) => isShownBoardProperty(p));
  const fiveH2W = parse5h2wNotes(observacoes);

  return (
    <div className="flex h-full min-h-0 flex-1">
      {confirmNode}
      <div className="min-w-0 flex-1 overflow-y-auto px-7 py-6 pr-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-text-2">
            {card.parent_card_id ? "Subtarefa" : "Tarefa"}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAutomatizando((v) => !v)}
            aria-expanded={automatizando}
          >
            <Zap className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Automatizar
          </Button>
        </div>
        {automatizando ? (
          <div className="rounded-lg border border-border bg-surface-1 p-3">
            <RegrasAutomacao
              boardId={boardId}
              columns={columns}
              team={team.map((person) => ({
                userId: person.userId,
                fullName: person.name,
                email: "",
              }))}
            />
          </div>
        ) : null}
        {parentCard ? (
          <button
            type="button"
            onClick={() => onOpenCard(parentCard.id)}
            className="text-xs text-text-2 hover:text-foreground"
          >
            Subtarefa de{" "}
            <span className="font-medium">{parentCard.titulo}</span>
          </button>
        ) : null}
        <div>
          <h2 className="sr-only">{titulo || "Tarefa"}</h2>
          <Input
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            onBlur={() =>
              titulo.trim() &&
              titulo !== card.titulo &&
              void save({ titulo: titulo.trim() })
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            autoFocus={autoFocusTitle}
            onFocus={(e) => {
              if (autoFocusTitle) e.currentTarget.select();
            }}
            className="h-auto border-0 bg-transparent px-0 text-[1.65rem] font-semibold leading-tight shadow-none focus-visible:ring-0"
            placeholder="Título da tarefa"
          />
        </div>

        {module === "crm" && (
          <div className="rounded-lg border border-border bg-surface-1 p-3 space-y-2">
            {card.related_org_id ? (
              <p className="text-sm text-success flex items-center gap-1.5">
                Convertido em cliente
                {card.related_org_name ? `: ${card.related_org_name}` : ""}
              </p>
            ) : (
              <>
                <p className="text-xs text-text-2 font-medium">
                  Converter em cliente
                </p>
                <div className="flex gap-1.5">
                  <Input
                    type="email"
                    placeholder="Email do responsável"
                    className="h-8 text-sm"
                    value={convertEmail}
                    onChange={(e) => setConvertEmail(e.target.value)}
                    disabled={converting}
                  />
                  <Button
                    size="sm"
                    onClick={() => void handleConvert()}
                    disabled={converting || !convertEmail.trim()}
                  >
                    {converting ? "Criando..." : "Converter"}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
          <PropertyRow icon={CircleDot} label="Status">
            <MenuSelect
              value={columnId}
              onChange={(next) => void handleStatusChange(next)}
              disabled={saving}
              aria-label="Status"
              options={columns.map((col) => ({
                value: col.id,
                label: col.label,
              }))}
            />
          </PropertyRow>
          <PropertyRow icon={UserRound} label="Responsáveis">
            <PeoplePicker
              people={team}
              selectedIds={responsavelIds}
              disabled={saving}
              onChange={(ids) => {
                setResponsavelIds(ids);
                void save({ responsavelIds: ids });
              }}
            />
          </PropertyRow>
          <PropertyRow icon={Calendar} label="Vencimento">
            <Input
              type="date"
              value={prazo}
              onChange={(e) => setPrazo(e.target.value)}
              onBlur={() => void save({ prazo: prazo || null })}
              disabled={saving}
              className={GHOST_FIELD}
            />
          </PropertyRow>
          <PropertyRow icon={Flag} label="Prioridade">
            <MenuSelect
              value={prioridade}
              onChange={(v) => {
                const next = v as typeof prioridade;
                setPrioridade(next);
                void save({ prioridade: next });
              }}
              disabled={saving}
              aria-label="Prioridade"
              options={(
                Object.keys(
                  PRIORIDADE_LABELS,
                ) as (keyof typeof PRIORIDADE_LABELS)[]
              ).map((p) => ({
                value: p,
                label: PRIORIDADE_LABELS[p],
              }))}
            />
          </PropertyRow>
          <PropertyRow icon={Tag} label="Setor">
            <MenuSelect
              value={setor}
              onChange={(v) => {
                setSetor(v);
                void save({ setor: v || null });
              }}
              disabled={saving}
              aria-label="Setor"
              placeholder="Vazio"
              options={[
                { value: "", label: "Vazio" },
                ...Object.keys(SETOR_COLORS).map((s) => ({
                  value: s,
                  label: s,
                })),
              ]}
            />
          </PropertyRow>
          {card.related_org_name && (
            <PropertyRow icon={Link2} label="Cliente">
              <p className="px-1 text-sm">{card.related_org_name}</p>
            </PropertyRow>
          )}
        </div>

        {fiveH2W.length > 0 ? (
          <div className="rounded-lg border border-border bg-surface-1 p-4 space-y-3">
            <p className="text-sm font-medium text-text-1">Percurso 5H2W</p>
            <dl className="space-y-2">
              {fiveH2W.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-[6.5rem_1fr] gap-3 text-sm"
                >
                  <dt className="text-text-2">{row.label}</dt>
                  <dd className="text-text-1">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        <div className="border-t border-border pt-4 space-y-2">
          <p className="text-xs font-medium text-text-2">Descrição</p>
          <textarea
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            onBlur={() => void save({ observacoes: observacoes || null })}
            rows={5}
            className="w-full resize-none rounded-md border border-border bg-surface-1 px-3 py-2 text-sm leading-relaxed text-text-1 outline-none placeholder:text-text-2 focus-visible:ring-1 focus-visible:ring-ring"
            placeholder="Adicione uma descrição"
            disabled={saving}
          />
        </div>

        {visibleProperties.length > 0 && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-text-1">Campos</p>
            <div className="space-y-2">
              {visibleProperties.map((prop) => (
                <PropertyRow
                  key={prop.id}
                  icon={iconeDoCampo(prop.type)}
                  label={prop.label}
                >
                  <PropertyField
                    property={prop}
                    value={card.custom_values[prop.key] ?? null}
                    onSave={(value) => void saveCustom(prop.key, value)}
                  />
                </PropertyRow>
              ))}
            </div>
          </div>
        )}

        {card.parent_card_id ? null : (
          <SubtarefasTabela
            boardId={boardId}
            parent={card}
            subtarefas={subcards.filter((c) => c.parent_card_id === card.id)}
            columns={columns}
            team={team.map((person) => ({
              userId: person.userId,
              name: personGivenName(person),
            }))}
            onOpen={(sub) => onOpenCard(sub.id)}
            onChanged={onChanged}
          />
        )}

        <CardChecklists
          key={card.id}
          cardId={card.id}
          checklists={card.checklists}
          onChanged={onChanged}
        />

        <CardRelacionados
          cardId={card.id}
          candidatos={candidatos}
          onChanged={onChanged}
        />

        <div className="space-y-2">
          <p className="text-sm font-medium text-text-1">Arquivos</p>
          {(card.arquivos ?? []).map((file) => (
            <div key={file.id} className="flex items-center gap-2 text-sm">
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-text-2" />
              {file.web_view_link.startsWith("storage://") ? (
                <button
                  type="button"
                  onClick={() => {
                    void getCardFileUrl(file.id).then((result) => {
                      if (!result.success) toast.error(result.error);
                      else
                        window.open(
                          result.data.url,
                          "_blank",
                          "noopener,noreferrer",
                        );
                    });
                  }}
                  className="min-w-0 flex-1 truncate text-left text-primary hover:underline"
                >
                  {file.name}
                </button>
              ) : (
                <a
                  href={file.web_view_link}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-primary hover:underline"
                >
                  {file.name}
                </a>
              )}
              <button
                type="button"
                aria-label="Remover arquivo"
                onClick={() => {
                  void confirm({
                    title: `Remover "${file.name}" desta tarefa?`,
                    description: file.web_view_link.startsWith("storage://")
                      ? "O arquivo some desta tarefa para todo mundo. Não dá para desfazer."
                      : "O link sai da tarefa para todo mundo. O arquivo continua no Google Drive.",
                    confirmLabel: "Remover arquivo",
                  }).then((ok) => {
                    if (!ok) return;
                    void deleteCardFile(file.id).then((result) => {
                      if (!result.success) toast.error(result.error);
                      else onChanged();
                    });
                  });
                }}
              >
                <X className="h-3.5 w-3.5 text-text-2 hover:text-error" />
              </button>
            </div>
          ))}
          <Input
            placeholder="Colar link do Drive"
            className="h-8 text-sm"
            value={driveLink}
            onChange={(e) => setDriveLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !driveLink.trim()) return;
              e.preventDefault();
              setFileBusy(true);
              void linkDriveFileToCard({
                cardId: card.id,
                url: driveLink.trim(),
              }).then((result) => {
                setFileBusy(false);
                if (!result.success) toast.error(result.error);
                else {
                  setDriveLink("");
                  onChanged();
                }
              });
            }}
            disabled={fileBusy}
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-primary hover:underline cursor-pointer">
              Enviar arquivo
              <input
                type="file"
                className="sr-only"
                disabled={fileBusy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  const data = new FormData();
                  data.set("cardId", card.id);
                  data.set("file", file);
                  setFileBusy(true);
                  void uploadCardFile(data).then((result) => {
                    setFileBusy(false);
                    if (!result.success) toast.error(result.error);
                    else onChanged();
                  });
                }}
              />
            </label>
            {isStaff ? (
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => {
                  void openOrgDriveFolder(orgId).then((result) => {
                    if (!result.success) toast.error(result.error);
                    else window.open(result.data.url, "_blank", "noreferrer");
                  });
                }}
              >
                Abrir pasta do cliente
              </button>
            ) : null}
          </div>
        </div>

        <div className="pt-2">
          <button
            onClick={() => void handleDeleteCard()}
            className="text-sm text-error hover:underline"
          >
            Excluir tarefa
          </button>
        </div>
      </div>

      <aside className="flex w-[20.5rem] shrink-0 flex-col border-l border-border bg-surface-1/40">
        <p className="border-b border-border px-4 py-3 pr-12 text-sm font-medium text-text-1">
          Atividade
        </p>
        {iaAberta ? (
          <CardIA
            cardId={card.id}
            onFechar={() => setIaAberta(false)}
            onPostar={async (texto) => {
              const result = await addComentario({ cardId: card.id, texto });
              if (!result.success) toast.error(result.error);
              else onChanged();
            }}
          />
        ) : null}
        <CardFeed
          cardId={card.id}
          comentarios={card.comentarios}
          people={team}
          versao={[
            columnId,
            prioridade,
            prazo,
            responsavelIds.join(","),
            titulo,
            card.comentarios.length,
          ].join("|")}
          onOpenCard={onOpenCard}
        />
        <CommentBox
          people={team}
          candidatos={candidatos.filter((c) => c.id !== card.id)}
          sending={commentSending}
          error={commentError}
          anexando={fileBusy}
          iaAberta={iaAberta}
          onToggleIA={() => setIaAberta((v) => !v)}
          onAttach={async (file) => {
            const data = new FormData();
            data.set("cardId", card.id);
            data.set("file", file);
            setFileBusy(true);
            const result = await uploadCardFile(data);
            setFileBusy(false);
            if (!result.success) {
              toast.error(result.error);
              return null;
            }
            onChanged();
            return file.name;
          }}
          onSend={async (texto, mentions) => {
            setCommentError(null);
            setCommentSending(true);
            const result = await addComentario({
              cardId: card.id,
              texto,
              mentions,
            });
            setCommentSending(false);
            if (!result.success) {
              setCommentError(result.error);
              toast.error(result.error);
              return;
            }
            onChanged();
          }}
        />
      </aside>
    </div>
  );
}
