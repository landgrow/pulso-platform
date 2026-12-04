"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getPlatformRole } from "@/lib/supabase/platform-role-server";
import { isRateLimitedBy } from "@/lib/supabase/rate-limit";
import { podeVerRecurso } from "@/lib/acesso/recursos";
import { montarPrompt } from "@/lib/boards/ia-contexto";
import { resolveLlm, textoDoModelo } from "@/lib/inteligencia/llm";
import {
  loadOrgContextPack,
  renderOrgContext,
} from "@/lib/inteligencia/org-context";
import { INSTRUCAO_DO_SID, mapaEmTexto } from "@/lib/sid/mapa";
import { authorizeOrg, type OrgAccess } from "@/lib/auth/org-access";
import { buildMindMapTemplate } from "@/lib/mindmap-templates";
import type { MindMap, MindMapNode, MindMapSummary } from "@/types/mindmaps";

type Result<T> = { success: true; data: T } | { success: false; error: string };
type AdminClient = Awaited<ReturnType<typeof createAdminClient>>;

const orgIdSchema = z.object({
  orgId: z.string().uuid("Organização inválida"),
});

const createMindMapSchema = z.object({
  orgId: z.string().uuid(),
  name: z.string().min(1, "Nome é obrigatório").optional(),
  templateKey: z.string().default("em-branco"),
});

const saveTreeSchema = z.object({
  mindMapId: z.string().uuid(),
  tree: z.custom<MindMapNode>((v) => typeof v === "object" && v !== null),
  layout: z.enum(["radial", "columns", "quadrant", "canvas-grid"]).optional(),
});

const mindMapIdSchema = z.object({ mindMapId: z.string().uuid() });

const renameSchema = z.object({
  mindMapId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
});

/** Resolve a org dona do mapa (via admin) e autoriza o usuário nela. */
async function authorizeMindMap(
  mindMapId: string,
  opts: { write?: boolean } = {},
): Promise<
  | { ok: true; admin: AdminClient; access: OrgAccess }
  | { ok: false; error: string }
> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("mind_maps")
    .select("org_id")
    .eq("id", mindMapId)
    .maybeSingle();
  if (!data?.org_id) return { ok: false, error: "Mapa não encontrado" };
  const auth = await authorizeOrg(data.org_id as string, opts);
  if (!auth.ok) return auth;
  return { ok: true, admin, access: auth.access };
}

export async function listMindMaps(
  orgId: string,
): Promise<Result<MindMapSummary[]>> {
  const parsed = orgIdSchema.safeParse({ orgId });
  if (!parsed.success) return { success: false, error: "Organização inválida" };

  const auth = await authorizeOrg(parsed.data.orgId);
  if (!auth.ok) return { success: false, error: auth.error };

  const admin = await createAdminClient();
  const { data, error } = await admin
    .from("mind_maps")
    .select("id, name, updated_at")
    .eq("org_id", parsed.data.orgId)
    .order("updated_at", { ascending: false });

  if (error) return { success: false, error: error.message };
  return { success: true, data: (data ?? []) as MindMapSummary[] };
}

export async function getMindMap(mindMapId: string): Promise<Result<MindMap>> {
  const parsed = mindMapIdSchema.safeParse({ mindMapId });
  if (!parsed.success) return { success: false, error: "Mapa inválido" };

  const auth = await authorizeMindMap(parsed.data.mindMapId);
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.admin
    .from("mind_maps")
    .select("id, org_id, name, tree, layout")
    .eq("id", parsed.data.mindMapId)
    .single();

  if (error || !data)
    return { success: false, error: error?.message ?? "Mapa não encontrado" };
  return {
    success: true,
    data: {
      ...(data as MindMap),
      layout: (["radial", "columns", "quadrant", "canvas-grid"].includes(
        data.layout as string,
      )
        ? data.layout
        : "radial") as MindMap["layout"],
    },
  };
}

/** Cria um mapa novo pra org a partir de um template (mesmos 8 do protótipo — "em-branco" é o padrão). */
export async function createMindMap(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = createMindMapSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Dados inválidos",
    };
  }
  const { orgId, name, templateKey } = parsed.data;

  const auth = await authorizeOrg(orgId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };

  const { tree, layout } = buildMindMapTemplate(templateKey);
  const admin = await createAdminClient();
  const { data, error } = await admin
    .from("mind_maps")
    .insert({
      org_id: orgId,
      name: name ?? tree.text,
      tree,
      layout,
      created_by: auth.access.user.id,
    })
    .select("id")
    .single();

  if (error || !data)
    return { success: false, error: error?.message ?? "Erro ao criar mapa" };
  revalidatePath("/admin/mapa-mental");
  return { success: true, data: { id: data.id as string } };
}

