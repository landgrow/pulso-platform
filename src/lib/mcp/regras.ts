/** Regras de quem pode usar a conexão do Claude. Sem acesso a banco. */
export const RECURSO_CONECTOR = "conector_claude";
export const VALIDADE_DIAS = 7;

/** `MCP_EMAILS_LIBERADOS`, separados por vírgula. Vazio = ninguém. */
export function emailLiberado(
  email: string | null | undefined,
  lista: string | undefined = process.env.MCP_EMAILS_LIBERADOS,
): boolean {
  if (!email) return false;
  return (lista ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .includes(email.toLowerCase());
}

export interface Decisao {
  action: string;
  created_at: string;
}

/** Vale se a última decisão foi autorizar e ainda não passou o prazo. */
export function autorizacaoVale(
  ultima: Decisao | null | undefined,
  agora: number = Date.now(),
): boolean {
  if (ultima?.action !== "autorizou") return false;
  const idade = agora - new Date(ultima.created_at).getTime();
  return idade >= -60_000 && idade < VALIDADE_DIAS * 24 * 60 * 60 * 1000;
}

/** Só devolve o código de autorização para os endereços do Claude. */
export function enderecoDoClaude(endereco: string): boolean {
  try {
    const url = new URL(endereco);
    return (
      url.protocol === "https:" &&
      (url.hostname === "claude.ai" || url.hostname === "claude.com")
    );
  } catch {
    return false;
  }
}

/** Endereço pelo qual o Claude chegou; `request.url` traz o host interno. */
export function origemPublica(request: Request): string {
  const url = new URL(request.url);
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const protocolo = request.headers.get("x-forwarded-proto");
  return `${protocolo ? `${protocolo}:` : url.protocol}//${host ?? url.host}`;
}
