import "server-only";
import {
  criptografarSegredo,
  descriptografarSegredo,
} from "@/lib/integracoes/seguranca";

/**
 * Descrição dos lançamentos do cliente em AES-256-GCM, presa à empresa (copiar
 * o valor para outra faz a leitura falhar). Usa INTEGRATIONS_ENC_KEY: trocar ou
 * perder a chave torna as descrições ilegíveis. Sem chave, não grava.
 */
const MARCA = "cif:";
const aad = (orgId: string): string => `financeiro:${orgId}`;

export function cifrar(orgId: string, texto: string): string {
  return MARCA + criptografarSegredo({ t: texto }, aad(orgId));
}

/** Texto sem a marca (integração, registro antigo) volta como está. */
export function decifrar(orgId: string, texto: string): string {
  if (!texto.startsWith(MARCA)) return texto;
  try {
    return String(
      descriptografarSegredo(texto.slice(MARCA.length), aad(orgId)).t ?? "",
    );
  } catch {
    return "(descrição ilegível)";
  }
}