/** Substitui a árvore inteira — mesma semântica do mmSave() do protótipo. */
export async function saveMindMapTree(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = saveTreeSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };
  const { mindMapId, tree, layout } = parsed.data;

  const auth = await authorizeMindMap(mindMapId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.admin
    .from("mind_maps")
    .update(layout ? { tree, layout } : { tree })
    .eq("id", mindMapId)
    .select("id");

  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/mapa-mental");
  return { success: true, data: { id: mindMapId } };
}

export async function renameMindMap(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const parsed = renameSchema.safeParse(raw);
  if (!parsed.success)
    return { success: false, error: "Nome inválido (até 120 caracteres)" };
  const { mindMapId, name } = parsed.data;

  const auth = await authorizeMindMap(mindMapId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.admin
    .from("mind_maps")
    .update({ name })
    .eq("id", mindMapId)
    .select("id");

  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/mapa-mental");
  return { success: true, data: { id: mindMapId } };
}

const sidSchema = z.object({
  mindMapId: z.string().uuid(),
  pergunta: z.string().trim().min(1, "Escreva a pergunta").max(1000),
  historico: z
    .array(
      z.object({
        papel: z.enum(["usuario", "ia"]),
        texto: z.string().max(4000),
      }),
    )
    .max(20),
});

/**
 * Insights do SID sobre um mapa. Lê o mapa do banco; o dossiê da empresa só
 * entra para quem pode ver a Central IA.
 */
export async function perguntarSidSobreMapa(
  raw: unknown,
): Promise<Result<{ resposta: string }>> {
  const parsed = sidSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Dados inválidos",
    };
  }
  const { mindMapId, pergunta, historico } = parsed.data;

  // Autoriza ANTES de chamar a IA — a chamada custa crédito.
  const auth = await authorizeMindMap(mindMapId);
  if (!auth.ok) return { success: false, error: auth.error };

  const quem = `sid:${auth.access.user.id}`;
  if (
    isRateLimitedBy(quem, { max: 8, windowMs: 60_000 }) ||
    isRateLimitedBy(quem, { max: 60, windowMs: 60 * 60_000 })
  ) {
    return {
      success: false,
      error: "Muitas perguntas seguidas. Espere um pouco e tente de novo.",
    };
  }

  const llm = resolveLlm();
  if ("error" in llm) {
    return {
      success: false,
      error:
        "O SID ainda não está ligado: falta a chave do modelo no servidor.",
    };
  }

  try {
    const { data } = await auth.admin
      .from("mind_maps")
      .select("org_id, name, tree")
      .eq("id", mindMapId)
      .single();
    const mapa = data as {
      org_id: string;
      name: string;
      tree: MindMapNode;
    } | null;
    if (!mapa) return { success: false, error: "Mapa não encontrado" };

    let contexto = mapaEmTexto(mapa.name, mapa.tree);
    const { recursos } = auth.access;
    // shortcut: dossiê só para a equipe Land Grow, até o dossiê esconder do
    // cliente as notas e portões do BIN ainda não aprovados (pacote BIN).
    const equipe = (await getPlatformRole(await createClient())) !== null;
    if (equipe && podeVerRecurso(recursos, "central_ia")) {
      // Em variável: `equipe` só existe no dossiê novo do BIN.
      const opcoes = {
        equipe,
        // Equipe Land Grow nunca recebe o financeiro do cliente.
        financeiro: false,
      };
      const pack = await loadOrgContextPack(mapa.org_id, opcoes);
      if (pack) contexto += `\n\nDOSSIÊ DA EMPRESA\n${renderOrgContext(pack)}`;
    }

    const texto = (
      await textoDoModelo(llm, {
        system: INSTRUCAO_DO_SID,
        prompt: montarPrompt(contexto, historico, pergunta),
        timeout: 30_000,
        maxOutputTokens: 700,
      })
    ).trim();
    if (!texto)
      return {
        success: false,
        error: "O SID não devolveu resposta. Tente de novo.",
      };
    return { success: true, data: { resposta: texto } };
  } catch {
    return {
      success: false,
      error: "O SID não respondeu agora. Tente de novo em instantes.",
    };
  }
}

export async function deleteMindMap(
  mindMapId: string,
): Promise<Result<{ removed: true }>> {
  const parsed = mindMapIdSchema.safeParse({ mindMapId });
  if (!parsed.success) return { success: false, error: "Mapa inválido" };

  const auth = await authorizeMindMap(parsed.data.mindMapId, { write: true });
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.admin
    .from("mind_maps")
    .delete()
    .eq("id", parsed.data.mindMapId)
    .select("id");
  if (error) return { success: false, error: error.message };
  if (!data || data.length === 0)
    return { success: false, error: "Não encontrado" };
  revalidatePath("/admin/mapa-mental");
  return { success: true, data: { removed: true } };
}
