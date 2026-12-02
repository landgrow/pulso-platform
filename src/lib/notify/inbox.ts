import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { parseNotificationPrefs } from "@/lib/settings/notifications";
import { PREFERENCIA_DO_TIPO, type NovaNotificacao } from "./inbox-core";

type Admin = Awaited<ReturnType<typeof createAdminClient>>;

/**
 * Grava notificações do sino. Nunca derruba quem chamou: se a tabela ainda
 * não existe (migration 0056 não aplicada) ou o banco falhar, só segue.
 */
export async function criarNotificacoes(
  admin: Admin,
  itens: readonly NovaNotificacao[],
): Promise<void> {
  if (itens.length === 0) return;
  try {
    // Respeita o que cada pessoa escolheu em Configurações → Notificações.
    const prefsPorPessoa = new Map<
      string,
      ReturnType<typeof parseNotificationPrefs>
    >();
    for (const userId of new Set(itens.map((i) => i.userId))) {
      const { data } = await admin.auth.admin.getUserById(userId);
      prefsPorPessoa.set(
        userId,
        parseNotificationPrefs(data.user?.user_metadata?.notification_prefs),
      );
    }
    const permitidos = itens.filter((item) => {
      const prefs = prefsPorPessoa.get(item.userId);
      return !prefs || prefs[PREFERENCIA_DO_TIPO[item.tipo]];
    });
    if (permitidos.length === 0) return;
    await admin.from("notificacoes").upsert(
      permitidos.map((item) => ({
        user_id: item.userId,
        tipo: item.tipo,
        titulo: item.titulo,
        corpo: item.corpo ?? null,
        href: item.href ?? null,
        entidade_tipo: item.entidadeTipo ?? null,
        entidade_id: item.entidadeId ?? null,
        autor_id: item.autorId ?? null,
        chave: item.chave,
      })),
      { onConflict: "user_id,chave", ignoreDuplicates: true },
    );
  } catch {
    /* a notificação é um aviso, não pode quebrar a ação principal */
  }
}
