"use server";

import { z } from "zod";
import { randomBytes, randomUUID, timingSafeEqual } from "crypto";
import { revalidatePath } from "next/cache";
import type { User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorizeOrg, type OrgAccess } from "@/lib/auth/org-access";
import {
  canBeAssignee,
  listOrgAssignees,
  type Assignee,
} from "@/lib/boards/assignees";
import {
  CARD_ASSIGNEES_KEY,
  mergeCardAssignees,
  parseStoredAssignees,
} from "@/lib/boards/card-people";
import {
  BUILTIN_FIELDS,
  type Board,
  type BoardAutomation,
  type BoardCard,
  type CardFile,
  type Comentario,
  type CustomValue,
  type FieldConfig,
  type PropertyType,
  type Subtarefa,
} from "@/types/boards";
import { normalizeViewConfig, type BoardViewConfig } from "@/types/board-view";
import { createClientAccount } from "@/app/actions/admin";
import {
  dispatchCardEvent,
  loadCardEventContext,
  notifyClientCardChange,
} from "@/lib/notify/dispatch";
import { criarNotificacoes } from "@/lib/notify/inbox";
import { lerChecklists, type Checklist } from "@/lib/boards/checklists";
import { acharPessoa, lerItensDeAcao } from "@/lib/boards/itens-de-acao";
import { agendamentoVence, variaveisDoWebhook } from "@/lib/fluxos/agenda";
import {
  lerAcoes,
  lerGatilho,
  lerPrioridadeDoModelo,
  PROFUNDIDADE_MAXIMA,
  regrasQueDisparam,
  type Acao,
  type EventoCard,
  type Regra,
} from "@/lib/boards/regras";
import { resolveLlm, textoDoModelo } from "@/lib/inteligencia/llm";
import {
  acionadorDoFluxo,
  aprovar,
  estadoInicial,
  executarFluxo,
  interpolar,
  lerFluxo,
  retomarAposEspera,
  validarFluxo,
  type EstadoDaExecucao,
  type Executores,
  type Fluxo,
  type StatusDaExecucao,
} from "@/lib/fluxos/engine";
import {
  textoDaAtividade,
  type AtividadeCard,
  type AtividadeTipo,
} from "@/lib/boards/atividades";
import {
  contextoDoCard,
  contextoDoQuadro,
  INSTRUCAO_DA_IA,
  montarPrompt,
  type ResumoDeCard,
} from "@/lib/boards/ia-contexto";
import {
  agruparVinculos,
  COLUNA_CONCLUIDO,
  criaCicloDeBloqueio,
  normalizarPedido,
  vinculoDuplicado,
  type Vinculo,
  type VinculoDoCard,
  type VinculosResposta,
  type VinculoTipo,
} from "@/lib/boards/vinculos";
import {
  notificacaoDeAtribuicao,
  notificacoesDeMencao,
} from "@/lib/notify/inbox-core";
import {
  CRM_DEFAULT_COLUMNS,
  PLANO_DE_ACAO_COLUMNS,
  URGENCIA_PROPERTY,
  boardHasColumnLabel,
  defaultAtividadesFieldConfig,
} from "@/lib/boards/plano-de-acao-template";

type Result<T> = { success: true; data: T } | { success: false; error: string };
type AdminClient = Awaited<ReturnType<typeof createAdminClient>>;

const BUILTIN_FIELD_KEYS = BUILTIN_FIELDS.map((f) => f.key);

const orgIdSchema = z.object({
  orgId: z.string().guid("Organização inválida"),
});

const createBoardSchema = z.object({
  orgId: z.string().guid(),
  name: z.string().min(1, "Nome é obrigatório"),
  module: z.enum(["atividades", "crm"]).default("atividades"),
});

const listBoardsSchema = z.object({
  orgId: z.string().guid(),
  module: z.enum(["atividades", "crm"]).default("atividades"),
});

const renameBoardSchema = z.object({
  boardId: z.string().guid(),
  name: z.string().min(1, "Nome é obrigatório"),
});

const updateBoardAppearanceSchema = z.object({
  boardId: z.string().guid(),
  icon: z.string().min(1).optional(),
  color: z.string().min(1).optional(),
});

const DEFAULT_COLUMNS = CRM_DEFAULT_COLUMNS;

const createCardSchema = z.object({
  boardId: z.string().guid(),
  columnId: z.string().guid(),
  titulo: z.string().min(1, "Título é obrigatório"),
  observacoes: z.string().nullable().optional(),
  sourceMeetingId: z.string().guid().optional(),
  sourceChecklistItemId: z.string().guid().optional(),
  /** Cria o cartão como subtarefa deste cartão (um nível só). */
  parentCardId: z.string().guid().optional(),
  prioridade: z.enum(["alta", "media", "baixa"]).optional(),
  prazo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

const updateCardSchema = z.object({
  cardId: z.string().guid(),
  titulo: z.string().min(1).optional(),
  prioridade: z.enum(["alta", "media", "baixa"]).optional(),
  responsavelId: z.string().guid().nullable().optional(),
  responsavelIds: z.array(z.string().guid()).optional(),
  setor: z.string().nullable().optional(),
  prazo: z.string().nullable().optional(),
  dataInicial: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  relatedOrgId: z.string().guid().nullable().optional(),
  observacoes: z.string().nullable().optional(),
});

const moveCardSchema = z.object({
  cardId: z.string().guid(),
  columnId: z.string().guid(),
  position: z.number().int().min(0),
});

const createColumnSchema = z.object({
  boardId: z.string().guid(),
  label: z.string().min(1, "Nome da coluna é obrigatório"),
  color: z.string().default("#94A3B8"),
});

const dataSubtarefa = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()])
  .optional();

const toggleSubtarefaSchema = z.object({
  cardId: z.string().guid(),
  subtarefaId: z.string().optional(),
  texto: z.string().optional(),
  removeId: z.string().optional(),
  assigneeId: z.union([z.string().guid(), z.null()]).optional(),
  /** Campos da subtarefa: ao criar, vão junto; com subtarefaId, atualizam. */
  campos: z
    .object({
      texto: z.string().trim().min(1).max(300).optional(),
      prazo: dataSubtarefa,
      dataInicial: dataSubtarefa,
      prioridade: z
        .union([z.enum(["alta", "media", "baixa"]), z.null()])
        .optional(),
    })
    .optional(),
});

function camposDaSubtarefa(
  campos: z.infer<typeof toggleSubtarefaSchema>["campos"],
): Partial<Subtarefa> {
  const saida: Partial<Subtarefa> = {};
  if (!campos) return saida;
  if (campos.texto !== undefined) saida.texto = campos.texto;
  if (campos.prazo !== undefined) saida.prazo = campos.prazo;
  if (campos.dataInicial !== undefined) saida.data_inicial = campos.dataInicial;
  if (campos.prioridade !== undefined) saida.prioridade = campos.prioridade;
  return saida;
}

const addComentarioSchema = z.object({
  cardId: z.string().guid(),
  texto: z.string().min(1, "Comentário não pode ser vazio"),
  mentions: z.array(z.string().guid()).optional(),
});

const createPropertySchema = z.object({
  boardId: z.string().guid(),
  label: z.string().min(1, "Nome é obrigatório"),
  type: z.enum([
    "text",
    "number",
    "date",
    "select",
    "multiselect",
    "checkbox",
    "url",
    "email",
    "phone",
  ]),
  options: z.array(z.string()).optional(),
});

const updatePropertySchema = z.object({
  propertyId: z.string().guid(),
  label: z.string().min(1).optional(),
  visible: z.boolean().optional(),
});

const renameColumnSchema = z.object({
  columnId: z.string().guid(),
  label: z.string().min(1, "Nome é obrigatório"),
});

const reorderColumnsSchema = z.object({
  boardId: z.string().guid(),
  orderedIds: z.array(z.string().guid()).min(1),
});

const createAutomationSchema = z.object({
  boardId: z.string().guid(),
  columnId: z.string().guid(),
  setPrioridade: z.enum(["alta", "media", "baixa"]).nullable().optional(),
  setResponsavelId: z.string().guid().nullable().optional(),
});

const bulkCreateCardsSchema = z.object({
  boardId: z.string().guid(),
  columnId: z.string().guid(),
  titles: z.array(z.string().min(1)).min(1),
});

const updateCardCustomValueSchema = z.object({
  cardId: z.string().guid(),
  propertyKey: z.string().min(1),
  value: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.null(),
  ]),
});

const updateFieldVisibilitySchema = z.object({
  boardId: z.string().guid(),
  fieldKey: z.string().min(1),
  visible: z.boolean(),
});

const reorderFieldsSchema = z.object({
  boardId: z.string().guid(),
  order: z
    .array(
      z.object({ kind: z.enum(["builtin", "custom"]), key: z.string().min(1) }),
    )
    .min(1),
});

const idSchema = z.string().guid();

const toggleAutomationSchema = z.object({
  automationId: z.string().guid(),
  ativo: z.boolean(),
});

const convertCardToClientSchema = z.object({
  cardId: z.string().guid(),
  ownerEmail: z.string().email("Email inválido"),
});

const updateViewConfigSchema = z.object({
  boardId: z.string().guid(),
  patch: z.object({
    filters: z.array(z.any()).optional(),
    sort: z.array(z.any()).optional(),
    groupBy: z.string().optional(),
    colorRules: z.array(z.any()).optional(),
  }),
});

const BOARD_SELECT = `
  id, org_id, name, module, kind, icon, color, field_config, view_config,
  board_columns ( id, label, color, position ),
  board_properties ( id, key, label, type, options, position, visible ),
  board_cards (
    id, column_id, titulo, prioridade, setor, prazo, observacoes,
    subtarefas, comentarios, bloqueada_por, position, custom_values,
    responsavel_id, related_org_id,
    responsavel:profiles!board_cards_responsavel_id_fkey ( full_name ),
    related_org:organizations!board_cards_related_org_id_fkey ( name ),
    card_files ( id, name, mime_type, web_view_link, uploaded_by, created_at )
  )
`;

/** Com as colunas da migration 0058 (subtarefas como cartões, checklists). */
const BOARD_SELECT_V2 = BOARD_SELECT.replace(
  "responsavel_id, related_org_id,",
  "responsavel_id, related_org_id,\n    parent_card_id, checklists, data_inicial, concluida_em, created_at,",
);

const BOARD_SELECT_NO_FILES = BOARD_SELECT.replace(
  ",\n    card_files ( id, name, mime_type, web_view_link, uploaded_by, created_at )",
  "",
);

interface RawBoardRow {
  id: string;
  org_id: string;
  name: string;
  module: "atividades" | "crm";
  kind: "standard" | "admin_only";
  icon: string;
  color: string;
  field_config: FieldConfig | null;
  view_config: Partial<BoardViewConfig> | null;
  board_columns: {
    id: string;
    label: string;
    color: string;
    position: number;
  }[];
  board_properties: Array<{
    id: string;
    key: string;
    label: string;
    type: PropertyType;
    options: string[];
    position: number;
    visible: boolean;
  }>;
  board_cards: Array<{
    id: string;
    column_id: string;
    titulo: string;
    prioridade: "alta" | "media" | "baixa";
    setor: string | null;
    prazo: string | null;
    observacoes: string | null;
    subtarefas: Subtarefa[];
    comentarios: Comentario[];
    bloqueada_por: string | null;
    position: number;
    custom_values: Record<string, CustomValue>;
    responsavel_id: string | null;
    related_org_id: string | null;
    responsavel: { full_name: string | null } | null;
    related_org: { name: string } | null;
    card_files?: CardFile[];
    parent_card_id?: string | null;
    checklists?: unknown;
    data_inicial?: string | null;
    concluida_em?: string | null;
    created_at?: string | null;
  }>;
}

function separarSubtarefas(todos: BoardCard[]): {
  cards: BoardCard[];
  subcards: BoardCard[];
} {
  return {
    cards: todos.filter((c) => !c.parent_card_id),
    subcards: todos.filter((c) => c.parent_card_id),
  };
}

function mapBoard(row: RawBoardRow): Board {
  return {
    id: row.id,
    org_id: row.org_id,
    name: row.name,
    module: row.module,
    kind: row.kind ?? "standard",
    icon: row.icon,
    color: row.color,
    columns: [...row.board_columns].sort((a, b) => a.position - b.position),
    properties: [...(row.board_properties ?? [])].sort(
      (a, b) => a.position - b.position,
    ),
    field_config: row.field_config ?? {},
    view_config: normalizeViewConfig(row.view_config),
    ...separarSubtarefas(
      [...row.board_cards]
        .sort((a, b) => a.position - b.position)
        .map((c): BoardCard => ({
          id: c.id,
          column_id: c.column_id,
          titulo: c.titulo,
          prioridade: c.prioridade,
          responsavel_id: c.responsavel_id,
          responsavel_nome: c.responsavel?.full_name ?? null,
          responsaveis: mergeCardAssignees(
            c.responsavel_id
              ? {
                  userId: c.responsavel_id,
                  name: c.responsavel?.full_name ?? "—",
                }
              : null,
            parseStoredAssignees((c.custom_values ?? {})[CARD_ASSIGNEES_KEY]),
          ),
          setor: c.setor,
          prazo: c.prazo,
          related_org_id: c.related_org_id,
          related_org_name: c.related_org?.name ?? null,
          observacoes: c.observacoes,
          subtarefas: c.subtarefas ?? [],
          comentarios: c.comentarios ?? [],
          arquivos: c.card_files ?? [],
          bloqueada_por: c.bloqueada_por,
          position: c.position,
          custom_values: c.custom_values ?? {},
          parent_card_id: c.parent_card_id ?? null,
          checklists: lerChecklists(c.checklists),
          data_inicial: c.data_inicial ?? null,
          concluida_em: c.concluida_em ?? null,
          created_at: c.created_at ?? null,
        })),
    ),
  };
}

// ─── Autorização ─────────────────────────────────────────────────────────────

interface BoardRef {
  id: string;
  org_id: string;
  kind: "standard" | "admin_only";
  module: "atividades" | "crm";
}

type BoardAuth =
  | { ok: true; admin: AdminClient; access: OrgAccess; board: BoardRef }
  | { ok: false; error: string };

const BOARD_NOT_FOUND = "Lista não encontrada";
const STAFF_ONLY = "Acesso restrito à equipe Land Grow";

/** Mesma regra do can_access_board: admin_only é só do platform_admin (consultor e cliente nunca veem). */
function canSeeAdminOnly(access: OrgAccess): boolean {
  return access.platformRole === "platform_admin";
}

function actorName(user: User): string {
  return (user.user_metadata?.full_name as string | undefined) ?? "Cliente";
}

/** Resolve a org dona do board (via admin) e autoriza o usuário nela. */
async function authorizeBoard(
  boardId: string,
  opts: { write?: boolean } = {},
): Promise<BoardAuth> {
  const admin = await createAdminClient();
  // "*" porque bancos sem a 0021 não têm a coluna kind.
  const { data } = await admin
    .from("boards")
    .select("*")
    .eq("id", boardId)
    .maybeSingle();
  const row = data as {
    id: string;
    org_id: string;
    kind?: string | null;
    module: "atividades" | "crm";
  } | null;
  if (!row?.org_id) return { ok: false, error: BOARD_NOT_FOUND };

  const auth = await authorizeOrg(row.org_id, opts);
  if (!auth.ok) return auth;

  const board: BoardRef = {
    id: row.id,
    org_id: row.org_id,
    kind: row.kind === "admin_only" ? "admin_only" : "standard",
    module: row.module,
  };
  if (board.kind === "admin_only" && !canSeeAdminOnly(auth.access)) {
    return { ok: false, error: BOARD_NOT_FOUND };
  }
  return { ok: true, admin, access: auth.access, board };
}

