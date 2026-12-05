"use server";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRequestUser } from "@/lib/supabase/request-user";
import type { NotificacaoTipo } from "@/lib/notify/inbox-core";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export interface NotificacaoItem {
  id: string;
  tipo: NotificacaoTipo;
  titulo: string;
  corpo: string | null;
  href: string | null;
  lida: boolean;
  createdAt: string;
}

const MAX_ITENS = 30;

/** Sino: as últimas notificações da pessoa e quantas estão sem ler. */
export async function listarNotificacoes(): Promise<
  Result<{ itens: NotificacaoItem[]; naoLidas: number }>
> {
  const user = await getRequestUser();
  if (!user) return { success: false, error: "Sessão expirada." };
  const admin = await createAdminClient();

  const [lista, pendentes] = await Promise.all([
    admin
      .from("notificacoes")
      .select("id, tipo, titulo, corpo, href, lida_em, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(MAX_ITENS),
    admin
      .from("notificacoes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("lida_em", null),
  ]);
  if (lista.error) return { success: false, error: lista.error.message };

  const itens = (lista.data ?? []).map((row) => ({
    id: row.id as string,
    tipo: row.tipo as NotificacaoTipo,
    titulo: row.titulo as string,
    corpo: (row.corpo as string | null) ?? null,
    href: (row.href as string | null) ?? null,
    lida: row.lida_em !== null,
    createdAt: row.created_at as string,
  }));
  return { success: true, data: { itens, naoLidas: pendentes.count ?? 0 } };
}

export async function marcarNotificacaoLida(
  id: string,
): Promise<Result<{ id: string }>> {
  if (!z.string().guid().safeParse(id).success) {
    return { success: false, error: "Notificação inválida." };
  }
  const user = await getRequestUser();
  if (!user) return { success: false, error: "Sessão expirada." };
  const admin = await createAdminClient();
  const { error } = await admin
    .from("notificacoes")
    .update({ lida_em: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
    .is("lida_em", null);
  if (error) return { success: false, error: error.message };
  return { success: true, data: { id } };
}

export async function marcarTodasNotificacoesLidas(): Promise<
  Result<{ ok: true }>
> {
  const user = await getRequestUser();
  if (!user) return { success: false, error: "Sessão expirada." };
  const admin = await createAdminClient();
  const { error } = await admin
    .from("notificacoes")
    .update({ lida_em: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("lida_em", null);
  if (error) return { success: false, error: error.message };
  return { success: true, data: { ok: true } };
}
