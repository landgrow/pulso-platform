import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "crypto";

/**
 * Segurança das integrações: criptografia dos segredos e pseudonimização.
 *
 * - Segredos (tokens OAuth, chaves de API) ficam em AES-256-GCM. A chave vem de
 *   INTEGRATIONS_ENC_KEY (32 bytes em base64) e nunca sai do servidor.
 * - O texto criptografado fica preso à conexão (AAD = id da conexão): copiar o
 *   valor de uma conexão para outra faz a leitura falhar.
 * - Pseudonimização: quem pagou/recebeu vira um HMAC por empresa. Dá para
 *   agrupar ("mesmo cliente") sem guardar nome, CPF ou CNPJ.
 */

const PREFIXO = "v1";

function chave(): Buffer {
  const bruta = process.env.INTEGRATIONS_ENC_KEY ?? "";
  const buf = Buffer.from(bruta, "base64");
  if (buf.length !== 32) {
    throw new Error(
      "INTEGRATIONS_ENC_KEY ausente ou inválida (precisa de 32 bytes em base64).",
    );
  }
  return buf;
}

export function chaveDeIntegracaoConfigurada(): boolean {
  try {
    chave();
    return true;
  } catch {
    return false;
  }
}

export function criptografarSegredo(
  segredo: Record<string, unknown>,
  aad: string,
): string {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave(), iv);
  cifra.setAAD(Buffer.from(aad, "utf8"));
  const dados = Buffer.concat([
    cifra.update(JSON.stringify(segredo), "utf8"),
    cifra.final(),
  ]);
  const tag = cifra.getAuthTag();
  return [
    PREFIXO,
    iv.toString("base64url"),
    tag.toString("base64url"),
    dados.toString("base64url"),
  ].join(".");
}

export function descriptografarSegredo(
  texto: string,
  aad: string,
): Record<string, unknown> {
  const partes = texto.split(".");
  if (partes.length !== 4 || partes[0] !== PREFIXO) {
    throw new Error("Segredo em formato desconhecido.");
  }
  const [, ivTxt, tagTxt, dadosTxt] = partes as [
    string,
    string,
    string,
    string,
  ];
  const decifra = createDecipheriv(
    "aes-256-gcm",
    chave(),
    Buffer.from(ivTxt, "base64url"),
  );
  decifra.setAAD(Buffer.from(aad, "utf8"));
  decifra.setAuthTag(Buffer.from(tagTxt, "base64url"));
  const claro = Buffer.concat([
    decifra.update(Buffer.from(dadosTxt, "base64url")),
    decifra.final(),
  ]).toString("utf8");
  const valor: unknown = JSON.parse(claro);
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    throw new Error("Segredo inválido.");
  }
  return valor as Record<string, unknown>;
}

export interface EstadoOAuth {
  orgId: string;
  userId: string;
  provedor: string;
  /** O usuário viu e aceitou o aviso de dados antes de conectar. */
  consentimento: boolean;
}

/** `state` do OAuth: assinado, com validade de 15 minutos e preso a org e usuário. */
export function assinarEstadoOAuth(estado: EstadoOAuth): string {
  const corpo = Buffer.from(
    JSON.stringify({ ...estado, exp: Date.now() + 15 * 60 * 1000 }),
  ).toString("base64url");
  const assinatura = createHmac("sha256", chave())
    .update(`oauth-state:${corpo}`)
    .digest("base64url");
  return `${corpo}.${assinatura}`;
}

export function lerEstadoOAuth(texto: string): EstadoOAuth | null {
  const [corpo, assinatura, resto] = texto.split(".");
  if (!corpo || !assinatura || resto !== undefined) return null;
  let esperada: string;
  try {
    esperada = createHmac("sha256", chave())
      .update(`oauth-state:${corpo}`)
      .digest("base64url");
  } catch {
    return null;
  }
  const a = Buffer.from(esperada);
  const b = Buffer.from(assinatura);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const dados = JSON.parse(
      Buffer.from(corpo, "base64url").toString("utf8"),
    ) as Partial<EstadoOAuth> & { exp?: number };
    if (
      typeof dados.exp !== "number" ||
      dados.exp < Date.now() ||
      typeof dados.orgId !== "string" ||
      typeof dados.userId !== "string" ||
      typeof dados.provedor !== "string" ||
      typeof dados.consentimento !== "boolean"
    ) {
      return null;
    }
    return {
      orgId: dados.orgId,
      userId: dados.userId,
      provedor: dados.provedor,
      consentimento: dados.consentimento,
    };
  } catch {
    return null;
  }
}

/**
 * Referência estável e irreversível de uma pessoa ou empresa, por organização.
 * Mesmo valor na mesma empresa dá a mesma referência; em outra empresa, outra.
 */
export function referenciaPseudonima(
  orgId: string,
  valor: string,
): string | null {
  const normalizado = valor.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!normalizado) return null;
  const derivada = createHmac("sha256", chave())
    .update(`pseudonimo:${orgId}`)
    .digest();
  return createHmac("sha256", derivada)
    .update(normalizado)
    .digest("hex")
    .slice(0, 20);
}