/** Acha o board_id de uma linha filha (card/coluna/propriedade/automação) e autoriza pelo board. */
async function authorizeBoardChild(
  table:
    "board_cards" | "board_columns" | "board_properties" | "board_automations",
  id: string,
  notFound: string,
  opts: { write?: boolean } = {},
): Promise<BoardAuth> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from(table)
    .select("board_id")
    .eq("id", id)
    .maybeSingle();
  const boardId = (data as { board_id: string | null } | null)?.board_id;
  if (!boardId) return { ok: false, error: notFound };
  const auth = await authorizeBoard(boardId, opts);
  if (!auth.ok && auth.error === BOARD_NOT_FOUND) {
    return { ok: false, error: notFound };
  }
  return auth;
}

function authorizeCardById(
  cardId: string,
  opts: { write?: boolean } = {},
): Promise<BoardAuth> {
  return authorizeBoardChild(
    "board_cards",
    cardId,
    "Card não encontrado",
    opts,
  );
}

async function columnBelongsToBoard(
  admin: AdminClient,
  columnId: string,
  boardId: string,
): Promise<boolean> {
  const { data } = await admin
    .from("board_columns")
    .select("id")
    .eq("id", columnId)
    .eq("board_id", boardId)
    .maybeSingle();
  return Boolean(data);
}

/** Port do RPC get_or_create_default_board para o client admin (o RPC depende de auth.uid()). */
async function getOrCreateDefaultBoardId(
  admin: AdminClient,
  orgId: string,
  userId: string,
): Promise<{ id: string } | { error: string }> {
  const { data: existing, error: findError } = await admin
    .from("boards")
    .select("id")
    .eq("org_id", orgId)
    .eq("module", "atividades")
    .eq("kind", "standard")
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (findError) return { error: findError.message };

  let boardId = (existing as { id: string } | null)?.id ?? null;
  if (!boardId) {
    const { data: created, error: createError } = await admin
      .from("boards")
      .insert({
        org_id: orgId,
        name: "Plano de Ação",
        module: "atividades",
        kind: "standard",
        created_by: userId,
        field_config: defaultAtividadesFieldConfig(),
      })
      .select("id")
      .single();
    if (createError || !created) {
      return { error: createError?.message ?? "Erro ao carregar board" };
    }
    boardId = created.id as string;

    const { error: colError } = await admin.from("board_columns").insert(
      PLANO_DE_ACAO_COLUMNS.map((c, i) => ({
        board_id: boardId,
        label: c.label,
        color: c.color,
        position: i,
      })),
    );
    if (colError) return { error: colError.message };

    await admin.from("board_properties").insert({
      board_id: boardId,
      key: URGENCIA_PROPERTY.key,
      label: URGENCIA_PROPERTY.label,
      type: URGENCIA_PROPERTY.type,
      options: URGENCIA_PROPERTY.options,
      position: 0,
      visible: true,
    });
  }

  const { data: org } = await admin
    .from("organizations")
    .select("is_internal")
    .eq("id", orgId)
    .maybeSingle();
  if ((org as { is_internal: boolean | null } | null)?.is_internal) {
    const { data: adminBoard } = await admin
      .from("boards")
      .select("id")
      .eq("org_id", orgId)
      .eq("kind", "admin_only")
      .eq("module", "atividades")
      .limit(1)
      .maybeSingle();
    if (!adminBoard) {
      const { data: createdAdmin } = await admin
        .from("boards")
        .insert({
          org_id: orgId,
          name: "Tarefas administrativas",
          module: "atividades",
          kind: "admin_only",
          icon: "🔒",
          color: "#64748B",
          position: 1000,
        })
        .select("id")
        .single();
      if (createdAdmin) {
        await admin.from("board_columns").insert(
          [
            { label: "A FAZER", color: "#94A3B8" },
            { label: "EM ANDAMENTO", color: "#6366F1" },
            { label: "REVISÃO INTERNA", color: "#EAB308" },
            { label: "Concluído", color: "#22C55E" },
          ].map((c, i) => ({
            board_id: createdAdmin.id as string,
            label: c.label,
            color: c.color,
            position: i,
          })),
        );
      }
    }
  }

  return { id: boardId };
}

async function fetchBoardById(
  admin: AdminClient,
  boardId: string,
): Promise<Result<Board>> {
  const novo = await admin
    .from("boards")
    .select(BOARD_SELECT_V2)
    .eq("id", boardId)
    .single();
  if (!novo.error && novo.data) {
    return {
      success: true,
      data: mapBoard(novo.data as unknown as RawBoardRow),
    };
  }

  const first = await admin
    .from("boards")
    .select(BOARD_SELECT)
    .eq("id", boardId)
    .single();

  if (!first.error && first.data) {
    return {
      success: true,
      data: mapBoard(first.data as unknown as RawBoardRow),
    };
  }

  const fallback = await admin
    .from("boards")
    .select(BOARD_SELECT_NO_FILES)
    .eq("id", boardId)
    .single();

  if (fallback.error || !fallback.data) {
    return {
      success: false,
      error:
        first.error?.message ??
        fallback.error?.message ??
        "Board não encontrado",
    };
  }
  return {
    success: true,
    data: mapBoard(fallback.data as unknown as RawBoardRow),
  };
}

/** Board principal da org — cria com as 4 colunas padrão na primeira visita. */
export async function getBoard(orgId: string): Promise<Result<Board>> {
  const parsed = orgIdSchema.safeParse({ orgId });
  if (!parsed.success) return { success: false, error: "Organização inválida" };

  const auth = await authorizeOrg(parsed.data.orgId);
  if (!auth.ok) return { success: false, error: auth.error };

  const admin = await createAdminClient();
  const ensured = await getOrCreateDefaultBoardId(
    admin,
    parsed.data.orgId,
    auth.access.user.id,
  );
  if ("error" in ensured) return { success: false, error: ensured.error };

  return fetchBoardById(admin, ensured.id);
}

/** Responsáveis possíveis numa org: equipe Land Grow + usuários da própria org. */
export async function listCardAssignees(
  orgId: string,
): Promise<Result<Assignee[]>> {
  if (!z.string().guid().safeParse(orgId).success) {
    return { success: false, error: "Organização inválida" };
  }
  const auth = await authorizeOrg(orgId);
  if (!auth.ok) return { success: false, error: auth.error };
  const admin = await createAdminClient();
  return { success: true, data: await listOrgAssignees(admin, orgId) };
}

export async function getBoardById(boardId: string): Promise<Result<Board>> {
  const parsed = idSchema.safeParse(boardId);
  if (!parsed.success) return { success: false, error: "Lista inválida" };

  const auth = await authorizeBoard(parsed.data);
  if (!auth.ok) return { success: false, error: auth.error };
  return fetchBoardById(auth.admin, auth.board.id);
}

/** Lista todos os kanbans (boards) de um módulo da org — pra montar o seletor de vários kanbans. */
export async function listBoards(
  orgId: string,
  module: "atividades" | "crm" = "atividades",
): Promise<
  Result<
    {
      id: string;
      name: string;
      icon: string;
      color: string;
      kind: "standard" | "admin_only";
    }[]
  >
> {
  const parsed = listBoardsSchema.safeParse({ orgId, module });
  if (!parsed.success) return { success: false, error: "Organização inválida" };

  const auth = await authorizeOrg(parsed.data.orgId);
  if (!auth.ok) return { success: false, error: auth.error };
  const showAdminOnly = canSeeAdminOnly(auth.access);

  const admin = await createAdminClient();
  const { data, error } = await admin
    .from("boards")
    .select("id, name, icon, color, kind")
    .eq("org_id", parsed.data.orgId)
    .eq("module", parsed.data.module)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    if (error.message.toLowerCase().includes("kind")) {
      const fallback = await admin
        .from("boards")
        .select("id, name, icon, color")
        .eq("org_id", parsed.data.orgId)
        .eq("module", parsed.data.module)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (fallback.error)
        return { success: false, error: fallback.error.message };
      return {
        success: true,
        data: (fallback.data ?? []).map(
          (row: { id: string; name: string; icon: string; color: string }) => ({
            ...row,
            kind: "standard" as const,
          }),
        ),
      };
    }
    return { success: false, error: error.message };
  }
  return {
    success: true,
    data: (
      (data ?? []) as {
        id: string;
        name: string;
        icon: string;
        color: string;
        kind: string | null;
      }[]
    )
      .map((row) => ({
        ...row,
        kind:
          row.kind === "admin_only"
            ? ("admin_only" as const)
            : ("standard" as const),
      }))
      .filter((row) => showAdminOnly || row.kind !== "admin_only"),
  };
}

/** Cria um novo kanban na org. Atividades já nasce com o modelo Plano de Ação. */
export async function createBoard(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = createBoardSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { orgId, name, module } = parsed.data;

  const auth = await authorizeOrg(orgId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };

  const admin = await createAdminClient();
  const { count } = await admin
    .from("boards")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .eq("module", module);

  const columns =
    module === "atividades" ? PLANO_DE_ACAO_COLUMNS : DEFAULT_COLUMNS;

  const { data: board, error: boardError } = await admin
    .from("boards")
    .insert({
      org_id: orgId,
      name,
      module,
      kind: "standard",
      position: count ?? 0,
      created_by: auth.access.user.id,
      field_config:
        module === "atividades" ? defaultAtividadesFieldConfig() : {},
    })
    .select("id")
    .single();

  if (boardError || !board)
    return {
      success: false,
      error: boardError?.message ?? "Erro ao criar lista",
    };

  const { error: colError } = await admin.from("board_columns").insert(
    columns.map((c, i) => ({
      board_id: board.id,
      label: c.label,
      color: c.color,
      position: i,
    })),
  );

  if (colError) return { success: false, error: colError.message };

  if (module === "atividades") {
    await admin.from("board_properties").insert({
      board_id: board.id,
      key: URGENCIA_PROPERTY.key,
      label: URGENCIA_PROPERTY.label,
      type: URGENCIA_PROPERTY.type,
      options: URGENCIA_PROPERTY.options,
      position: 0,
      visible: true,
    });
  }

  revalidatePath(module === "crm" ? "/admin/crm" : "/admin/atividades");
  return { success: true, data: { id: board.id as string } };
}

/** Completa um kanban existente com as colunas e o campo Urgência do Plano de Ação. */
export async function applyPlanoDeAcaoTemplate(
  boardId: string,
): Promise<Result<{ addedColumns: number }>> {
  const parsed = idSchema.safeParse(boardId);
  if (!parsed.success) return { success: false, error: "Lista inválida" };

  const auth = await authorizeBoard(parsed.data, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, board } = auth;

  const { data: existingCols } = await admin
    .from("board_columns")
    .select("id, label, position")
    .eq("board_id", board.id)
    .order("position", { ascending: true });

  const labels = (existingCols ?? []).map((c: { label: string }) => c.label);
  const startPos = (existingCols ?? []).length;
  const missing = PLANO_DE_ACAO_COLUMNS.filter(
    (col) => !boardHasColumnLabel(labels, col.label),
  );

  if (missing.length > 0) {
    const { error: colError } = await admin.from("board_columns").insert(
      missing.map((c, i) => ({
        board_id: board.id,
        label: c.label,
        color: c.color,
        position: startPos + i,
      })),
    );
    if (colError) return { success: false, error: colError.message };
  }

  const { data: existingProps } = await admin
    .from("board_properties")
    .select("key")
    .eq("board_id", board.id);
  const hasUrgencia = (existingProps ?? []).some(
    (p: { key: string }) =>
      p.key === URGENCIA_PROPERTY.key || p.key.toLowerCase().includes("urgenc"),
  );
  if (!hasUrgencia) {
    await admin.from("board_properties").insert({
      board_id: board.id,
      key: URGENCIA_PROPERTY.key,
      label: URGENCIA_PROPERTY.label,
      type: URGENCIA_PROPERTY.type,
      options: URGENCIA_PROPERTY.options,
      position: (existingProps ?? []).length,
      visible: true,
    });
  }

  const { data: updated, error: updateError } = await admin
    .from("boards")
    .update({ field_config: defaultAtividadesFieldConfig() })
    .eq("id", board.id)
    .select("id");
  if (updateError) return { success: false, error: updateError.message };
  if (!updated || updated.length === 0)
    return { success: false, error: "Não encontrado" };

  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  revalidatePath("/configuracoes/operacao");
  return { success: true, data: { addedColumns: missing.length } };
}

export async function renameBoard(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = renameBoardSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const auth = await authorizeBoard(parsed.data.boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.admin
    .from("boards")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.boardId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: parsed.data.boardId } };
}

/** Ícone (emoji) e cor do kanban — mesmo "Ícone da base"/"Cor da capa" da aba Layout no protótipo. */
export async function updateBoardAppearance(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = updateBoardAppearanceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { boardId, icon, color } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };

  const patch: Record<string, string> = {};
  if (icon !== undefined) patch.icon = icon;
  if (color !== undefined) patch.color = color;
  if (Object.keys(patch).length === 0)
    return { success: true, data: { id: boardId } };

  const { data, error } = await auth.admin
    .from("boards")
    .update(patch)
    .eq("id", boardId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: boardId } };
}

export async function deleteBoard(
  boardId: string,
): Promise<Result<{ removed: true }>> {
  const parsed = idSchema.safeParse(boardId);
  if (!parsed.success) return { success: false, error: "Lista inválida" };

  const auth = await authorizeBoard(parsed.data, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  if (auth.board.kind === "admin_only") {
    return {
      success: false,
      error:
        "A lista de tarefas administrativas é fixa e não pode ser excluída.",
    };
  }
  // Mesma regra da RLS boards_delete: só platform_admin exclui kanban.
  if (auth.access.platformRole !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores da plataforma podem excluir listas.",
    };
  }

  const { data, error } = await auth.admin
    .from("boards")
    .delete()
    .eq("id", parsed.data)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { removed: true } };
}

/** Se a coluna tiver uma automação ativa, aplica prioridade/responsável no card — avaliada de forma síncrona ao criar ou mover um card, sem cron nem webhook. */
async function applyAutomation(
  admin: AdminClient,
  columnId: string,
  cardId: string,
): Promise<void> {
  const { data: automation } = await admin
    .from("board_automations")
    .select("set_prioridade, set_responsavel_id")
    .eq("column_id", columnId)
    .eq("ativo", true)
    .maybeSingle();
  if (!automation) return;

  const patch: Record<string, unknown> = {};
  if (automation.set_prioridade) patch.prioridade = automation.set_prioridade;
  if (automation.set_responsavel_id)
    patch.responsavel_id = automation.set_responsavel_id;
  if (Object.keys(patch).length > 0) {
    await admin.from("board_cards").update(patch).eq("id", cardId);
  }
}

// ─── Histórico do cartão (migration 0058) ───────────────────────────────────

const ROTULO_PRIORIDADE: Record<string, string> = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};

