/**
 * Agendamento dos fluxos. O cron do servidor roda uma vez por dia (8h de
 * Brasília, UTC-3); a regra aqui diz, a cada rodada, quais fluxos vencem.
 */

import type { GatilhoDoFluxo } from "./engine";

const BRASILIA_EM_MS = -3 * 3_600_000;

function diaEmBrasilia(d: Date): { dia: string; semana: number } {
  const local = new Date(d.getTime() + BRASILIA_EM_MS);
  return { dia: local.toISOString().slice(0, 10), semana: local.getUTCDay() };
}

/** O fluxo agendado deve rodar agora? No máximo uma vez por dia (de Brasília). */
export function agendamentoVence(
  gatilho: GatilhoDoFluxo,
  agora: Date,
  ultimaRodada: Date | null,
): boolean {
  if (gatilho.tipo !== "agendado") return false;
  const hoje = diaEmBrasilia(agora);
  if (ultimaRodada && diaEmBrasilia(ultimaRodada).dia === hoje.dia)
    return false;
  if (gatilho.frequencia === "semanal")
    return hoje.semana === gatilho.diaSemana;
  return true;
}

export const DIAS_DA_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

/** Variáveis que um webhook entrega: só texto simples, chaves seguras e limite de tamanho. */
export function variaveisDoWebhook(corpo: unknown): Record<string, string> {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) return {};
  const saida: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(
    corpo as Record<string, unknown>,
  )) {
    if (Object.keys(saida).length >= 30) break;
    if (!/^[A-Za-z0-9_.-]{1,40}$/.test(chave)) continue;
    if (chave === "cardId") continue;
    if (typeof valor === "string")
      saida[`entrada.${chave}`] = valor.slice(0, 2000);
    else if (typeof valor === "number" || typeof valor === "boolean") {
      saida[`entrada.${chave}`] = String(valor);
    }
  }
  return saida;
}
