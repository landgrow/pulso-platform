import "server-only";
import { z } from "zod";
import { paginaSchema } from "@/lib/integracoes/conectores/conta-azul-mapa";
import type { TipoParcela } from "@/lib/integracoes/conectores/conta-azul-mapa";

/**
 * Conta Azul (API v2). Endereços e campos conferidos na documentação oficial
 * (developers.contaazul.com) em 02/12/2026:
 * - autorização: https://login.contaazul.com/#/oauth/authorize
 * - troca e renovação de token: POST https://api-v2.contaazul.com/oauth/token,
 *   com `Authorization: Basic base64(client_id:client_secret)`
 * - access token vale 1 hora; o refresh token é trocado a CADA renovação
 * - financeiro: GET /v1/financeiro/eventos-financeiros/contas-a-{receber|pagar}/buscar
 * - revogação: DELETE /oauth/connections/{id_empresa}
 *
 * O escopo é fixo no Conta Azul e dá permissão de administrador. O PULSO só usa
 * chamadas de leitura (GET), nunca cria nem altera nada na conta do cliente.
 *
 * Ainda NÃO testado contra uma conta real: o formato do filtro
 * `data_alteracao_de` e o tamanho máximo de página não estão na documentação.
 */

const API = "https://api-v2.contaazul.com";
const AUTORIZACAO = "https://login.contaazul.com/#/oauth/authorize";
const ESCOPO = "openid profile aws.cognito.signin.user.admin";
const TAMANHO_PAGINA = 50;
const LIMITE_PAGINAS = 100;

export class ErroAcessoRevogado extends Error {
  constructor(public readonly motivo: string) {
    super("O acesso do PULSO à conta do Conta Azul foi encerrado.");
    this.name = "ErroAcessoRevogado";
  }
}

export interface TokensContaAzul {
  access_token: string;
  refresh_token: string;
  /** Segundos até o access token expirar. */
  expires_in: number;
}

const tokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
});

function clientId(): string {
  return process.env.CONTA_AZUL_CLIENT_ID ?? "";
}
function clientSecret(): string {
  return process.env.CONTA_AZUL_CLIENT_SECRET ?? "";
}

export function contaAzulConfigurado(): boolean {
  return Boolean(clientId() && clientSecret());
}

export function contaAzulRedirectUri(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  return `${base}/api/integracoes/conta_azul/callback`;
}

export function urlAutorizacaoContaAzul(state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId(),
    redirect_uri: contaAzulRedirectUri(),
    state,
    scope: ESCOPO,
  });
  // A parte depois do "#" é de propósito: o login do Conta Azul é uma página
  // de navegador, e os parâmetros vêm depois da rota.
  return `${AUTORIZACAO}?${params.toString()}`;
}

function cabecalhoBasic(): string {
  return `Basic ${Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64")}`;
}

const esperar = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Tenta de novo em limite de requisições (429) e falha temporária (502/503). */
async function chamar(url: string, init: RequestInit): Promise<Response> {
  let ultima: Response | null = null;
  for (let tentativa = 0; tentativa < 4; tentativa += 1) {
    const resposta = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(20_000),
    });
    if (![429, 502, 503].includes(resposta.status)) return resposta;
    ultima = resposta;
    const espera = Number(resposta.headers.get("retry-after"));
    await esperar(
      Number.isFinite(espera) && espera > 0
        ? Math.min(espera, 20) * 1000
        : 1000 * 2 ** tentativa,
    );
  }
  return ultima as Response;
}

async function pedirToken(corpo: URLSearchParams): Promise<TokensContaAzul> {
  const resposta = await chamar(`${API}/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: cabecalhoBasic(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: corpo,
  });
  if (!resposta.ok) {
    if (resposta.status === 400) {
      const erro = (await resposta.json().catch(() => null)) as {
        error?: string;
        error_subtype?: string;
      } | null;
      if (
        erro?.error === "invalid_grant" &&
        (erro.error_subtype === "access_revoked" ||
          erro.error_subtype === "invalid_refresh_token")
      ) {
        throw new ErroAcessoRevogado(erro.error_subtype);
      }
    }
    // Nunca repetir o corpo da resposta: pode ter dado da conta.
    throw new Error(
      `Conta Azul recusou a autorização (HTTP ${resposta.status}).`,
    );
  }
  return tokensSchema.parse(await resposta.json());
}

export function trocarCodigoContaAzul(code: string): Promise<TokensContaAzul> {
  return pedirToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: contaAzulRedirectUri(),
    }),
  );
}

export function renovarTokenContaAzul(
  refreshToken: string,
): Promise<TokensContaAzul> {
  return pedirToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );
}

async function get(accessToken: string, caminho: string): Promise<unknown> {
  const resposta = await chamar(`${API}${caminho}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (resposta.status === 401) throw new ErroAcessoRevogado("token_invalido");
  if (!resposta.ok) {
    throw new Error(`Conta Azul respondeu HTTP ${resposta.status}.`);
  }
  return resposta.json();
}

const contaConectadaSchema = z.object({ id_empresa: z.string().min(1) });

/** Identificador da empresa conectada (necessário para revogar o acesso depois). */
export async function buscarIdEmpresa(
  accessToken: string,
): Promise<string | null> {
  try {
    const dados = await get(accessToken, "/v1/pessoas/conta-conectada");
    const lido = contaConectadaSchema.safeParse(dados);
    return lido.success ? lido.data.id_empresa : null;
  } catch {
    return null;
  }
}

/** Encerra o acesso no lado do Conta Azul. Idempotente (204 também se já revogado). */
export async function revogarContaAzul(
  accessToken: string,
  idEmpresa: string,
): Promise<boolean> {
  const resposta = await chamar(
    `${API}/oauth/connections/${encodeURIComponent(idEmpresa)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` } },
  );
  return resposta.status === 204;
}

export interface FiltroParcelas {
  /** Janela obrigatória de vencimento (YYYY-MM-DD). */
  vencimentoDe: string;
  vencimentoAte: string;
  /** Só o que mudou desde este instante (ISO 8601). */
  alteradoDesde?: string;
}

export interface ResultadoBusca {
  itens: unknown[];
  /** false quando o limite de páginas cortou a busca. */
  completo: boolean;
}

export async function buscarParcelas(
  accessToken: string,
  tipo: TipoParcela,
  filtro: FiltroParcelas,
): Promise<ResultadoBusca> {
  const caminho =
    tipo === "receber"
      ? "/v1/financeiro/eventos-financeiros/contas-a-receber/buscar"
      : "/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar";
  const itens: unknown[] = [];
  for (let pagina = 1; pagina <= LIMITE_PAGINAS; pagina += 1) {
    const params = new URLSearchParams({
      pagina: String(pagina),
      tamanho_pagina: String(TAMANHO_PAGINA),
      data_vencimento_de: filtro.vencimentoDe,
      data_vencimento_ate: filtro.vencimentoAte,
    });
    if (filtro.alteradoDesde) {
      params.set("data_alteracao_de", filtro.alteradoDesde);
    }
    const lida = paginaSchema.parse(
      await get(accessToken, `${caminho}?${params}`),
    );
    itens.push(...lida.itens);
    const acabou =
      lida.itens.length < TAMANHO_PAGINA ||
      (lida.itens_totais !== undefined && itens.length >= lida.itens_totais);
    if (acabou) return { itens, completo: true };
  }
  return { itens, completo: false };
}