/** Registra no histórico. Nunca derruba a ação principal. */
async function registrarAtividade(
  admin: AdminClient,
  cardId: string,
  autorId: string | null,
  tipo: AtividadeTipo,
  campos: {
    de?: string | null;
    para?: string | null;
    detalhe?: string | null;
  } = {},
): Promise<void> {
  try {
    await admin.from("card_atividades").insert({
      card_id: cardId,
      autor_id: autorId,
      tipo,
      de: campos.de ?? null,
      para: campos.para ?? null,
      detalhe: campos.detalhe ?? null,
    });
  } catch {
    /* o histórico é um registro, não pode quebrar a ação */
  }
}

async function nomeDoUsuario(
  admin: AdminClient,
  userId: string | null,
): Promise<string | null> {
  if (!userId) return null;
  const { data } = await admin
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();
  return (data as { full_name: string | null } | null)?.full_name ?? null;
}

const checklistsSchema = z.object({
  cardId: z.string().guid(),
  checklists: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        titulo: z.string().trim().min(1).max(120),
        itens: z
          .array(
            z.object({
              id: z.string().min(1).max(64),
              texto: z.string().trim().min(1).max(300),
              done: z.boolean(),
            }),
          )
          .max(200),
      }),
    )
    .max(30),
});

/** Grava todos os checklists do cartão de uma vez. */
export async function salvarChecklists(
  raw: unknown,
): Promise<Result<{ checklists: Checklist[] }>> {
  const parsed = checklistsSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { cardId, checklists } = parsed.data;
  const auth = await authorizeCardById(cardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { error } = await auth.admin
    .from("board_cards")
    .update({ checklists })
    .eq("id", cardId);
  if (error) return { success: false, error: error.message };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { checklists } };
}

/** Histórico do cartão, do mais antigo ao mais novo. */
export async function listarAtividades(
  cardId: string,
): Promise<Result<{ eventos: AtividadeCard[]; meuId: string }>> {
  const parsed = idSchema.safeParse(cardId);
  if (!parsed.success) return { success: false, error: "Card inválido" };
  const auth = await authorizeCardById(parsed.data);
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, access } = auth;
  const { data, error } = await admin
    .from("card_atividades")
    .select("id, tipo, autor_id, de, para, detalhe, created_at")
    .eq("card_id", parsed.data)
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) return { success: false, error: error.message };
  const linhas = (data ?? []) as {
    id: string;
    tipo: AtividadeTipo;
    autor_id: string | null;
    de: string | null;
    para: string | null;
    detalhe: string | null;
    created_at: string;
  }[];
  const autores = [
    ...new Set(linhas.flatMap((l) => (l.autor_id ? [l.autor_id] : []))),
  ];
  const { data: perfis } = autores.length
    ? await admin.from("profiles").select("id, full_name").in("id", autores)
    : { data: [] };
  const nomes = new Map(
    ((perfis ?? []) as { id: string; full_name: string | null }[]).map((p) => [
      p.id,
      p.full_name,
    ]),
  );
  const eventos: AtividadeCard[] = linhas
    .map((l) => ({
      id: l.id,
      tipo: l.tipo,
      autorId: l.autor_id,
      autorNome: l.autor_id ? (nomes.get(l.autor_id) ?? null) : null,
      de: l.de,
      para: l.para,
      detalhe: l.detalhe,
      createdAt: l.created_at,
    }))
    .reverse();
  return { success: true, data: { eventos, meuId: access.user.id } };
}

// ─── Automações do quadro (migration 0058: board_regras) ────────────────────

const regraSchema = z.object({
  boardId: z.string().guid(),
  nome: z.string().trim().min(1, "Dê um nome à automação").max(120),
  gatilho: z.unknown(),
  acoes: z.array(z.unknown()).min(1, "Escolha pelo menos uma ação").max(5),
});

/**
 * Cria uma tarefa por linha de uma lista ("ação | responsável | prazo").
 * Entra na primeira coluna aberta do quadro. Não dispara outros fluxos nem
 * automações de "tarefa criada", para uma lista não virar uma cascata.
 */
async function criarTarefasDeLista(
  admin: AdminClient,
  boardId: string,
  origemCardId: string | null,
  acao: Extract<Acao, { tipo: "criar_tarefas" }>,
  regraNome: string,
): Promise<void> {
  const itens = lerItensDeAcao(acao.texto);
  if (itens.length === 0) return;
  const { data: quadro } = await admin
    .from("boards")
    .select("org_id")
    .eq("id", boardId)
    .maybeSingle();
  const orgId = (quadro as { org_id: string } | null)?.org_id;
  const pessoas = orgId ? await listOrgAssignees(admin, orgId) : [];
  const { data: cols } = await admin
    .from("board_columns")
    .select("id, label, position")
    .eq("board_id", boardId)
    .order("position", { ascending: true });
  const colunas = (cols ?? []) as { id: string; label: string }[];
  const coluna =
    colunas.find((c) => c.label !== COLUNA_CONCLUIDO) ?? colunas[0];
  if (!coluna) return;
  const { count } = await admin
    .from("board_cards")
    .select("id", { count: "exact", head: true })
    .eq("column_id", coluna.id);
  let posicao = count ?? 0;

  let paiId: string | null = null;
  if (acao.comoSubtarefas && origemCardId) {
    const { data: origem } = await admin
      .from("board_cards")
      .select("parent_card_id")
      .eq("id", origemCardId)
      .maybeSingle();
    // subtarefa não tem subtarefa: se a origem já é filha, as novas ficam ao lado dela
    paiId =
      (origem as { parent_card_id: string | null } | null)?.parent_card_id ??
      origemCardId;
  }

  for (const item of itens) {
    const pessoa = acharPessoa(pessoas, item.responsavel);
    const { data: criado } = await admin
      .from("board_cards")
      .insert({
        board_id: boardId,
        column_id: coluna.id,
        titulo: item.titulo,
        position: posicao,
        ...(item.prazo ? { prazo: item.prazo } : {}),
        ...(pessoa ? { responsavel_id: pessoa.userId } : {}),
        ...(paiId ? { parent_card_id: paiId } : {}),
        ...(item.responsavel && !pessoa
          ? { observacoes: `Responsável citado na lista: ${item.responsavel}` }
          : {}),
      })
      .select("id")
      .single();
    posicao += 1;
    const novoId = (criado as { id: string } | null)?.id;
    if (!novoId) continue;
    void registrarAtividade(admin, novoId, null, "criada");
    if (pessoa) {
      const aviso = notificacaoDeAtribuicao({
        userId: pessoa.userId,
        autorId: null,
        autorNome: `Fluxo "${regraNome}"`,
        atividade: item.titulo,
        href: `/admin/atividades?card=${novoId}`,
        cardId: novoId,
      });
      if (aviso) await criarNotificacoes(admin, [aviso]);
    }
  }
}

async function aplicarAcaoDaRegra(
  admin: AdminClient,
  boardId: string,
  cardId: string | null,
  acao: Acao,
  regra: Regra,
  profundidade: number,
): Promise<void> {
  if (acao.tipo === "criar_tarefas") {
    await criarTarefasDeLista(admin, boardId, cardId, acao, regra.nome);
    return;
  }
  if (!cardId) return;
  const { data: cartao } = await admin
    .from("board_cards")
    .select("titulo, observacoes, prazo, setor, prioridade, comentarios")
    .eq("id", cardId)
    .maybeSingle();
  const card = cartao as {
    titulo: string;
    observacoes: string | null;
    prazo: string | null;
    setor: string | null;
    prioridade: string;
    comentarios: Comentario[] | null;
  } | null;
  if (!card) return;

  switch (acao.tipo) {
    case "definir_prioridade": {
      await admin
        .from("board_cards")
        .update({ prioridade: acao.prioridade })
        .eq("id", cardId);
      return;
    }
    case "priorizar_com_ia": {
      const llm = resolveLlm();
      if ("error" in llm) return;
      try {
        const texto = await textoDoModelo(llm, {
          system:
            "Você prioriza tarefas de uma consultoria. Responda só com uma palavra: alta, media ou baixa.",
          prompt: `Tarefa: ${card.titulo}\nSetor: ${card.setor ?? "—"}\nPrazo: ${card.prazo ?? "sem prazo"}\nDetalhe: ${(card.observacoes ?? "").slice(0, 600)}`,
          timeout: 15_000,
          maxOutputTokens: 10,
        });
        const prioridade = lerPrioridadeDoModelo(texto);
        if (prioridade) {
          await admin
            .from("board_cards")
            .update({ prioridade })
            .eq("id", cardId);
        }
      } catch {
        /* sem resposta do modelo: a prioridade fica como está */
      }
      return;
    }
    case "definir_responsavel": {
      const { data: board } = await admin
        .from("boards")
        .select("org_id")
        .eq("id", boardId)
        .maybeSingle();
      const orgId = (board as { org_id: string } | null)?.org_id;
      if (!orgId || !(await canBeAssignee(admin, orgId, acao.userId))) return;
      await admin
        .from("board_cards")
        .update({ responsavel_id: acao.userId })
        .eq("id", cardId);
      const aviso = notificacaoDeAtribuicao({
        userId: acao.userId,
        autorId: null,
        autorNome: `Automação "${regra.nome}"`,
        atividade: card.titulo,
        href: `/admin/atividades?card=${cardId}`,
        cardId,
      });
      if (aviso) await criarNotificacoes(admin, [aviso]);
      return;
    }
    case "mover_para_coluna": {
      if (!(await columnBelongsToBoard(admin, acao.colunaId, boardId))) return;
      const rotulos = await rotulosDasColunas(admin, [acao.colunaId]);
      const concluindo = rotulos.get(acao.colunaId) === COLUNA_CONCLUIDO;
      let r = await admin
        .from("board_cards")
        .update({
          column_id: acao.colunaId,
          concluida_em: concluindo ? new Date().toISOString() : null,
        })
        .eq("id", cardId);
      if (r.error?.message.includes("concluida_em")) {
        r = await admin
          .from("board_cards")
          .update({ column_id: acao.colunaId })
          .eq("id", cardId);
      }
      if (!r.error) {
        await executarRegras(
          admin,
          boardId,
          cardId,
          { tipo: "card_movido", colunaId: acao.colunaId },
          profundidade + 1,
        );
      }
      return;
    }
    case "comentar": {
      const comentarios = [
        ...(card.comentarios ?? []),
        {
          id: randomUUID(),
          autor_id: null,
          autor_nome: "Automação",
          texto: acao.texto,
          created_at: new Date().toISOString(),
        } as Comentario,
      ];
      await admin.from("board_cards").update({ comentarios }).eq("id", cardId);
      return;
    }
    case "notificar": {
      await criarNotificacoes(admin, [
        {
          userId: acao.userId,
          tipo: "automacao",
          titulo: `Automação "${regra.nome}"`,
          corpo: card.titulo,
          href: `/admin/atividades?card=${cardId}`,
          entidadeTipo: "card",
          entidadeId: cardId,
          chave: `automacao:${regra.id}:${cardId}:${acao.userId}`,
        },
      ]);
      return;
    }
  }
}

/** Roda as automações do quadro que casam com o evento. Nunca derruba a ação. */
async function executarRegras(
  admin: AdminClient,
  boardId: string,
  cardId: string,
  evento: EventoCard,
  profundidade = 0,
): Promise<void> {
  if (profundidade >= PROFUNDIDADE_MAXIMA) return;
  try {
    const { data } = await admin
      .from("board_regras")
      .select("id, nome, ativo, gatilho, acoes")
      .eq("board_id", boardId)
      .eq("ativo", true);
    const regras: Regra[] = (
      (data ?? []) as {
        id: string;
        nome: string;
        gatilho: unknown;
        acoes: unknown;
      }[]
    ).flatMap((row) => {
      const gatilho = lerGatilho(row.gatilho);
      return gatilho
        ? [
            {
              id: row.id,
              nome: row.nome,
              ativo: true,
              gatilho,
              acoes: lerAcoes(row.acoes),
            },
          ]
        : [];
    });
    for (const regra of regrasQueDisparam(regras, evento)) {
      for (const acao of regra.acoes) {
        await aplicarAcaoDaRegra(
          admin,
          boardId,
          cardId,
          acao,
          regra,
          profundidade,
        );
      }
    }
  } catch {
    /* a automação é um extra, não pode quebrar a ação do usuário */
  }
}

export async function listarRegras(boardId: string): Promise<Result<Regra[]>> {
  const parsed = idSchema.safeParse(boardId);
  if (!parsed.success) return { success: false, error: "Quadro inválido" };
  const auth = await authorizeBoard(parsed.data);
  if (!auth.ok) return { success: false, error: auth.error };
  const { data, error } = await auth.admin
    .from("board_regras")
    .select("id, nome, ativo, gatilho, acoes")
    .eq("board_id", parsed.data)
    .order("created_at", { ascending: true });
  if (error) return { success: false, error: error.message };
  const regras = (
    (data ?? []) as {
      id: string;
      nome: string;
      ativo: boolean;
      gatilho: unknown;
      acoes: unknown;
    }[]
  ).flatMap((row) => {
    const gatilho = lerGatilho(row.gatilho);
    return gatilho
      ? [
          {
            id: row.id,
            nome: row.nome,
            ativo: row.ativo,
            gatilho,
            acoes: lerAcoes(row.acoes),
          },
        ]
      : [];
  });
  return { success: true, data: regras };
}

