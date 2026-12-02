import type { BoardViewConfig } from "@/types/board-view";
import type { Checklist } from "@/lib/boards/checklists";

export type Prioridade = "alta" | "media" | "baixa";

export const PRIORIDADE_LABELS: Record<Prioridade, string> = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};

export interface Subtarefa {
  id: string;
  texto: string;
  done: boolean;
  responsavel_id?: string | null;
  responsavel_nome?: string | null;
  /** Datas no formato AAAA-MM-DD. */
  prazo?: string | null;
  data_inicial?: string | null;
  prioridade?: Prioridade | null;
  /** Datas ISO completas, gravadas pelo servidor. */
  criada_em?: string | null;
  concluida_em?: string | null;
}

export interface Comentario {
  id: string;
  autor_id: string | null;
  autor_nome: string;
  texto: string;
  created_at: string;
  mentions?: string[];
}

export interface CardAssignee {
  userId: string;
  name: string;
  kind?: "staff" | "member";
}

export interface CardFile {
  id: string;
  name: string;
  mime_type: string | null;
  web_view_link: string;
  uploaded_by: string | null;
  created_at: string;
}

export interface BoardColumn {
  id: string;
  label: string;
  color: string;
  position: number;
}

export type PropertyType =
  | "text"
  | "number"
  | "date"
  | "select"
  | "multiselect"
  | "checkbox"
  | "url"
  | "email"
  | "phone";

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  text: "Texto",
  number: "Número",
  date: "Data",
  select: "Seleção única",
  multiselect: "Seleção múltipla",
  checkbox: "Caixa de seleção",
  url: "Link",
  email: "Email",
  phone: "Telefone",
};

export interface BoardProperty {
  id: string;
  key: string;
  label: string;
  type: PropertyType;
  options: string[];
  position: number;
  visible: boolean;
}

export type CustomValue = string | number | boolean | string[] | null;

export interface BoardCard {
  id: string;
  column_id: string;
  titulo: string;
  prioridade: Prioridade;
  responsavel_id: string | null;
  responsavel_nome: string | null;
  responsaveis: CardAssignee[];
  setor: string | null;
  prazo: string | null;
  related_org_id: string | null;
  related_org_name: string | null;
  observacoes: string | null;
  subtarefas: Subtarefa[];
  comentarios: Comentario[];
  arquivos: CardFile[];
  bloqueada_por: string | null;
  position: number;
  custom_values: Record<string, CustomValue>;
  /** Preenchido quando o cartão é subtarefa de outro. */
  parent_card_id: string | null;
  checklists: Checklist[];
  data_inicial: string | null;
  concluida_em: string | null;
  created_at: string | null;
}

export interface BuiltinFieldConfig {
  position: number;
  visible: boolean;
}

export type FieldConfig = Record<string, BuiltinFieldConfig>;

/** Campos fixos do card — mesma lista arrastável/ocultável das propriedades personalizadas no protótipo (state.properties), só não têm exclusão. */
export const BUILTIN_FIELDS: { key: string; label: string }[] = [
  { key: "titulo", label: "Título" },
  { key: "status", label: "Status" },
  { key: "prioridade", label: "Prioridade" },
  { key: "responsavel", label: "Responsável" },
  { key: "setor", label: "Setor" },
  { key: "prazo", label: "Prazo" },
  { key: "cliente", label: "Cliente" },
];

export type BoardModule = "atividades" | "crm";

export type BoardKind = "standard" | "admin_only";

export interface Board {
  id: string;
  org_id: string;
  name: string;
  module: BoardModule;
  kind: BoardKind;
  icon: string;
  color: string;
  columns: BoardColumn[];
  /** Só os cartões de primeiro nível (as colunas do kanban). */
  cards: BoardCard[];
  /** Subtarefas: cartões com parent_card_id, fora das colunas. */
  subcards: BoardCard[];
  properties: BoardProperty[];
  field_config: FieldConfig;
  view_config: BoardViewConfig;
}

export interface BoardAutomation {
  id: string;
  board_id: string;
  column_id: string;
  set_prioridade: Prioridade | null;
  set_responsavel_id: string | null;
  set_responsavel_nome: string | null;
  ativo: boolean;
}
