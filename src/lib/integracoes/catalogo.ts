/**
 * Catálogo das integrações com sistemas do cliente. Sem segredo e sem
 * server-only: a tela usa estes textos.
 */

export const MODULOS = ["financeiro", "crm", "suporte", "tarefas"] as const;
export type Modulo = (typeof MODULOS)[number];

export const MODOS = ["nativo", "integrado", "desligado"] as const;
export type ModoModulo = (typeof MODOS)[number];

/** Sem escolha gravada. Financeiro só aparece para empresa que a equipe liberar. */
export const MODO_PADRAO: Record<Modulo, ModoModulo> = {
  financeiro: "desligado",
  crm: "nativo",
  suporte: "nativo",
  tarefas: "nativo",
};

export const MODULO_ROTULO: Record<Modulo, string> = {
  financeiro: "Financeiro",
  crm: "CRM / Vendas",
  suporte: "Suporte",
  tarefas: "Tarefas",
};

export const MODO_ROTULO: Record<ModoModulo, string> = {
  nativo: "Usar o do PULSO",
  integrado: "Integrar com o sistema do cliente",
  desligado: "Desligado",
};

export const PROVEDORES = [
  "conta_azul",
  "omie",
  "asaas",
  "rd_station_crm",
  "pipedrive",
  "kommo",
  "hubspot",
  "salesforce",
  "zendesk",
  "atlassian",
  "zapier",
] as const;
export type Provedor = (typeof PROVEDORES)[number];

export type CategoriaIntegracao = Modulo | "hub";
export type MetodoAcesso = "oauth" | "chave" | "entrada";

export interface ProvedorInfo {
  id: Provedor;
  nome: string;
  categoria: CategoriaIntegracao;
  acesso: MetodoAcesso;
  /** Conector já escrito. Os demais aparecem como "em breve". */
  disponivel: boolean;
  /** O que o PULSO lê. Mostrado ao cliente antes de conectar. */
  leitura: string;
  /** O que o PULSO NÃO guarda. Mostrado ao cliente antes de conectar. */
  naoGuarda: string;
}

const NAO_GUARDA_PADRAO =
  "Não guardamos CPF, CNPJ, e-mail, telefone, endereço, dados bancários nem o nome de pessoas. Quem pagou ou recebeu vira um código irreversível.";

export const CATALOGO: ProvedorInfo[] = [
  {
    id: "conta_azul",
    nome: "Conta Azul",
    categoria: "financeiro",
    acesso: "oauth",
    disponivel: true,
    leitura:
      "Contas a pagar e a receber: valores, vencimentos, status e categoria.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "omie",
    nome: "Omie",
    categoria: "financeiro",
    acesso: "chave",
    disponivel: false,
    leitura: "Contas a pagar e a receber.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "asaas",
    nome: "Asaas",
    categoria: "financeiro",
    acesso: "chave",
    disponivel: false,
    leitura: "Cobranças e recebimentos.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "rd_station_crm",
    nome: "RD Station CRM",
    categoria: "crm",
    acesso: "oauth",
    disponivel: false,
    leitura: "Negócios, etapas e valores do funil.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "pipedrive",
    nome: "Pipedrive",
    categoria: "crm",
    acesso: "oauth",
    disponivel: false,
    leitura: "Negócios, etapas e valores do funil.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "kommo",
    nome: "Kommo",
    categoria: "crm",
    acesso: "oauth",
    disponivel: false,
    leitura: "Negócios, etapas e valores do funil.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "hubspot",
    nome: "HubSpot",
    categoria: "crm",
    acesso: "oauth",
    disponivel: false,
    leitura: "Negócios, etapas e valores do funil.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "salesforce",
    nome: "Salesforce",
    categoria: "crm",
    acesso: "oauth",
    disponivel: false,
    leitura: "Oportunidades, etapas e valores do funil.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "zendesk",
    nome: "Zendesk",
    categoria: "suporte",
    acesso: "oauth",
    disponivel: false,
    leitura: "Volume, status e tempo de resposta dos chamados.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "atlassian",
    nome: "Atlassian (Jira)",
    categoria: "tarefas",
    acesso: "oauth",
    disponivel: false,
    leitura: "Tarefas, status e prazos.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
  {
    id: "zapier",
    nome: "Zapier",
    categoria: "hub",
    acesso: "entrada",
    disponivel: false,
    leitura: "Dados que o Zapier enviar para o PULSO.",
    naoGuarda: NAO_GUARDA_PADRAO,
  },
];

export function provedorInfo(id: string): ProvedorInfo | null {
  return CATALOGO.find((p) => p.id === id) ?? null;
}

export function ehProvedor(valor: string): valor is Provedor {
  return (PROVEDORES as readonly string[]).includes(valor);
}

export function ehModulo(valor: string): valor is Modulo {
  return (MODULOS as readonly string[]).includes(valor);
}

export function ehModo(valor: string): valor is ModoModulo {
  return (MODOS as readonly string[]).includes(valor);
}