export async function criarRegra(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = regraSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const gatilho = lerGatilho(parsed.data.gatilho);
  const acoes = lerAcoes(parsed.data.acoes);
  if (!gatilho)
    return { success: false, error: "Escolha quando a automação dispara" };
  if (acoes.length === 0) return { success: false, error: "Preencha a ação" };
  const auth = await authorizeBoard(parsed.data.boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { data, error } = await auth.admin
    .from("board_regras")
    .insert({
      board_id: parsed.data.boardId,
      nome: parsed.data.nome,
      gatilho,
      acoes,
      created_by: auth.access.user.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { success: false, error: error?.message ?? "Não deu para criar." };
  }
  return { success: true, data: { id: data.id as string } };
}

async function autorizarRegra(
  regraId: string,
): Promise<{ ok: true; admin: AdminClient } | { ok: false; error: string }> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("board_regras")
    .select("board_id")
    .eq("id", regraId)
    .maybeSingle();
  const boardId = (data as { board_id: string } | null)?.board_id;
  if (!boardId) return { ok: false, error: "Automação não encontrada" };
  const auth = await authorizeBoard(boardId, { write: true });
  return auth.ok
    ? { ok: true, admin: auth.admin }
    : { ok: false, error: auth.error };
}

export async function alternarRegra(
  regraId: string,
  ativo: boolean,
): Promise<Result<{ id: string }>> {
  if (!idSchema.safeParse(regraId).success)
    return { success: false, error: "Automação inválida" };
  const auth = await autorizarRegra(regraId);
  if (!auth.ok) return { success: false, error: auth.error };
  const { error } = await auth.admin
    .from("board_regras")
    .update({ ativo, updated_at: new Date().toISOString() })
    .eq("id", regraId);
  if (error) return { success: false, error: error.message };
  return { success: true, data: { id: regraId } };
}

export async function excluirRegra(
  regraId: string,
): Promise<Result<{ id: string }>> {
  if (!idSchema.safeParse(regraId).success)
    return { success: false, error: "Automação inválida" };
  const auth = await autorizarRegra(regraId);
  if (!auth.ok) return { success: false, error: auth.error };
  const { error } = await auth.admin
    .from("board_regras")
    .delete()
    .eq("id", regraId);
  if (error) return { success: false, error: error.message };
  return { success: true, data: { id: regraId } };
}

// ─── IA nas atividades: conversa com a atividade ou com o quadro ────────────

const perguntarIASchema = z.object({
  cardId: z.string().guid(),
  escopo: z.enum(["card", "quadro"]),
  pergunta: z.string().trim().min(1, "Escreva a pergunta").max(1000),
  historico: z
    .array(
      z.object({
        papel: z.enum(["usuario", "ia"]),
        texto: z.string().max(4000),
      }),
    )
    .max(12)
    .default([]),
});

/** Responde com base só nos dados da atividade (ou do quadro). Não grava nada. */
export async function perguntarIA(
  raw: unknown,
): Promise<Result<{ resposta: string }>> {
  const parsed = perguntarIASchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { cardId, escopo, pergunta, historico } = parsed.data;
  const auth = await authorizeCardById(cardId);
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, board } = auth;

  const llm = resolveLlm();
  if ("error" in llm) {
    return {
      success: false,
      error: "A IA ainda não está ligada: falta a chave do modelo no servidor.",
    };
  }

  const { data: colunas } = await admin
    .from("board_columns")
    .select("id, label, position")
    .eq("board_id", board.id);
  const rotuloColuna = new Map(
    ((colunas ?? []) as { id: string; label: string }[]).map((c) => [
      c.id,
      c.label,
    ]),
  );
  const { data: linhas } = await admin
    .from("board_cards")
    .select(
      "id, titulo, column_id, prioridade, prazo, parent_card_id, responsavel:profiles!board_cards_responsavel_id_fkey ( full_name )",
    )
    .eq("board_id", board.id);
  const cards = (
    (linhas ?? []) as unknown as {
      id: string;
      titulo: string;
      column_id: string;
      prioridade: string;
      prazo: string | null;
      parent_card_id: string | null;
      responsavel: { full_name: string | null } | null;
    }[]
  ).map((c) => ({
    id: c.id,
    parent: c.parent_card_id,
    resumo: {
      titulo: c.titulo,
      status: rotuloColuna.get(c.column_id) ?? "",
      prioridade: c.prioridade,
      responsavel: c.responsavel?.full_name ?? null,
      prazo: c.prazo,
    } satisfies ResumoDeCard,
  }));
  const tituloDe = new Map(cards.map((c) => [c.id, c.resumo.titulo]));

  const { data: quadro } = await admin
    .from("boards")
    .select("name")
    .eq("id", board.id)
    .maybeSingle();
  const nomeDoQuadro = (quadro as { name: string } | null)?.name ?? "Quadro";

  let contexto: string;
  if (escopo === "quadro") {
    contexto = contextoDoQuadro({
      nome: nomeDoQuadro,
      colunas: ((colunas ?? []) as { label: string; position: number }[])
        .sort((a, b) => a.position - b.position)
        .map((c) => c.label),
      cards: cards.map((c) => ({
        ...c.resumo,
        subtarefaDe: c.parent ? (tituloDe.get(c.parent) ?? null) : null,
      })),
    });
  } else {
    const atual = cards.find((c) => c.id === cardId);
    if (!atual) return { success: false, error: "Atividade não encontrada" };
    const { data: detalhe } = await admin
      .from("board_cards")
      .select("observacoes, setor, comentarios, checklists, created_at")
      .eq("id", cardId)
      .maybeSingle();
    const d = detalhe as {
      observacoes: string | null;
      setor: string | null;
      comentarios: Comentario[] | null;
      checklists: unknown;
      created_at: string | null;
    } | null;
    const { data: eventos } = await admin
      .from("card_atividades")
      .select("tipo, autor_id, de, para, detalhe, created_at")
      .eq("card_id", cardId)
      .order("created_at", { ascending: false })
      .limit(20);
    const frases = (
      (eventos ?? []) as {
        tipo: AtividadeTipo;
        autor_id: string | null;
        de: string | null;
        para: string | null;
        detalhe: string | null;
      }[]
    )
      .reverse()
      .map((e) =>
        textoDaAtividade(
          {
            tipo: e.tipo,
            autorId: e.autor_id,
            autorNome: null,
            de: e.de,
            para: e.para,
            detalhe: e.detalhe,
          },
          null,
        ),
      );
    const { data: vinculos } = await admin
      .from("card_links")
      .select("de_card_id, para_card_id, tipo")
      .or(`de_card_id.eq.${cardId},para_card_id.eq.${cardId}`);
    const dependencias = (
      (vinculos ?? []) as {
        de_card_id: string;
        para_card_id: string;
        tipo: string;
      }[]
    ).flatMap((v) => {
      const outro = v.de_card_id === cardId ? v.para_card_id : v.de_card_id;
      const info = cards.find((c) => c.id === outro);
      if (!info) return [];
      const rotulo =
        v.tipo === "relacionado"
          ? "relacionada com"
          : v.para_card_id === cardId
            ? "depende de"
            : "bloqueia";
      return [`${rotulo}: ${info.resumo.titulo} (${info.resumo.status})`];
    });
    contexto = contextoDoCard({
      card: {
        ...atual.resumo,
        setor: d?.setor ?? null,
        observacoes: d?.observacoes ?? null,
        criadaEm: d?.created_at ?? null,
      },
      subtarefas: cards.filter((c) => c.parent === cardId).map((c) => c.resumo),
      checklists: lerChecklists(d?.checklists).map((l) => ({
        titulo: l.titulo,
        itens: l.itens,
      })),
      comentarios: (d?.comentarios ?? []).map((c) => ({
        autor: c.autor_nome,
        texto: c.texto,
        em: c.created_at,
      })),
      historico: frases,
      dependencias,
    });
  }

  try {
    const resposta = await textoDoModelo(llm, {
      system: INSTRUCAO_DA_IA,
      prompt: montarPrompt(contexto, historico, pergunta),
      timeout: 30_000,
      maxOutputTokens: 700,
    });
    const texto = resposta.trim();
    if (!texto)
      return {
        success: false,
        error: "A IA não devolveu resposta. Tente de novo.",
      };
    return { success: true, data: { resposta: texto } };
  } catch {
    return {
      success: false,
      error: "A IA não respondeu agora. Tente de novo em instantes.",
    };
  }
}

// ─── Fluxos de trabalho (migration 0059) ────────────────────────────────────

export interface FluxoResumo {
  id: string;
  nome: string;
  ativo: boolean;
  definicao: Fluxo;
  problemas: number;
  webhookToken: string | null;
}

export interface ExecucaoResumo {
  id: string;
  status: StatusDaExecucao;
  iniciadaEm: string;
  cardTitulo: string | null;
  aprovadorId: string | null;
  aprovadorNome: string | null;
  etapas: { tipo: string; resultado: string; detalhe: string | null }[];
  erro: string | null;
  retomarEm: string | null;
}

const salvarFluxoSchema = z.object({
  boardId: z.string().guid(),
  id: z.string().guid().optional(),
  nome: z.string().trim().min(1, "Dê um nome ao fluxo").max(120),
  ativo: z.boolean().default(false),
  definicao: z.unknown(),
});

async function autorizarFluxo(
  fluxoId: string,
  opts: { write?: boolean } = {},
): Promise<
  | {
      ok: true;
      admin: AdminClient;
      board: BoardRef;
      userId: string;
      ehAdmin: boolean;
      fluxo: {
        id: string;
        nome: string;
        ativo: boolean;
        definicao: unknown;
        board_id: string;
      };
    }
  | { ok: false; error: string }
> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("fluxos_trabalho")
    .select("id, nome, ativo, definicao, board_id")
    .eq("id", fluxoId)
    .maybeSingle();
  const fluxo = data as {
    id: string;
    nome: string;
    ativo: boolean;
    definicao: unknown;
    board_id: string;
  } | null;
  if (!fluxo) return { ok: false, error: "Fluxo não encontrado" };
  const auth = await authorizeBoard(fluxo.board_id, opts);
  if (!auth.ok) return { ok: false, error: auth.error };
  return {
    ok: true,
    admin: auth.admin,
    board: auth.board,
    userId: auth.access.user.id,
    ehAdmin: auth.access.platformRole === "platform_admin",
    fluxo,
  };
}

export async function listarFluxos(
  boardId: string,
): Promise<Result<FluxoResumo[]>> {
  const parsed = idSchema.safeParse(boardId);
  if (!parsed.success) return { success: false, error: "Quadro inválido" };
  const auth = await authorizeBoard(parsed.data);
  if (!auth.ok) return { success: false, error: auth.error };
  type Linha = {
    id: string;
    nome: string;
    ativo: boolean;
    definicao: unknown;
    webhook_token?: string | null;
  };
  let consulta = await auth.admin
    .from("fluxos_trabalho")
    .select("id, nome, ativo, definicao, webhook_token")
    .eq("board_id", parsed.data)
    .order("created_at", { ascending: true });
  // Banco ainda sem a migration 0060: lista sem o token do webhook.
  if (consulta.error?.message.includes("webhook_token")) {
    consulta = (await auth.admin
      .from("fluxos_trabalho")
      .select("id, nome, ativo, definicao")
      .eq("board_id", parsed.data)
      .order("created_at", { ascending: true })) as unknown as typeof consulta;
  }
  if (consulta.error) return { success: false, error: consulta.error.message };
  return {
    success: true,
    data: ((consulta.data ?? []) as unknown as Linha[]).map((f) => {
      const definicao = lerFluxo(f.definicao);
      return {
        id: f.id,
        nome: f.nome,
        ativo: f.ativo,
        definicao,
        problemas: validarFluxo(definicao).length,
        webhookToken: f.webhook_token ?? null,
      };
    }),
  };
}

export async function salvarFluxo(
  raw: unknown,
): Promise<Result<{ id: string; problemas: number }>> {
  const parsed = salvarFluxoSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const definicao = lerFluxo(parsed.data.definicao);
  const problemas = validarFluxo(definicao).length;
  if (parsed.data.ativo && problemas > 0) {
    return {
      success: false,
      error: "Termine de configurar as etapas antes de ativar o fluxo.",
    };
  }
  const auth = await authorizeBoard(parsed.data.boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, access } = auth;
  if (parsed.data.id) {
    const dono = await autorizarFluxo(parsed.data.id, { write: true });
    if (!dono.ok) return { success: false, error: dono.error };
    if (dono.fluxo.board_id !== parsed.data.boardId) {
      return { success: false, error: "Fluxo não encontrado" };
    }
    const { error } = await admin
      .from("fluxos_trabalho")
      .update({
        nome: parsed.data.nome,
        ativo: parsed.data.ativo,
        definicao,
        updated_at: new Date().toISOString(),
      })
      .eq("id", parsed.data.id);
    if (error) return { success: false, error: error.message };
    return { success: true, data: { id: parsed.data.id, problemas } };
  }
  const { data, error } = await admin
    .from("fluxos_trabalho")
    .insert({
      board_id: parsed.data.boardId,
      nome: parsed.data.nome,
      ativo: parsed.data.ativo,
      definicao,
      created_by: access.user.id,
    })
    .select("id")
    .single();
  if (error || !data)
    return { success: false, error: error?.message ?? "Não deu para criar." };
  return { success: true, data: { id: data.id as string, problemas } };
}

export async function excluirFluxo(
  fluxoId: string,
): Promise<Result<{ id: string }>> {
  if (!idSchema.safeParse(fluxoId).success)
    return { success: false, error: "Fluxo inválido" };
  const auth = await autorizarFluxo(fluxoId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { error } = await auth.admin
    .from("fluxos_trabalho")
    .delete()
    .eq("id", fluxoId);
  if (error) return { success: false, error: error.message };
  return { success: true, data: { id: fluxoId } };
}

async function variaveisDaTarefa(
  admin: AdminClient,
  cardId: string | null,
): Promise<Record<string, string>> {
  if (!cardId) return {};
  const { data } = await admin
    .from("board_cards")
    .select(
      "titulo, prioridade, prazo, observacoes, column_id, responsavel:profiles!board_cards_responsavel_id_fkey ( full_name )",
    )
    .eq("id", cardId)
    .maybeSingle();
  const c = data as unknown as {
    titulo: string;
    prioridade: string;
    prazo: string | null;
    observacoes: string | null;
    column_id: string;
    responsavel: { full_name: string | null } | null;
  } | null;
  if (!c) return {};
  const rotulos = await rotulosDasColunas(admin, [c.column_id]);
  return {
    "tarefa.titulo": c.titulo,
    "tarefa.prioridade": c.prioridade,
    "tarefa.status": rotulos.get(c.column_id) ?? "",
    "tarefa.prazo": c.prazo ?? "",
    "tarefa.responsavel": c.responsavel?.full_name ?? "",
    "tarefa.observacoes": (c.observacoes ?? "").slice(0, 1500),
  };
}

function executoresDoFluxo(
  admin: AdminClient,
  boardId: string,
  cardId: string | null,
  execucaoId: string,
  nomeDoFluxo: string,
): Executores {
  return {
    async agente(instrucoes, variaveis) {
      const llm = resolveLlm();
      if ("error" in llm)
        throw new Error("A IA não está ligada: falta a chave do modelo.");
      const contexto = Object.entries(variaveis)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v}`)
        .join("\n");
      const texto = await textoDoModelo(llm, {
        system:
          "Você é um agente de fluxo de trabalho do PULSO. Siga as instruções, use só os dados fornecidos e responda de forma curta em português. Não invente informação.",
        prompt: `DADOS:\n${contexto || "(nenhum)"}\n\nINSTRUÇÕES:\n${instrucoes}`,
        timeout: 30_000,
        maxOutputTokens: 700,
      });
      return texto.trim();
    },
    async acao(acao, variaveis) {
      if (!cardId && acao.tipo !== "criar_tarefas") {
        throw new Error("Esta ação precisa de uma tarefa.");
      }
      const texto =
        acao.tipo === "comentar" || acao.tipo === "criar_tarefas"
          ? { ...acao, texto: interpolar(acao.texto, variaveis) }
          : acao;
      await aplicarAcaoDaRegra(
        admin,
        boardId,
        cardId,
        texto,
        {
          id: execucaoId,
          nome: nomeDoFluxo,
          ativo: true,
          gatilho: { tipo: "card_criado" },
          acoes: [],
        },
        PROFUNDIDADE_MAXIMA - 1,
      );
    },
    async pedirAprovacao(passo) {
      await criarNotificacoes(admin, [
        {
          userId: passo.userId,
          tipo: "automacao",
          titulo: `Aprovação pedida: ${nomeDoFluxo}`,
          corpo: passo.mensagem,
          href: `/admin/atividades?vista=fluxos&execucao=${execucaoId}`,
          entidadeTipo: "fluxo_execucao",
          entidadeId: execucaoId,
          chave: `aprovacao:${execucaoId}:${passo.userId}`,
        },
      ]);
      await admin
        .from("fluxo_execucoes")
        .update({ aprovador_id: passo.userId })
        .eq("id", execucaoId);
    },
    async valorDoCampo(campo, variaveis) {
      if (campo === "agente") return variaveis.agente ?? "";
      return variaveis[`tarefa.${campo}`] ?? "";
    },
  };
}

async function rodarEGravar(
  admin: AdminClient,
  boardId: string,
  fluxo: { id: string; nome: string; definicao: unknown },
  execucaoId: string,
  cardId: string | null,
  inicial: EstadoDaExecucao,
): Promise<StatusDaExecucao> {
  const definicao = lerFluxo(fluxo.definicao);
  const fim = await executarFluxo(
    definicao,
    inicial,
    executoresDoFluxo(admin, boardId, cardId, execucaoId, fluxo.nome),
  );
  await admin
    .from("fluxo_execucoes")
    .update({
      status: fim.status,
      estado: fim,
      atualizada_em: new Date().toISOString(),
      ...(fim.status === "aguardando_tempo"
        ? { retomar_em: fim.retomarEm ?? null }
        : {}),
    })
    .eq("id", execucaoId);
  return fim.status;
}

const executarFluxoSchema = z.object({
  fluxoId: z.string().guid(),
  cardId: z.string().guid().nullable().optional(),
  respostas: z.record(z.string(), z.string().max(2000)).default({}),
});

/** Roda o fluxo agora (acionador manual ou teste de qualquer fluxo). */
export async function executarFluxoAgora(
  raw: unknown,
): Promise<Result<{ execucaoId: string; status: StatusDaExecucao }>> {
  const parsed = executarFluxoSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const auth = await autorizarFluxo(parsed.data.fluxoId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, board, userId, fluxo } = auth;
  const definicao = lerFluxo(fluxo.definicao);
  const problemas = validarFluxo(definicao);
  if (problemas.length > 0) {
    return {
      success: false,
      error: "Termine de configurar as etapas antes de executar.",
    };
  }
  const cardId = parsed.data.cardId ?? null;
  if (cardId) {
    const { data } = await admin
      .from("board_cards")
      .select("board_id")
      .eq("id", cardId)
      .maybeSingle();
    if ((data as { board_id: string } | null)?.board_id !== board.id) {
      return { success: false, error: "Tarefa não encontrada" };
    }
  }
  const variaveis: Record<string, string> = {
    ...(await variaveisDaTarefa(admin, cardId)),
    ...Object.fromEntries(
      Object.entries(parsed.data.respostas).map(([k, v]) => [
        `entrada.${k}`,
        v,
      ]),
    ),
  };
  const inicial = estadoInicial(definicao, variaveis);
  const { data: exec, error } = await admin
    .from("fluxo_execucoes")
    .insert({
      fluxo_id: fluxo.id,
      board_card_id: cardId,
      status: "concluida",
      estado: inicial,
      iniciada_por: userId,
    })
    .select("id")
    .single();
  if (error || !exec)
    return { success: false, error: error?.message ?? "Não deu para iniciar." };
  const execucaoId = exec.id as string;
  const status = await rodarEGravar(
    admin,
    board.id,
    fluxo,
    execucaoId,
    cardId,
    inicial,
  );
  revalidatePath("/admin/atividades");
  return { success: true, data: { execucaoId, status } };
}

export async function listarExecucoes(
  fluxoId: string,
): Promise<Result<ExecucaoResumo[]>> {
  if (!idSchema.safeParse(fluxoId).success)
    return { success: false, error: "Fluxo inválido" };
  const auth = await autorizarFluxo(fluxoId);
  if (!auth.ok) return { success: false, error: auth.error };
  const { data, error } = await auth.admin
    .from("fluxo_execucoes")
    .select("id, status, estado, board_card_id, aprovador_id, iniciada_em")
    .eq("fluxo_id", fluxoId)
    .order("iniciada_em", { ascending: false })
    .limit(30);
  if (error) return { success: false, error: error.message };
  const linhas = (data ?? []) as {
    id: string;
    status: StatusDaExecucao;
    estado: EstadoDaExecucao;
    board_card_id: string | null;
    aprovador_id: string | null;
    iniciada_em: string;
  }[];
  const cardIds = [
    ...new Set(
      linhas.flatMap((l) => (l.board_card_id ? [l.board_card_id] : [])),
    ),
  ];
  const { data: cards } = cardIds.length
    ? await auth.admin
        .from("board_cards")
        .select("id, titulo")
        .in("id", cardIds)
    : { data: [] };
  const titulos = new Map(
    ((cards ?? []) as { id: string; titulo: string }[]).map((c) => [
      c.id,
      c.titulo,
    ]),
  );
  const aprovadores = [
    ...new Set(linhas.flatMap((l) => (l.aprovador_id ? [l.aprovador_id] : []))),
  ];
  const { data: perfis } = aprovadores.length
    ? await auth.admin
        .from("profiles")
        .select("id, full_name")
        .in("id", aprovadores)
    : { data: [] };
  const nomes = new Map(
    ((perfis ?? []) as { id: string; full_name: string | null }[]).map((p) => [
      p.id,
      p.full_name,
    ]),
  );
  return {
    success: true,
    data: linhas.map((l) => ({
      id: l.id,
      status: l.status,
      iniciadaEm: l.iniciada_em,
      cardTitulo: l.board_card_id
        ? (titulos.get(l.board_card_id) ?? null)
        : null,
      aprovadorId: l.aprovador_id,
      aprovadorNome: l.aprovador_id
        ? (nomes.get(l.aprovador_id) ?? null)
        : null,
      etapas: (l.estado?.log ?? []).map((p) => ({
        tipo: p.tipo,
        resultado: p.resultado,
        detalhe: p.detalhe,
      })),
      erro: l.estado?.erro ?? null,
      retomarEm: l.estado?.retomarEm ?? null,
    })),
  };
}

/** Quem foi escolhido (ou admin da plataforma) aprova ou reprova; o fluxo continua. */
export async function decidirAprovacao(
  execucaoId: string,
  aprovado: boolean,
): Promise<Result<{ status: StatusDaExecucao }>> {
  if (!idSchema.safeParse(execucaoId).success)
    return { success: false, error: "Execução inválida" };
  const admin = await createAdminClient();
  const { data } = await admin
    .from("fluxo_execucoes")
    .select("id, fluxo_id, board_card_id, status, estado, aprovador_id")
    .eq("id", execucaoId)
    .maybeSingle();
  const exec = data as {
    id: string;
    fluxo_id: string;
    board_card_id: string | null;
    status: StatusDaExecucao;
    estado: EstadoDaExecucao;
    aprovador_id: string | null;
  } | null;
  if (!exec) return { success: false, error: "Execução não encontrada" };
  const auth = await autorizarFluxo(exec.fluxo_id, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  if (exec.status !== "aguardando_aprovacao" || !exec.estado.aguardandoNo) {
    return {
      success: false,
      error: "Esta execução não está esperando aprovação.",
    };
  }
  const podeDecidir = exec.aprovador_id === auth.userId || auth.ehAdmin;
  if (!podeDecidir) {
    return {
      success: false,
      error: "Só quem foi escolhido para aprovar pode decidir.",
    };
  }
  const retomado = aprovar(exec.estado, exec.estado.aguardandoNo, aprovado);
  if (!aprovado) {
    await admin
      .from("fluxo_execucoes")
      .update({
        status: "concluida",
        estado: retomado,
        atualizada_em: new Date().toISOString(),
      })
      .eq("id", execucaoId);
    return { success: true, data: { status: "concluida" } };
  }
  const status = await rodarEGravar(
    admin,
    auth.board.id,
    auth.fluxo,
    execucaoId,
    exec.board_card_id,
    retomado,
  );
  revalidatePath("/admin/atividades");
  return { success: true, data: { status } };
}

/** Dispara os fluxos ativos do quadro cujo acionador casa com o evento da tarefa. */
async function dispararFluxosDaTarefa(
  admin: AdminClient,
  boardId: string,
  cardId: string,
  evento: { tipo: "card_criado" } | { tipo: "card_movido"; colunaId: string },
  userId: string,
): Promise<void> {
  try {
    const { data } = await admin
      .from("fluxos_trabalho")
      .select("id, nome, definicao")
      .eq("board_id", boardId)
      .eq("ativo", true);
    for (const f of (data ?? []) as {
      id: string;
      nome: string;
      definicao: unknown;
    }[]) {
      const definicao = lerFluxo(f.definicao);
      const ini = acionadorDoFluxo(definicao);
      if (!ini || ini.passo.tipo !== "acionador") continue;
      const g = ini.passo.gatilho;
      const casa =
        g.tipo === evento.tipo &&
        (g.tipo !== "card_movido" ||
          (evento.tipo === "card_movido" && g.colunaId === evento.colunaId));
      if (!casa || validarFluxo(definicao).length > 0) continue;
      const inicial = estadoInicial(
        definicao,
        await variaveisDaTarefa(admin, cardId),
      );
      const { data: exec } = await admin
        .from("fluxo_execucoes")
        .insert({
          fluxo_id: f.id,
          board_card_id: cardId,
          status: "concluida",
          estado: inicial,
          iniciada_por: userId,
        })
        .select("id")
        .single();
      if (exec)
        await rodarEGravar(
          admin,
          boardId,
          f,
          exec.id as string,
          cardId,
          inicial,
        );
    }
  } catch {
    /* o fluxo é um extra: não pode quebrar a ação do usuário */
  }
}

// ─── Webhook, agendamento e espera ──────────────────────────────────────────

/** Gera (ou troca) o segredo da URL de webhook deste fluxo. */
export async function gerarWebhookDoFluxo(
  fluxoId: string,
): Promise<Result<{ token: string }>> {
  if (!idSchema.safeParse(fluxoId).success)
    return { success: false, error: "Fluxo inválido" };
  const auth = await autorizarFluxo(fluxoId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const token = randomBytes(24).toString("hex");
  const { error } = await auth.admin
    .from("fluxos_trabalho")
    .update({ webhook_token: token, updated_at: new Date().toISOString() })
    .eq("id", fluxoId);
  if (error) return { success: false, error: error.message };
  return { success: true, data: { token } };
}

/**
 * Chamado pela rota POST /api/fluxos/webhook/[token]. O token na URL é a
 * credencial: só flui se o fluxo estiver ativo, com acionador de webhook e
 * sem etapa pendente.
 */
export async function executarFluxoPorWebhook(
  token: string,
  corpo: unknown,
): Promise<
  | { ok: true; execucaoId: string; status: StatusDaExecucao }
  | { ok: false; codigo: 400 | 404 | 409; erro: string }
> {
  if (!/^[a-f0-9]{48}$/.test(token))
    return { ok: false, codigo: 404, erro: "Webhook não encontrado" };
  const admin = await createAdminClient();
  const { data } = await admin
    .from("fluxos_trabalho")
    .select("id, nome, ativo, definicao, board_id")
    .eq("webhook_token", token)
    .maybeSingle();
  const fluxo = data as {
    id: string;
    nome: string;
    ativo: boolean;
    definicao: unknown;
    board_id: string;
  } | null;
  if (!fluxo || !fluxo.ativo)
    return { ok: false, codigo: 404, erro: "Webhook não encontrado" };
  const definicao = lerFluxo(fluxo.definicao);
  const ini = acionadorDoFluxo(definicao);
  if (
    !ini ||
    ini.passo.tipo !== "acionador" ||
    ini.passo.gatilho.tipo !== "webhook"
  ) {
    return { ok: false, codigo: 404, erro: "Webhook não encontrado" };
  }
  if (validarFluxo(definicao).length > 0) {
    return {
      ok: false,
      codigo: 409,
      erro: "O fluxo ainda tem etapas para configurar",
    };
  }
  let cardId: string | null = null;
  const pedido = (corpo as { cardId?: unknown } | null)?.cardId;
  if (typeof pedido === "string") {
    if (!idSchema.safeParse(pedido).success)
      return { ok: false, codigo: 400, erro: "cardId inválido" };
    const { data: card } = await admin
      .from("board_cards")
      .select("board_id")
      .eq("id", pedido)
      .maybeSingle();
    if ((card as { board_id: string } | null)?.board_id !== fluxo.board_id) {
      return {
        ok: false,
        codigo: 400,
        erro: "cardId não pertence a este quadro",
      };
    }
    cardId = pedido;
  }
  const variaveis = {
    ...(await variaveisDaTarefa(admin, cardId)),
    ...variaveisDoWebhook(corpo),
  };
  const inicial = estadoInicial(definicao, variaveis);
  const { data: exec, error } = await admin
    .from("fluxo_execucoes")
    .insert({
      fluxo_id: fluxo.id,
      board_card_id: cardId,
      status: "concluida",
      estado: inicial,
    })
    .select("id")
    .single();
  if (error || !exec)
    return { ok: false, codigo: 400, erro: "Não deu para iniciar o fluxo" };
  const status = await rodarEGravar(
    admin,
    fluxo.board_id,
    fluxo,
    exec.id as string,
    cardId,
    inicial,
  );
  return { ok: true, execucaoId: exec.id as string, status };
}

/**
 * Chamado pelo cron do servidor: roda os fluxos agendados que vencem hoje e
 * retoma os que estavam esperando. Exige o CRON_SECRET.
 */
export async function rodarFluxosDoRelogio(
  segredo: string,
): Promise<{ agendados: number; retomados: number; erro?: string }> {
  const esperado = process.env.CRON_SECRET ?? "";
  const igual =
    esperado.length > 0 &&
    segredo.length === esperado.length &&
    timingSafeEqual(Buffer.from(segredo), Buffer.from(esperado));
  if (!igual) return { agendados: 0, retomados: 0, erro: "Não autorizado" };

  const admin = await createAdminClient();
  const agora = new Date();
  let agendados = 0;
  let retomados = 0;
  try {
    const { data: fluxos } = await admin
      .from("fluxos_trabalho")
      .select("id, nome, definicao, board_id, ultimo_agendamento")
      .eq("ativo", true);
    for (const f of (fluxos ?? []) as {
      id: string;
      nome: string;
      definicao: unknown;
      board_id: string;
      ultimo_agendamento: string | null;
    }[]) {
      const definicao = lerFluxo(f.definicao);
      const ini = acionadorDoFluxo(definicao);
      if (
        !ini ||
        ini.passo.tipo !== "acionador" ||
        ini.passo.gatilho.tipo !== "agendado"
      )
        continue;
      if (
        !agendamentoVence(
          ini.passo.gatilho,
          agora,
          f.ultimo_agendamento ? new Date(f.ultimo_agendamento) : null,
        )
      )
        continue;
      if (validarFluxo(definicao).length > 0) continue;
      // marca antes de rodar: duas rodadas do cron no mesmo dia não duplicam
      await admin
        .from("fluxos_trabalho")
        .update({ ultimo_agendamento: agora.toISOString() })
        .eq("id", f.id);
      const inicial = estadoInicial(definicao, {});
      const { data: exec } = await admin
        .from("fluxo_execucoes")
        .insert({
          fluxo_id: f.id,
          board_card_id: null,
          status: "concluida",
          estado: inicial,
        })
        .select("id")
        .single();
      if (exec) {
        await rodarEGravar(
          admin,
          f.board_id,
          f,
          exec.id as string,
          null,
          inicial,
        );
        agendados += 1;
      }
    }

    const { data: esperando } = await admin
      .from("fluxo_execucoes")
      .select("id, fluxo_id, board_card_id, estado")
      .eq("status", "aguardando_tempo")
      .lte("retomar_em", agora.toISOString())
      .limit(50);
    for (const e of (esperando ?? []) as {
      id: string;
      fluxo_id: string;
      board_card_id: string | null;
      estado: EstadoDaExecucao;
    }[]) {
      const { data: fluxo } = await admin
        .from("fluxos_trabalho")
        .select("id, nome, definicao, board_id")
        .eq("id", e.fluxo_id)
        .maybeSingle();
      const f = fluxo as {
        id: string;
        nome: string;
        definicao: unknown;
        board_id: string;
      } | null;
      if (!f) continue;
      await rodarEGravar(
        admin,
        f.board_id,
        f,
        e.id,
        e.board_card_id,
        retomarAposEspera(e.estado, agora.toISOString()),
      );
      retomados += 1;
    }
    return { agendados, retomados };
  } catch (erro) {
    return {
      agendados,
      retomados,
      erro: erro instanceof Error ? erro.message : "Falha nos fluxos",
    };
  }
}

export async function createCard(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = createCardSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const {
    boardId,
    columnId,
    titulo,
    observacoes,
    sourceMeetingId,
    sourceChecklistItemId,
    parentCardId,
    prioridade: prioridadeInicial,
    prazo: prazoInicial,
  } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, access, board } = auth;

  if (parentCardId) {
    const { data: pai } = await admin
      .from("board_cards")
      .select("board_id, parent_card_id")
      .eq("id", parentCardId)
      .maybeSingle();
    const paiRow = pai as {
      board_id: string;
      parent_card_id: string | null;
    } | null;
    if (!paiRow || paiRow.board_id !== boardId) {
      return { success: false, error: "Atividade principal não encontrada" };
    }
    if (paiRow.parent_card_id) {
      return {
        success: false,
        error: "Uma subtarefa não pode ter subtarefas.",
      };
    }
  }

  if (!(await columnBelongsToBoard(admin, columnId, boardId))) {
    return { success: false, error: "Coluna não encontrada" };
  }
  if (sourceMeetingId) {
    const { data: meeting } = await admin
      .from("meetings")
      .select("org_id")
      .eq("id", sourceMeetingId)
      .maybeSingle();
    if ((meeting as { org_id: string } | null)?.org_id !== board.org_id) {
      return { success: false, error: "Reunião não encontrada" };
    }
  }

  const { count } = await admin
    .from("board_cards")
    .select("id", { count: "exact", head: true })
    .eq("column_id", columnId);

  const insert: Record<string, unknown> = {
    board_id: boardId,
    column_id: columnId,
    titulo,
    position: count ?? 0,
    created_by: access.user.id,
  };
  if (observacoes !== undefined) insert.observacoes = observacoes;
  if (parentCardId) insert.parent_card_id = parentCardId;
  if (prioridadeInicial) insert.prioridade = prioridadeInicial;
  if (prazoInicial) insert.prazo = prazoInicial;
  if (sourceMeetingId) insert.source_meeting_id = sourceMeetingId;
  if (sourceChecklistItemId) {
    insert.source_checklist_item_id = sourceChecklistItemId;
  }

  const { data, error } = await admin
    .from("board_cards")
    .insert(insert)
    .select("id")
    .single();

  if (error || !data)
    return { success: false, error: error?.message ?? "Erro ao criar card" };
  const cardId = data.id as string;
  await applyAutomation(admin, columnId, cardId);
  await executarRegras(admin, boardId, cardId, { tipo: "card_criado" });
  await dispararFluxosDaTarefa(
    admin,
    boardId,
    cardId,
    { tipo: "card_criado" },
    access.user.id,
  );
  void registrarAtividade(admin, cardId, access.user.id, "criada");
  if (parentCardId) {
    void registrarAtividade(admin, parentCardId, access.user.id, "subtarefa", {
      detalhe: `criou a subtarefa "${titulo}"`,
    });
  }
  void notifyClientCardChange(
    cardId,
    access.user.id,
    actorName(access.user),
    `criou o card "${titulo}"`,
  );
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: cardId } };
}

export async function updateCard(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = updateCardSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { cardId, ...rest } = parsed.data;

  const auth = await authorizeCardById(cardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, access, board } = auth;

  // Cliente só vincula o card à própria org — o nome da org vinculada aparece no card.
  if (
    access.platformRole === null &&
    rest.relatedOrgId &&
    rest.relatedOrgId !== board.org_id
  ) {
    return { success: false, error: "Sem acesso a esta organização" };
  }

  const patch: Record<string, unknown> = {};
  const { data: estadoAntes } = await admin
    .from("board_cards")
    .select("titulo, prioridade, prazo, responsavel_id")
    .eq("id", cardId)
    .maybeSingle();
  let responsaveisAntes: Set<string> | null = null;
  if (rest.responsavelId !== undefined || rest.responsavelIds !== undefined) {
    const { data: antes } = await admin
      .from("board_cards")
      .select("responsavel_id, custom_values")
      .eq("id", cardId)
      .maybeSingle();
    responsaveisAntes = new Set<string>();
    const principal = (antes?.responsavel_id as string | null) ?? null;
    if (principal) responsaveisAntes.add(principal);
    const guardados = parseStoredAssignees(
      ((antes?.custom_values as Record<string, CustomValue> | null) ?? {})[
        CARD_ASSIGNEES_KEY
      ],
    );
    for (const pessoa of guardados) responsaveisAntes.add(pessoa.userId);
  }
  if (rest.titulo !== undefined) patch.titulo = rest.titulo;
  if (rest.prioridade !== undefined) patch.prioridade = rest.prioridade;
  if (rest.responsavelId !== undefined) {
    if (
      rest.responsavelId &&
      !(await canBeAssignee(admin, board.org_id, rest.responsavelId))
    ) {
      return { success: false, error: "Esse usuário não é desta organização" };
    }
    patch.responsavel_id = rest.responsavelId;
  }
  if (rest.responsavelIds !== undefined) {
    const uniqueIds = [...new Set(rest.responsavelIds)];
    for (const userId of uniqueIds) {
      if (!(await canBeAssignee(admin, board.org_id, userId))) {
        return {
          success: false,
          error: "Esse usuário não é desta organização",
        };
      }
    }
    const people = await listOrgAssignees(admin, board.org_id);
    const byId = new Map(people.map((person) => [person.userId, person]));
    const stored = uniqueIds.flatMap((userId) => {
      const person = byId.get(userId);
      return person
        ? [{ userId: person.userId, name: person.name, kind: person.kind }]
        : [];
    });
    const { data: current } = await admin
      .from("board_cards")
      .select("custom_values")
      .eq("id", cardId)
      .maybeSingle();
    const customValues = {
      ...((current?.custom_values as Record<string, CustomValue> | null) ?? {}),
      [CARD_ASSIGNEES_KEY]: stored,
    };
    patch.responsavel_id = uniqueIds[0] ?? null;
    patch.custom_values = customValues;
  }
  if (rest.setor !== undefined) patch.setor = rest.setor;
  if (rest.dataInicial !== undefined) patch.data_inicial = rest.dataInicial;
  if (rest.prazo !== undefined) patch.prazo = rest.prazo || null;
  if (rest.relatedOrgId !== undefined) patch.related_org_id = rest.relatedOrgId;
  if (rest.observacoes !== undefined) patch.observacoes = rest.observacoes;
  if (Object.keys(patch).length === 0)
    return { success: true, data: { id: cardId } };

  const { data, error } = await admin
    .from("board_cards")
    .update(patch)
    .eq("id", cardId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  void notifyClientCardChange(
    cardId,
    access.user.id,
    actorName(access.user),
    "atualizou o card",
  );
  {
    const antes = estadoAntes as {
      titulo: string;
      prioridade: string;
      prazo: string | null;
      responsavel_id: string | null;
    } | null;
    const autor = access.user.id;
    if (antes && patch.titulo !== undefined && patch.titulo !== antes.titulo) {
      void registrarAtividade(admin, cardId, autor, "titulo", {
        de: antes.titulo,
        para: String(patch.titulo),
      });
    }
    if (
      antes &&
      patch.prioridade !== undefined &&
      patch.prioridade !== antes.prioridade
    ) {
      void registrarAtividade(admin, cardId, autor, "prioridade", {
        de: ROTULO_PRIORIDADE[antes.prioridade] ?? antes.prioridade,
        para:
          ROTULO_PRIORIDADE[String(patch.prioridade)] ??
          String(patch.prioridade),
      });
      await executarRegras(admin, board.id, cardId, {
        tipo: "prioridade_alterada",
        prioridade: patch.prioridade as "alta" | "media" | "baixa",
      });
    }
    if (antes && patch.prazo !== undefined && patch.prazo !== antes.prazo) {
      const [ano, mes, dia] = String(patch.prazo ?? "").split("-");
      void registrarAtividade(admin, cardId, autor, "prazo", {
        de: antes.prazo,
        para: patch.prazo ? `${dia}/${mes}/${ano}` : null,
      });
    }
    if (
      antes &&
      patch.responsavel_id !== undefined &&
      patch.responsavel_id !== antes.responsavel_id
    ) {
      void nomeDoUsuario(
        admin,
        (patch.responsavel_id as string | null) ?? null,
      ).then((nome) =>
        registrarAtividade(admin, cardId, autor, "responsavel", { para: nome }),
      );
    }
  }
  if (responsaveisAntes) {
    const depois = new Set<string>();
    if (rest.responsavelIds !== undefined) {
      for (const id of rest.responsavelIds) depois.add(id);
    } else if (rest.responsavelId) {
      depois.add(rest.responsavelId);
    }
    const { data: cartao } = await admin
      .from("board_cards")
      .select("titulo")
      .eq("id", cardId)
      .maybeSingle();
    const itens = [...depois]
      .filter((id) => !responsaveisAntes?.has(id))
      .flatMap((userId) => {
        const aviso = notificacaoDeAtribuicao({
          userId,
          autorId: access.user.id,
          autorNome: actorName(access.user),
          atividade: (cartao?.titulo as string | undefined) ?? "uma atividade",
          href: `/admin/atividades?card=${cardId}`,
          cardId,
        });
        return aviso ? [aviso] : [];
      });
    void criarNotificacoes(admin, itens);
    if (itens.length > 0) {
      await executarRegras(admin, board.id, cardId, {
        tipo: "responsavel_atribuido",
      });
    }
  }
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: cardId } };
}

export async function deleteCard(
  cardId: string,
): Promise<Result<{ removed: true }>> {
  const parsed = idSchema.safeParse(cardId);
  if (!parsed.success) return { success: false, error: "Card inválido" };

  const auth = await authorizeCardById(parsed.data, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.admin
    .from("board_cards")
    .delete()
    .eq("id", parsed.data)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { removed: true } };
}

// ─── Dependências e itens relacionados (migration 0057) ─────────────────────

const vincularSchema = z.object({
  cardId: z.string().guid(),
  outroCardId: z.string().guid(),
  pedido: z.enum(["bloqueada_por", "bloqueia", "relacionada"]),
});

async function rotulosDasColunas(
  admin: AdminClient,
  columnIds: string[],
): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (columnIds.length === 0) return mapa;
  const { data } = await admin
    .from("board_columns")
    .select("id, label")
    .in("id", [...new Set(columnIds)]);
  for (const col of (data ?? []) as { id: string; label: string }[]) {
    mapa.set(col.id, col.label);
  }
  return mapa;
}

/** Atividades que bloqueiam este card e ainda não foram concluídas (títulos). */
async function titulosDosBloqueadoresAbertos(
  admin: AdminClient,
  cardId: string,
): Promise<string[]> {
  try {
    const { data: links, error } = await admin
      .from("card_links")
      .select("de_card_id")
      .eq("para_card_id", cardId)
      .eq("tipo", "bloqueia");
    if (error || !links || links.length === 0) return [];
    const ids = (links as { de_card_id: string }[]).map((l) => l.de_card_id);
    const { data: cards } = await admin
      .from("board_cards")
      .select("id, titulo, column_id")
      .in("id", ids);
    const rows = (cards ?? []) as {
      id: string;
      titulo: string;
      column_id: string;
    }[];
    const rotulos = await rotulosDasColunas(
      admin,
      rows.map((c) => c.column_id),
    );
    return rows
      .filter((c) => rotulos.get(c.column_id) !== COLUNA_CONCLUIDO)
      .map((c) => c.titulo);
  } catch {
    return [];
  }
}

export async function listarVinculos(
  cardId: string,
): Promise<Result<VinculosResposta>> {
  const parsed = idSchema.safeParse(cardId);
  if (!parsed.success) return { success: false, error: "Card inválido" };
  const auth = await authorizeCardById(parsed.data);
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin } = auth;

  const { data: links, error } = await admin
    .from("card_links")
    .select("id, de_card_id, para_card_id, tipo")
    .or(`de_card_id.eq.${parsed.data},para_card_id.eq.${parsed.data}`);
  if (error) return { success: false, error: error.message };

  const vinculos: Vinculo[] = (
    (links ?? []) as {
      id: string;
      de_card_id: string;
      para_card_id: string;
      tipo: VinculoTipo;
    }[]
  ).map((l) => ({
    id: l.id,
    deCardId: l.de_card_id,
    paraCardId: l.para_card_id,
    tipo: l.tipo,
  }));
  const outrosIds = [
    ...new Set(
      vinculos.map((v) =>
        v.deCardId === parsed.data ? v.paraCardId : v.deCardId,
      ),
    ),
  ];
  const { data: cards } = outrosIds.length
    ? await admin
        .from("board_cards")
        .select("id, titulo, column_id, prazo, prioridade")
        .in("id", outrosIds)
    : { data: [] };
  const porId = new Map(
    (
      (cards ?? []) as {
        id: string;
        titulo: string;
        column_id: string;
        prazo: string | null;
        prioridade: string | null;
      }[]
    ).map((c) => [c.id, c]),
  );
  const rotulos = await rotulosDasColunas(
    admin,
    [...porId.values()].map((c) => c.column_id),
  );

  const paraTela = (v: Vinculo): VinculoDoCard[] => {
    const outroId = v.deCardId === parsed.data ? v.paraCardId : v.deCardId;
    const outro = porId.get(outroId);
    if (!outro) return [];
    const colunaLabel = rotulos.get(outro.column_id) ?? "";
    return [
      {
        linkId: v.id,
        cardId: outro.id,
        titulo: outro.titulo,
        concluido: colunaLabel === COLUNA_CONCLUIDO,
        colunaLabel,
        prazo: outro.prazo,
        prioridade: outro.prioridade,
      },
    ];
  };
  const grupos = agruparVinculos(parsed.data, vinculos);
  const bloqueadoPor = grupos.bloqueadoPor.flatMap(paraTela);
  return {
    success: true,
    data: {
      bloqueadoPor,
      bloqueia: grupos.bloqueia.flatMap(paraTela),
      relacionados: grupos.relacionados.flatMap(paraTela),
      bloqueadoresAbertos: bloqueadoPor.filter((v) => !v.concluido).length,
    },
  };
}

export async function vincularCards(
  raw: unknown,
): Promise<Result<{ linkId: string }>> {
  const parsed = vincularSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { cardId, outroCardId, pedido } = parsed.data;
  if (cardId === outroCardId) {
    return {
      success: false,
      error: "Uma atividade não pode ser ligada a ela mesma.",
    };
  }

  const auth = await authorizeCardById(cardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, board, access } = auth;

  // O outro card precisa ser da mesma organização.
  const { data: outro } = await admin
    .from("board_cards")
    .select("board_id")
    .eq("id", outroCardId)
    .maybeSingle();
  const outroBoardId = (outro as { board_id: string } | null)?.board_id;
  if (!outroBoardId)
    return { success: false, error: "Atividade não encontrada" };
  const { data: outroBoard } = await admin
    .from("boards")
    .select("org_id")
    .eq("id", outroBoardId)
    .maybeSingle();
  if ((outroBoard as { org_id: string } | null)?.org_id !== board.org_id) {
    return { success: false, error: "Atividade não encontrada" };
  }

  const novo = normalizarPedido(cardId, outroCardId, pedido);

  // Vínculos já existentes entre as duas (duplicado) e a cadeia de bloqueios
  // a partir de "para" (ciclo).
  const { data: entre } = await admin
    .from("card_links")
    .select("id, de_card_id, para_card_id, tipo")
    .or(
      `and(de_card_id.eq.${cardId},para_card_id.eq.${outroCardId}),and(de_card_id.eq.${outroCardId},para_card_id.eq.${cardId})`,
    );
  const existentes: Vinculo[] = (
    (entre ?? []) as {
      id: string;
      de_card_id: string;
      para_card_id: string;
      tipo: VinculoTipo;
    }[]
  ).map((l) => ({
    id: l.id,
    deCardId: l.de_card_id,
    paraCardId: l.para_card_id,
    tipo: l.tipo,
  }));
  if (vinculoDuplicado(existentes, novo)) {
    return {
      success: false,
      error: "Essas atividades já estão ligadas desse jeito.",
    };
  }

  if (novo.tipo === "bloqueia") {
    const cadeia: Vinculo[] = [];
    const visitados = new Set<string>();
    let fronteira = [novo.paraCardId];
    while (fronteira.length > 0 && visitados.size < 300) {
      for (const id of fronteira) visitados.add(id);
      const { data: proximos } = await admin
        .from("card_links")
        .select("id, de_card_id, para_card_id, tipo")
        .in("de_card_id", fronteira)
        .eq("tipo", "bloqueia");
      const linhas = (proximos ?? []) as {
        id: string;
        de_card_id: string;
        para_card_id: string;
        tipo: VinculoTipo;
      }[];
      for (const l of linhas) {
        cadeia.push({
          id: l.id,
          deCardId: l.de_card_id,
          paraCardId: l.para_card_id,
          tipo: l.tipo,
        });
      }
      fronteira = [...new Set(linhas.map((l) => l.para_card_id))].filter(
        (id) => !visitados.has(id),
      );
    }
    if (criaCicloDeBloqueio(cadeia, novo.deCardId, novo.paraCardId)) {
      return {
        success: false,
        error:
          "Isso criaria um ciclo: uma atividade acabaria esperando por ela mesma.",
      };
    }
  }

  const { data, error } = await admin
    .from("card_links")
    .insert({
      de_card_id: novo.deCardId,
      para_card_id: novo.paraCardId,
      tipo: novo.tipo,
      created_by: access.user.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { success: false, error: error?.message ?? "Não deu para ligar." };
  }
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { linkId: data.id as string } };
}

export async function removerVinculo(
  linkId: string,
): Promise<Result<{ removed: true }>> {
  const parsed = idSchema.safeParse(linkId);
  if (!parsed.success) return { success: false, error: "Vínculo inválido" };
  const admin = await createAdminClient();
  const { data: link } = await admin
    .from("card_links")
    .select("id, de_card_id")
    .eq("id", parsed.data)
    .maybeSingle();
  const deCardId = (link as { de_card_id: string } | null)?.de_card_id;
  if (!deCardId) return { success: false, error: "Vínculo não encontrado" };
  const auth = await authorizeCardById(deCardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { error } = await auth.admin
    .from("card_links")
    .delete()
    .eq("id", parsed.data);
  if (error) return { success: false, error: error.message };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { removed: true } };
}

export async function moveCard(raw: unknown): Promise<Result<{ id: string }>> {
  const parsed = moveCardSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { cardId, columnId, position } = parsed.data;

  const auth = await authorizeCardById(cardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, board } = auth;

  if (!(await columnBelongsToBoard(admin, columnId, board.id))) {
    return { success: false, error: "Coluna não encontrada" };
  }

  // Dependência: não conclui enquanto o que a bloqueia estiver aberto.
  const destino = await rotulosDasColunas(admin, [columnId]);
  if (destino.get(columnId) === COLUNA_CONCLUIDO) {
    const abertos = await titulosDosBloqueadoresAbertos(admin, cardId);
    if (abertos.length > 0) {
      return {
        success: false,
        error: `Esta atividade depende de "${abertos[0]}"${abertos.length > 1 ? ` e mais ${abertos.length - 1}` : ""}, que ainda não ${abertos.length > 1 ? "foram concluídas" : "foi concluída"}.`,
      };
    }
  }

  const { data: colunaAntes } = await admin
    .from("board_cards")
    .select("column_id")
    .eq("id", cardId)
    .maybeSingle();
  const concluindo = destino.get(columnId) === COLUNA_CONCLUIDO;

  let atualizado = await admin
    .from("board_cards")
    .update({
      column_id: columnId,
      position,
      concluida_em: concluindo ? new Date().toISOString() : null,
    })
    .eq("id", cardId)
    .select("id");
  // Banco ainda sem a migration 0058: move sem registrar a conclusão.
  if (atualizado.error?.message.includes("concluida_em")) {
    atualizado = await admin
      .from("board_cards")
      .update({ column_id: columnId, position })
      .eq("id", cardId)
      .select("id");
  }
  const { data, error } = atualizado;

  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  const colunaAnteriorId = (colunaAntes as { column_id: string } | null)
    ?.column_id;
  if (colunaAnteriorId && colunaAnteriorId !== columnId) {
    const rotulos = await rotulosDasColunas(admin, [
      colunaAnteriorId,
      columnId,
    ]);
    void registrarAtividade(admin, cardId, auth.access.user.id, "status", {
      de: rotulos.get(colunaAnteriorId) ?? null,
      para: rotulos.get(columnId) ?? null,
    });
  }
  await applyAutomation(admin, columnId, cardId);
  await executarRegras(admin, board.id, cardId, {
    tipo: "card_movido",
    colunaId: columnId,
  });
  await dispararFluxosDaTarefa(
    admin,
    board.id,
    cardId,
    { tipo: "card_movido", colunaId: columnId },
    auth.access.user.id,
  );
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: cardId } };
}

export async function createColumn(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = createColumnSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { boardId, label, color } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin } = auth;

  const { count } = await admin
    .from("board_columns")
    .select("id", { count: "exact", head: true })
    .eq("board_id", boardId);

  const { data, error } = await admin
    .from("board_columns")
    .insert({ board_id: boardId, label, color, position: count ?? 0 })
    .select("id")
    .single();

  if (error || !data)
    return { success: false, error: error?.message ?? "Erro ao criar coluna" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: data.id as string } };
}

/** Alterna (ou adiciona/remove) uma sub-tarefa — lê, muta o array jsonb e regrava. */
export async function toggleSubtarefa(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = toggleSubtarefaSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { cardId, subtarefaId, texto, removeId, campos } = parsed.data;

  const auth = await authorizeCardById(cardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, board } = auth;

  const { data: card, error: fetchError } = await admin
    .from("board_cards")
    .select("subtarefas")
    .eq("id", cardId)
    .single();
  if (fetchError || !card)
    return {
      success: false,
      error: fetchError?.message ?? "Card não encontrado",
    };

  let subtarefas = (card.subtarefas ?? []) as Subtarefa[];
  if (removeId) {
    subtarefas = subtarefas.filter((s) => s.id !== removeId);
  } else if (subtarefaId && parsed.data.assigneeId !== undefined) {
    let assigneeName: string | null = null;
    const assigneeId = parsed.data.assigneeId;
    if (assigneeId) {
      if (!(await canBeAssignee(admin, board.org_id, assigneeId))) {
        return {
          success: false,
          error: "Esse usuário não é desta organização",
        };
      }
      const people = await listOrgAssignees(admin, board.org_id);
      assigneeName =
        people.find((person) => person.userId === assigneeId)?.name ?? null;
    }
    subtarefas = subtarefas.map((s) =>
      s.id === subtarefaId
        ? {
            ...s,
            responsavel_id: assigneeId,
            responsavel_nome: assigneeName,
          }
        : s,
    );
  } else if (subtarefaId && campos) {
    const mudancas = camposDaSubtarefa(campos);
    subtarefas = subtarefas.map((s) =>
      s.id === subtarefaId ? { ...s, ...mudancas } : s,
    );
  } else if (subtarefaId) {
    const agora = new Date().toISOString();
    subtarefas = subtarefas.map((s) =>
      s.id === subtarefaId
        ? { ...s, done: !s.done, concluida_em: s.done ? null : agora }
        : s,
    );
  } else if (texto || campos?.texto) {
    subtarefas = [
      ...subtarefas,
      {
        id: randomUUID(),
        texto: (campos?.texto ?? texto) as string,
        done: false,
        criada_em: new Date().toISOString(),
        ...camposDaSubtarefa(campos),
      },
    ];
  }

  const { data, error } = await admin
    .from("board_cards")
    .update({ subtarefas })
    .eq("id", cardId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: cardId } };
}

export async function addComentario(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = addComentarioSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { cardId, texto, mentions } = parsed.data;

  const auth = await authorizeCardById(cardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, access } = auth;

  const { data: profile } = await admin
    .from("profiles")
    .select("full_name")
    .eq("id", access.user.id)
    .maybeSingle();
  const autorNome =
    (profile as { full_name: string | null } | null)?.full_name ?? null;

  const { data: card, error: fetchError } = await admin
    .from("board_cards")
    .select("comentarios")
    .eq("id", cardId)
    .single();
  if (fetchError || !card)
    return {
      success: false,
      error: fetchError?.message ?? "Card não encontrado",
    };

  const comentarios = [
    ...((card.comentarios ?? []) as Comentario[]),
    {
      id: randomUUID(),
      autor_id: access.user.id,
      autor_nome: autorNome ?? "—",
      texto,
      created_at: new Date().toISOString(),
      ...(mentions && mentions.length > 0 ? { mentions } : {}),
    },
  ];

  const { data: updated, error } = await admin
    .from("board_cards")
    .update({ comentarios })
    .eq("id", cardId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!updated || updated.length === 0)
    return { success: false, error: "Não encontrado" };

  const ctx = await loadCardEventContext(cardId);
  if (ctx) {
    void dispatchCardEvent({
      ...ctx,
      actorId: access.user.id,
      actorName: autorNome ?? "Alguém",
      kind: "comentario",
      detail: texto,
      entityKey: comentarios[comentarios.length - 1]?.id ?? cardId,
    });
  }
  const comentarioId = comentarios[comentarios.length - 1]?.id ?? cardId;
  if (mentions && mentions.length > 0) {
    void criarNotificacoes(
      admin,
      notificacoesDeMencao({
        ids: mentions,
        autorId: access.user.id,
        autorNome: autorNome ?? "Alguém",
        tipo: "mencao_card",
        onde: ctx?.cardTitle ?? "uma atividade",
        texto,
        href: `/admin/atividades?card=${cardId}`,
        entidadeTipo: "card_comentario",
        entidadeId: comentarioId,
      }),
    );
  }

  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: cardId } };
}

/** Cria uma propriedade personalizada no board — mesmo modelo do protótipo (PROP_TYPES). */
export async function createProperty(
  raw: unknown,
): Promise<Result<{ id: string; key: string }>> {
  const parsed = createPropertySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { boardId, label, type, options } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin } = auth;
  const key = `custom_${Date.now()}`;

  const { count } = await admin
    .from("board_properties")
    .select("id", { count: "exact", head: true })
    .eq("board_id", boardId);

  const { data, error } = await admin
    .from("board_properties")
    .insert({
      board_id: boardId,
      key,
      label,
      type,
      options:
        type === "select" || type === "multiselect" ? (options ?? []) : [],
      position: count ?? 0,
    })
    .select("id, key")
    .single();

  if (error || !data)
    return {
      success: false,
      error: error?.message ?? "Erro ao criar propriedade",
    };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return {
    success: true,
    data: { id: data.id as string, key: data.key as string },
  };
}

export async function deleteProperty(
  propertyId: string,
): Promise<Result<{ removed: true }>> {
  const parsed = idSchema.safeParse(propertyId);
  if (!parsed.success) return { success: false, error: "Propriedade inválida" };

  const auth = await authorizeBoardChild(
    "board_properties",
    parsed.data,
    "Propriedade não encontrada",
    { write: true },
  );
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.admin
    .from("board_properties")
    .delete()
    .eq("id", parsed.data)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { removed: true } };
}

/** Renomeia ou alterna a visibilidade de uma propriedade personalizada. */
export async function updateProperty(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = updatePropertySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { propertyId, ...rest } = parsed.data;

  const auth = await authorizeBoardChild(
    "board_properties",
    propertyId,
    "Propriedade não encontrada",
    { write: true },
  );
  if (!auth.ok) return { success: false, error: auth.error };

  const patch: Record<string, unknown> = {};
  if (rest.label !== undefined) patch.label = rest.label;
  if (rest.visible !== undefined) patch.visible = rest.visible;
  if (Object.keys(patch).length === 0)
    return { success: true, data: { id: propertyId } };

  const { data, error } = await auth.admin
    .from("board_properties")
    .update(patch)
    .eq("id", propertyId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: propertyId } };
}

/** Mostra/oculta um campo FIXO do card (título/status/prioridade/etc) — propriedades personalizadas usam updateProperty. */
export async function updateFieldVisibility(
  raw: unknown,
): Promise<Result<{ ok: true }>> {
  const parsed = updateFieldVisibilitySchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { boardId, fieldKey, visible } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin } = auth;

  const { data: boardRow, error: fetchError } = await admin
    .from("boards")
    .select("field_config")
    .eq("id", boardId)
    .single();
  if (fetchError || !boardRow)
    return {
      success: false,
      error: fetchError?.message ?? "Board não encontrado",
    };

  const config = { ...((boardRow.field_config ?? {}) as FieldConfig) };
  const defaultPosition = BUILTIN_FIELD_KEYS.indexOf(fieldKey);
  config[fieldKey] = {
    position: config[fieldKey]?.position ?? defaultPosition,
    visible,
  };

  const { data, error } = await admin
    .from("boards")
    .update({ field_config: config })
    .eq("id", boardId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { ok: true } };
}

/** Reordena a lista UNIFICADA de campos fixos + propriedades personalizadas — mesma lista arrastável do protótipo (state.properties). */
export async function reorderBoardFields(
  raw: unknown,
): Promise<Result<{ ok: true }>> {
  const parsed = reorderFieldsSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { boardId, order } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin } = auth;

  const { data: boardRow, error: fetchError } = await admin
    .from("boards")
    .select("field_config")
    .eq("id", boardId)
    .single();
  if (fetchError || !boardRow)
    return {
      success: false,
      error: fetchError?.message ?? "Board não encontrado",
    };

  const config = { ...((boardRow.field_config ?? {}) as FieldConfig) };
  const customUpdates: { key: string; position: number }[] = [];

  order.forEach((item, position) => {
    if (item.kind === "builtin") {
      config[item.key] = {
        visible: config[item.key]?.visible ?? true,
        position,
      };
    } else {
      customUpdates.push({ key: item.key, position });
    }
  });

  const [boardResult, ...propResults] = await Promise.all([
    admin
      .from("boards")
      .update({ field_config: config })
      .eq("id", boardId)
      .select("id"),
    ...customUpdates.map((u) =>
      admin
        .from("board_properties")
        .update({ position: u.position })
        .eq("board_id", boardId)
        .eq("key", u.key)
        .select("id"),
    ),
  ]);
  if (boardResult.error)
    return { success: false, error: boardResult.error.message };
  if (!boardResult.data || boardResult.data.length === 0)
    return { success: false, error: "Não encontrado" };
  const failed = propResults.find((r) => r.error);
  if (failed?.error) return { success: false, error: failed.error.message };

  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { ok: true } };
}

export async function renameColumn(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = renameColumnSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const auth = await authorizeBoardChild(
    "board_columns",
    parsed.data.columnId,
    "Coluna não encontrada",
    { write: true },
  );
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.admin
    .from("board_columns")
    .update({ label: parsed.data.label })
    .eq("id", parsed.data.columnId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: parsed.data.columnId } };
}

/** Só permite excluir coluna vazia — cards precisam ser movidos/excluídos antes. */
export async function deleteColumn(
  columnId: string,
): Promise<Result<{ removed: true }>> {
  const parsed = idSchema.safeParse(columnId);
  if (!parsed.success) return { success: false, error: "Coluna inválida" };

  const auth = await authorizeBoardChild(
    "board_columns",
    parsed.data,
    "Coluna não encontrada",
    { write: true },
  );
  if (!auth.ok) return { success: false, error: auth.error };
  // Mesma regra da RLS board_columns_delete: só platform_admin.
  if (auth.access.platformRole !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores da plataforma podem excluir colunas.",
    };
  }
  const { admin } = auth;

  const { count } = await admin
    .from("board_cards")
    .select("id", { count: "exact", head: true })
    .eq("column_id", parsed.data);
  if ((count ?? 0) > 0) {
    return {
      success: false,
      error: "Mova ou exclua os cards desta coluna antes de excluí-la.",
    };
  }

  const { data, error } = await admin
    .from("board_columns")
    .delete()
    .eq("id", parsed.data)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { removed: true } };
}

/** Regrava a posição de todas as colunas a partir da ordem recebida. */
export async function reorderColumns(
  raw: unknown,
): Promise<Result<{ ok: true }>> {
  const parsed = reorderColumnsSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { boardId, orderedIds } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin } = auth;

  const { data: cols, error: colsError } = await admin
    .from("board_columns")
    .select("id")
    .eq("board_id", boardId);
  if (colsError) return { success: false, error: colsError.message };
  const own = new Set(((cols ?? []) as { id: string }[]).map((c) => c.id));
  if (orderedIds.some((id) => !own.has(id))) {
    return { success: false, error: "Coluna não encontrada" };
  }

  const results = await Promise.all(
    orderedIds.map((id, position) =>
      admin
        .from("board_columns")
        .update({ position })
        .eq("id", id)
        .eq("board_id", boardId),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { success: false, error: failed.error.message };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { ok: true } };
}

/** Lista as regras de automação de um board (uma por coluna, no máximo). */
export async function listAutomations(
  boardId: string,
): Promise<Result<BoardAutomation[]>> {
  const parsed = idSchema.safeParse(boardId);
  if (!parsed.success) return { success: false, error: "Lista inválida" };

  const auth = await authorizeBoard(parsed.data);
  if (!auth.ok) return { success: false, error: auth.error };
  if (auth.access.platformRole === null)
    return { success: false, error: STAFF_ONLY };

  const { data, error } = await auth.admin
    .from("board_automations")
    .select(
      "id, board_id, column_id, set_prioridade, set_responsavel_id, ativo, responsavel:profiles!board_automations_set_responsavel_id_fkey ( full_name )",
    )
    .eq("board_id", parsed.data)
    .order("created_at", { ascending: true });

  if (error) return { success: false, error: error.message };
  const rows = (data ?? []) as unknown as Array<{
    id: string;
    board_id: string;
    column_id: string;
    set_prioridade: BoardAutomation["set_prioridade"];
    set_responsavel_id: string | null;
    ativo: boolean;
    responsavel: { full_name: string | null } | null;
  }>;
  return {
    success: true,
    data: rows.map((r) => ({
      id: r.id,
      board_id: r.board_id,
      column_id: r.column_id,
      set_prioridade: r.set_prioridade,
      set_responsavel_id: r.set_responsavel_id,
      set_responsavel_nome: r.responsavel?.full_name ?? null,
      ativo: r.ativo,
    })),
  };
}

/** Cria uma regra "ao entrar nesta coluna, define prioridade/responsável". */
export async function createAutomation(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = createAutomationSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { boardId, columnId, setPrioridade, setResponsavelId } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  if (auth.access.platformRole === null)
    return { success: false, error: STAFF_ONLY };
  const { admin } = auth;

  if (!(await columnBelongsToBoard(admin, columnId, boardId))) {
    return { success: false, error: "Coluna não encontrada" };
  }

  const { data, error } = await admin
    .from("board_automations")
    .insert({
      board_id: boardId,
      column_id: columnId,
      set_prioridade: setPrioridade ?? null,
      set_responsavel_id: setResponsavelId ?? null,
    })
    .select("id")
    .single();

  if (error || !data)
    return {
      success: false,
      error: error?.message ?? "Erro ao criar automação",
    };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: data.id as string } };
}

export async function toggleAutomation(
  automationId: string,
  ativo: boolean,
): Promise<Result<{ id: string }>> {
  const parsed = toggleAutomationSchema.safeParse({ automationId, ativo });
  if (!parsed.success) return { success: false, error: "Dados inválidos" };

  const auth = await authorizeBoardChild(
    "board_automations",
    parsed.data.automationId,
    "Automação não encontrada",
    { write: true },
  );
  if (!auth.ok) return { success: false, error: auth.error };
  if (auth.access.platformRole === null)
    return { success: false, error: STAFF_ONLY };

  const { data, error } = await auth.admin
    .from("board_automations")
    .update({ ativo: parsed.data.ativo })
    .eq("id", parsed.data.automationId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: parsed.data.automationId } };
}

export async function deleteAutomation(
  automationId: string,
): Promise<Result<{ removed: true }>> {
  const parsed = idSchema.safeParse(automationId);
  if (!parsed.success) return { success: false, error: "Automação inválida" };

  const auth = await authorizeBoardChild(
    "board_automations",
    parsed.data,
    "Automação não encontrada",
    { write: true },
  );
  if (!auth.ok) return { success: false, error: auth.error };
  if (auth.access.platformRole === null)
    return { success: false, error: STAFF_ONLY };

  const { data, error } = await auth.admin
    .from("board_automations")
    .delete()
    .eq("id", parsed.data)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { removed: true } };
}

/** Cria vários cards de uma vez, uma linha por título — usado pelo importador de dados. */
export async function bulkCreateCards(
  raw: unknown,
): Promise<Result<{ count: number }>> {
  const parsed = bulkCreateCardsSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { boardId, columnId, titles } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin, access } = auth;

  if (!(await columnBelongsToBoard(admin, columnId, boardId))) {
    return { success: false, error: "Coluna não encontrada" };
  }

  const { count } = await admin
    .from("board_cards")
    .select("id", { count: "exact", head: true })
    .eq("column_id", columnId);
  const base = count ?? 0;

  const { error } = await admin.from("board_cards").insert(
    titles.map((titulo, i) => ({
      board_id: boardId,
      column_id: columnId,
      titulo,
      position: base + i,
      created_by: access.user.id,
    })),
  );

  if (error) return { success: false, error: error.message };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { count: titles.length } };
}

type DashboardCardRow = {
  column_id: string;
  prazo: string | null;
  setor: string | null;
  responsavel_id: string | null;
};

const DASHBOARD_PAGE = 1000;

/** Resumo agregado dos cards de um módulo (Atividades ou CRM) da org (total, concluídos, atrasados, por setor, por responsável). */
export async function getAtividadesDashboard(
  orgId: string,
  module: "atividades" | "crm" = "atividades",
): Promise<
  Result<{
    total_cards: number;
    concluidos: number;
    atrasados: number;
    por_setor: Record<string, number>;
    por_responsavel: Record<string, number>;
  }>
> {
  const parsed = listBoardsSchema.safeParse({ orgId, module });
  if (!parsed.success) return { success: false, error: "Organização inválida" };

  const auth = await authorizeOrg(parsed.data.orgId);
  if (!auth.ok) return { success: false, error: auth.error };

  const admin = await createAdminClient();
  let boardsQuery = admin
    .from("boards")
    .select("id")
    .eq("org_id", parsed.data.orgId)
    .eq("module", parsed.data.module);
  if (!canSeeAdminOnly(auth.access)) {
    boardsQuery = boardsQuery.neq("kind", "admin_only");
  }
  const { data: boards, error: boardsError } = await boardsQuery;
  if (boardsError) return { success: false, error: boardsError.message };
  const boardIds = ((boards ?? []) as { id: string }[]).map((b) => b.id);

  const empty = {
    total_cards: 0,
    concluidos: 0,
    atrasados: 0,
    por_setor: {},
    por_responsavel: {},
  };
  if (boardIds.length === 0) return { success: true, data: empty };

  // Paginado: o PostgREST corta em 1000 linhas por request.
  const cards: DashboardCardRow[] = [];
  for (let from = 0; ; from += DASHBOARD_PAGE) {
    const { data, error } = await admin
      .from("board_cards")
      .select("column_id, prazo, setor, responsavel_id")
      .in("board_id", boardIds)
      .order("id", { ascending: true })
      .range(from, from + DASHBOARD_PAGE - 1);
    if (error) return { success: false, error: error.message };
    const page = (data ?? []) as DashboardCardRow[];
    cards.push(...page);
    if (page.length < DASHBOARD_PAGE) break;
  }
  if (cards.length === 0) return { success: true, data: empty };

  const { data: columns, error: columnsError } = await admin
    .from("board_columns")
    .select("id, label")
    .in("board_id", boardIds);
  if (columnsError) return { success: false, error: columnsError.message };
  const labelById = new Map(
    ((columns ?? []) as { id: string; label: string }[]).map((c) => [
      c.id,
      c.label,
    ]),
  );

  const responsavelIds = [
    ...new Set(
      cards
        .map((c) => c.responsavel_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const nameById = new Map<string, string | null>();
  if (responsavelIds.length > 0) {
    const { data: profiles, error: profilesError } = await admin
      .from("profiles")
      .select("id, full_name")
      .in("id", responsavelIds);
    if (profilesError) return { success: false, error: profilesError.message };
    for (const p of (profiles ?? []) as {
      id: string;
      full_name: string | null;
    }[]) {
      nameById.set(p.id, p.full_name);
    }
  }

  // current_date do Postgres (UTC no Supabase).
  const today = new Date().toISOString().slice(0, 10);
  let concluidos = 0;
  let atrasados = 0;
  const porSetor: Record<string, number> = {};
  const porResponsavel: Record<string, number> = {};

  for (const card of cards) {
    // Mesmo INNER JOIN do RPC: card sem coluna existente não conta.
    const label = labelById.get(card.column_id);
    if (label === undefined) continue;
    if (/conclu/i.test(label)) concluidos += 1;
    if (
      card.prazo &&
      card.prazo.slice(0, 10) < today &&
      !/conclu|cancel/i.test(label)
    ) {
      atrasados += 1;
    }
    if (card.setor !== null) {
      porSetor[card.setor] = (porSetor[card.setor] ?? 0) + 1;
    }
    const nome =
      (card.responsavel_id ? nameById.get(card.responsavel_id) : null) ??
      "Sem responsável";
    porResponsavel[nome] = (porResponsavel[nome] ?? 0) + 1;
  }

  const total = cards.filter((c) => labelById.has(c.column_id)).length;

  return {
    success: true,
    data: {
      total_cards: total,
      concluidos,
      atrasados,
      por_setor: porSetor,
      por_responsavel: porResponsavel,
    },
  };
}

/** Grava o valor de uma propriedade personalizada num card (merge no jsonb). */
export async function updateCardCustomValue(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = updateCardCustomValueSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { cardId, propertyKey, value } = parsed.data;

  const auth = await authorizeCardById(cardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin } = auth;

  const { data: card, error: fetchError } = await admin
    .from("board_cards")
    .select("custom_values")
    .eq("id", cardId)
    .single();
  if (fetchError || !card)
    return {
      success: false,
      error: fetchError?.message ?? "Card não encontrado",
    };

  const customValues = {
    ...((card.custom_values ?? {}) as Record<string, CustomValue>),
    [propertyKey]: value,
  };

  const { data, error } = await admin
    .from("board_cards")
    .update({ custom_values: customValues })
    .eq("id", cardId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { id: cardId } };
}

/** Atualiza filtros/ordenação/agrupamento/regras de cor do board (merge parcial no jsonb). */
export async function updateBoardViewConfig(
  raw: unknown,
): Promise<Result<{ ok: true }>> {
  const parsed = updateViewConfigSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { boardId, patch } = parsed.data;

  const auth = await authorizeBoard(boardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  const { admin } = auth;

  const { data: boardRow, error: fetchError } = await admin
    .from("boards")
    .select("view_config")
    .eq("id", boardId)
    .single();
  if (fetchError || !boardRow)
    return {
      success: false,
      error: fetchError?.message ?? "Board não encontrado",
    };

  const current = normalizeViewConfig(
    boardRow.view_config as Partial<BoardViewConfig> | null,
  );
  const next: BoardViewConfig = { ...current, ...patch } as BoardViewConfig;

  const { data, error } = await admin
    .from("boards")
    .update({ view_config: next })
    .eq("id", boardId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/atividades");
  revalidatePath("/admin/crm");
  return { success: true, data: { ok: true } };
}

/** Converte um card de CRM (lead/parceiro) num cliente real — cria o acesso e vincula o card via related_org_id. */
export async function convertCardToClient(
  raw: unknown,
): Promise<Result<{ orgId: string; slug: string; warnings: string[] }>> {
  const parsed = convertCardToClientSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const { cardId, ownerEmail } = parsed.data;

  const auth = await authorizeCardById(cardId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };
  if (auth.access.platformRole === null)
    return { success: false, error: STAFF_ONLY };
  const { admin } = auth;

  const { data: card, error: cardError } = await admin
    .from("board_cards")
    .select("titulo")
    .eq("id", cardId)
    .single();
  if (cardError || !card)
    return {
      success: false,
      error: cardError?.message ?? "Card não encontrado",
    };

  const result = await createClientAccount({
    name: card.titulo,
    email: ownerEmail,
    organizationName: card.titulo,
    additionalMembers: [],
  });
  if (!result.success) return { success: false, error: result.error };

  const { data: linked, error: updateError } = await admin
    .from("board_cards")
    .update({ related_org_id: result.orgId })
    .eq("id", cardId)
    .select("id");
  if (updateError || !linked || linked.length === 0) {
    return {
      success: false,
      error: `Cliente criado, mas falhou ao vincular o card: ${updateError?.message ?? "Não encontrado"}`,
    };
  }

  revalidatePath("/admin/crm");
  revalidatePath("/admin/clientes");
  return {
    success: true,
    data: { orgId: result.orgId, slug: result.slug, warnings: result.warnings },
  };
}
