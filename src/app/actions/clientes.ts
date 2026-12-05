"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getPlatformRole,
  requireCapability,
} from "@/lib/supabase/platform-role-server";
import { authorizeOrg } from "@/lib/auth/org-access";
import { inviteRedirectTo } from "@/lib/auth/invite-callback";
import { inserirMembership } from "@/lib/acesso/membership";
import {
  limparRecursos,
  RECURSOS_PADRAO_EQUIPE,
  type RecursoId,
} from "@/lib/acesso/recursos";
import { setActiveOrganizationCookie } from "@/lib/supabase/organization-server";
import { parseMoney, isMonthlyPrograma } from "@/lib/financeiro/ledger";
import type { ClientDirectoryEntry, Programa } from "@/types/clientes";

// ─── Schemas ─────────────────────────────────────────────────────────────────

const moneySchema = z.preprocess(
  (value) => {
    if (typeof value === "number") return value;
    if (typeof value === "string") return parseMoney(value);
    return Number.NaN;
  },
  z.number().finite().min(0, "Valor não pode ser negativo"),
);

const createContratoSchema = z.object({
  clienteId: z.string().guid("Cliente inválido"),
  orgId: z.string().guid("Organização inválida"),
  slug: z.string().min(1).optional(),
  programa: z.enum(["bin", "scale", "conselho", "foco"]),
  valor: moneySchema,
  moeda: z.enum(["BRL", "USD", "EUR"]).default("BRL"),
  dataInicio: z.string().min(1, "Data de início é obrigatória"),
  dataFim: z.string().optional(),
  observacoes: z.string().optional(),
  recorrencia: z.enum(["unico", "mensal"]).optional(),
  arquivoPath: z.string().max(1000).optional(),
  arquivoNome: z.string().max(120).optional(),
});

const encerrarContratoSchema = z.object({
  contratoId: z.string().guid("Contrato inválido"),
});

const addTeamMemberSchema = z.object({
  orgId: z.string().guid("Organização inválida"),
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres"),
  email: z.string().email("Email inválido"),
  role: z.enum(["client_member", "client_viewer"]),
  recursos: z.array(z.string()).optional(),
});

const definirRecursosSchema = z.object({
  orgId: z.string().guid("Organização inválida"),
  userId: z.string().guid("Usuário inválido"),
  recursos: z.array(z.string()),
});

const removeTeamMemberSchema = z.object({
  orgId: z.string().guid("Organização inválida"),
  userId: z.string().guid("Usuário inválido"),
});

const orgIdSchema = z.object({
  orgId: z.string().guid("Organização inválida"),
});

// ─── Helpers ────────────────────────────────────────────────────────────────

type Result<T> = { success: true; data: T } | { success: false; error: string };

async function requireAdminOrConsultant(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const supabase = await createClient();
  const role = await getPlatformRole(supabase);
  if (!role) {
    return {
      ok: false,
      error: "Acesso negado. Apenas administradores da plataforma.",
    };
  }
  return { ok: true };
}

// ─── Server Actions ─────────────────────────────────────────────────────────

/** Lista todos os clientes acessíveis (todos p/ platform_admin, atribuídos p/ consultant). */
export async function listClientDirectory(): Promise<
  Result<ClientDirectoryEntry[]>
> {
  const gate = await requireAdminOrConsultant();
  if (!gate.ok) return { success: false, error: gate.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_client_directory");

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, data: (data ?? []) as ClientDirectoryEntry[] };
}

/** Detalhe de um único cliente pelo org_id — mesma fonte da listagem. */
export async function getClienteDirectoryEntry(
  orgId: string,
): Promise<Result<ClientDirectoryEntry | null>> {
  const gate = await requireAdminOrConsultant();
  if (!gate.ok) return { success: false, error: gate.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_client_directory", {
    p_org_id: orgId,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  const rows = (data ?? []) as ClientDirectoryEntry[];
  return { success: true, data: rows[0] ?? null };
}

export type CreateContratoResult = Result<{ id: string }>;

export async function createContrato(
  raw: unknown,
): Promise<CreateContratoResult> {
  const session = await createClient();
  const role = await getPlatformRole(session);
  if (role !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores podem criar contratos.",
    };
  }

  const parsed = createContratoSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }

  const {
    clienteId,
    orgId,
    slug,
    programa,
    valor,
    moeda,
    dataInicio,
    dataFim,
    observacoes,
    arquivoPath,
    arquivoNome,
  } = parsed.data;

  const recorrencia =
    parsed.data.recorrencia ??
    (isMonthlyPrograma(programa) ? "mensal" : "unico");

  if (arquivoPath && !arquivoPath.startsWith(`${orgId}/documentos/`)) {
    return { success: false, error: "Arquivo do contrato inválido." };
  }

  const admin = await createAdminClient();
  const { data: cliente } = await admin
    .from("clientes")
    .select("id, org_id")
    .eq("id", clienteId)
    .maybeSingle();
  if (!cliente || cliente.org_id !== orgId) {
    return { success: false, error: "Cliente não encontrado." };
  }

  const {
    data: { user },
  } = await session.auth.getUser();

  const { data, error } = await admin
    .from("contratos")
    .insert({
      cliente_id: clienteId,
      programa: programa satisfies Programa,
      valor,
      moeda,
      data_inicio: dataInicio,
      data_fim: dataFim || null,
      observacoes: observacoes || null,
      recorrencia,
      arquivo_path: arquivoPath || null,
      arquivo_nome: arquivoNome || null,
      created_by: user?.id ?? null,
    })
    .select("id")
    .single();

  if (error || !data) {
    const msg = error?.message ?? "Erro ao criar contrato";
    if (msg.includes("idx_contratos_ativo_unico")) {
      return {
        success: false,
        error: "Já existe um contrato ativo desse programa para este cliente.",
      };
    }
    return { success: false, error: msg };
  }

  const { syncReceivableFromContrato } =
    await import("@/app/actions/financeiro");
  await syncReceivableFromContrato({
    contratoId: data.id,
    clienteId,
    programa,
    valor,
    moeda,
    dataInicio,
    dataFim: dataFim || null,
    recorrencia,
  });

  revalidatePath("/admin/clientes");
  revalidatePath("/admin/financeiro");
  if (slug) revalidatePath(`/admin/clientes/${slug}`);

  return { success: true, data: { id: data.id } };
}

export async function encerrarContrato(
  raw: unknown,
): Promise<Result<{ id: string }>> {
  const supabase = await createClient();
  const role = await getPlatformRole(supabase);
  if (role !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores podem encerrar contratos.",
    };
  }

  const parsed = encerrarContratoSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }

  const admin = await createAdminClient();
  const { data, error } = await admin
    .from("contratos")
    .update({
      status: "encerrado",
      data_fim: new Date().toISOString().slice(0, 10),
    })
    .eq("id", parsed.data.contratoId)
    .select("id")
    .single();

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? "Erro ao encerrar contrato",
    };
  }

  return { success: true, data: { id: data.id } };
}

/**
 * Adiciona um novo usuário ao time de um cliente já existente — convite igual
 * ao de /admin/acessos (email do próprio Supabase, define a própria senha),
 * só que vinculado como client_member/client_viewer, não dono.
 */
export async function addTeamMember(
  raw: unknown,
): Promise<Result<{ userId: string }>> {
  const supabase = await createClient();
  const role = await getPlatformRole(supabase);
  if (role !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores podem adicionar acesso.",
    };
  }

  const parsed = addTeamMemberSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }

  const { orgId, name, email, role: teamRole, recursos } = parsed.data;
  const admin = await createAdminClient();

  const { data: created, error: inviteError } =
    await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: name },
      redirectTo: inviteRedirectTo(process.env.NEXT_PUBLIC_APP_URL),
    });

  if (inviteError || !created.user) {
    const msg = inviteError?.message?.toLowerCase() ?? "";
    if (
      msg.includes("already been registered") ||
      msg.includes("already registered")
    ) {
      return {
        success: false,
        error:
          "Este email já tem conta em outro lugar do sistema — ainda não dá pra vincular uma conta existente por aqui.",
      };
    }
    return {
      success: false,
      error: inviteError?.message ?? "Erro ao convidar usuário",
    };
  }

  const vinculo = await inserirMembership(admin, {
    user_id: created.user.id,
    org_id: orgId,
    role: teamRole,
    recursos:
      recursos === undefined
        ? RECURSOS_PADRAO_EQUIPE
        : limparRecursos(recursos),
  });

  if (vinculo.error) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { success: false, error: vinculo.error };
  }

  return { success: true, data: { userId: created.user.id } };
}

/** Áreas liberadas a cada pessoa da equipe do cliente (null = todas). */
export async function listarAcessosDaEquipe(
  orgId: string,
): Promise<Result<Record<string, RecursoId[] | null>>> {
  const gate = await requireAdminOrConsultant();
  if (!gate.ok) return { success: false, error: gate.error };
  if (!z.string().guid().safeParse(orgId).success) {
    return { success: false, error: "Organização inválida" };
  }
  const admin = await createAdminClient();
  const { data, error } = await admin
    .from("memberships")
    .select("user_id, recursos")
    .eq("org_id", orgId);
  if (error) {
    // Migration 0062 pendente: ninguém tem restrição ainda.
    return { success: true, data: {} };
  }
  const mapa: Record<string, RecursoId[] | null> = {};
  for (const linha of data ?? []) {
    const bruto = linha.recursos as unknown;
    mapa[linha.user_id as string] = Array.isArray(bruto)
      ? limparRecursos(bruto)
      : null;
  }
  return { success: true, data: mapa };
}

/** Define o que uma pessoa da equipe pode abrir. O dono não é limitado. */
export async function definirRecursosDoMembro(
  raw: unknown,
): Promise<Result<{ recursos: RecursoId[] }>> {
  const supabase = await createClient();
  const role = await getPlatformRole(supabase);
  if (role !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores podem mudar o acesso.",
    };
  }
  const parsed = definirRecursosSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: "Dados inválidos" };

  const { orgId, userId } = parsed.data;
  const recursos = limparRecursos(parsed.data.recursos);
  const admin = await createAdminClient();

  const { data: membership } = await admin
    .from("memberships")
    .select("role")
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!membership) return { success: false, error: "Pessoa não encontrada" };
  if (membership.role === "client_owner") {
    return {
      success: false,
      error: "O proprietário sempre vê tudo; não dá para limitar.",
    };
  }

  const { error } = await admin
    .from("memberships")
    .update({ recursos })
    .eq("org_id", orgId)
    .eq("user_id", userId);
  if (error) {
    return {
      success: false,
      error: error.message.toLowerCase().includes("recursos")
        ? "Rode a migration 0062 no Supabase antes de limitar o acesso."
        : "Não foi possível salvar.",
    };
  }
  revalidatePath("/admin/clientes");
  return { success: true, data: { recursos } };
}

/** Remove o acesso de um usuário do time — não deixa remover o dono por aqui. */
export async function removeTeamMember(
  raw: unknown,
): Promise<Result<{ removed: true }>> {
  const supabase = await createClient();
  const role = await getPlatformRole(supabase);
  if (role !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores podem remover acesso.",
    };
  }

  const parsed = removeTeamMemberSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos" };
  }

  const { orgId, userId } = parsed.data;

  const { data: membership } = await supabase
    .from("memberships")
    .select("role")
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .maybeSingle();

  if (membership?.role === "client_owner") {
    return {
      success: false,
      error:
        "Não dá pra remover o dono por aqui — encerre o cliente inteiro se for o caso.",
    };
  }

  const { error } = await supabase
    .from("memberships")
    .delete()
    .eq("org_id", orgId)
    .eq("user_id", userId);

  if (error) return { success: false, error: error.message };
  return { success: true, data: { removed: true } };
}

/** Encerra um cliente — tira o acesso de todo o time daquela empresa. */
export async function encerrarCliente(
  raw: unknown,
): Promise<Result<{ orgId: string }>> {
  const supabase = await createClient();
  const role = await getPlatformRole(supabase);
  if (role !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores podem encerrar clientes.",
    };
  }

  const parsed = orgIdSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos" };
  }

  const { error } = await supabase
    .from("organizations")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", parsed.data.orgId);

  if (error) return { success: false, error: error.message };
  return { success: true, data: { orgId: parsed.data.orgId } };
}

/** Reativa um cliente encerrado. */
export async function reativarCliente(
  raw: unknown,
): Promise<Result<{ orgId: string }>> {
  const supabase = await createClient();
  const role = await getPlatformRole(supabase);
  if (role !== "platform_admin") {
    return {
      success: false,
      error: "Apenas administradores podem reativar clientes.",
    };
  }

  const parsed = orgIdSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos" };
  }

  const { error } = await supabase
    .from("organizations")
    .update({ deleted_at: null })
    .eq("id", parsed.data.orgId);

  if (error) return { success: false, error: error.message };
  return { success: true, data: { orgId: parsed.data.orgId } };
}

/**
 * "Entrar como membro" — troca a organização ativa da sessão do admin pra
 * esse cliente e manda pro dashboard normal, o mesmo espaço que o próprio
 * cliente vê ao logar. Diferente de setActiveOrganization() (que exige uma
 * linha em memberships), aqui não checa vínculo — platform_admin/consultant
 * já enxergam qualquer organização via my_accessible_orgs()/can_access_org(),
 * então só confirma o papel antes de trocar o cookie.
 */
const optionalEmail = z
  .string()
  .trim()
  .refine(
    (value) =>
      value.length === 0 || z.string().email().safeParse(value).success,
    "Email inválido",
  );

const updateClientCadastroSchema = z.object({
  orgId: z.string().guid("Organização inválida"),
  organizationName: z
    .string()
    .trim()
    .min(2, "Nome do cliente deve ter no mínimo 2 caracteres"),
  ownerName: z
    .string()
    .trim()
    .refine(
      (value) => value.length === 0 || value.length >= 2,
      "Nome deve ter no mínimo 2 caracteres",
    ),
  email: optionalEmail,
});

/**
 * Atualiza o cadastro da empresa: nome, dono e email.
 * Email em branco mantém o acesso que já existe. Sem dono, um email novo
 * cria o convite. Nome do dono vazio tira o nome da ficha.
 */
export async function updateClientCadastro(
  raw: unknown,
): Promise<Result<{ orgId: string }>> {
  const supabase = await createClient();
  try {
    await requireCapability(supabase, "acessos");
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Acesso negado",
    };
  }

  const parsed = updateClientCadastroSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }

  const { orgId, organizationName, ownerName, email } = parsed.data;
  const admin = await createAdminClient();

  const { data: org, error: orgError } = await admin
    .from("organizations")
    .update({ name: organizationName })
    .eq("id", orgId)
    .eq("is_internal", false)
    .select("id, slug")
    .maybeSingle();
  if (orgError || !org) {
    return {
      success: false,
      error: orgError?.message ?? "Organização não encontrada",
    };
  }

  const clienteRow = await admin
    .from("clientes")
    .select("id")
    .eq("org_id", orgId)
    .maybeSingle();
  if (clienteRow.error) {
    return { success: false, error: clienteRow.error.message };
  }

  const donoNome = ownerName.length > 0 ? ownerName : null;
  if (clienteRow.data) {
    const { error } = await admin
      .from("clientes")
      .update({ nome: organizationName, dono_nome: donoNome })
      .eq("id", clienteRow.data.id);
    if (error) return { success: false, error: error.message };
  } else {
    const { error } = await admin.from("clientes").insert({
      org_id: orgId,
      nome: organizationName,
      dono_nome: donoNome,
    });
    if (error) return { success: false, error: error.message };
  }

  const { data: ownerMembership, error: ownerError } = await admin
    .from("memberships")
    .select("user_id")
    .eq("org_id", orgId)
    .eq("role", "client_owner")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (ownerError) return { success: false, error: ownerError.message };

  if (ownerMembership) {
    const { error: profileError } = await admin
      .from("profiles")
      .update({ full_name: donoNome })
      .eq("id", ownerMembership.user_id);
    if (profileError) return { success: false, error: profileError.message };

    if (email) {
      const { error: userError } = await admin.auth.admin.updateUserById(
        ownerMembership.user_id,
        {
          email,
          email_confirm: true,
          user_metadata: { full_name: donoNome },
        },
      );
      if (userError) return { success: false, error: userError.message };
    }
  } else if (email) {
    const invited = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: donoNome },
      redirectTo: inviteRedirectTo(process.env.NEXT_PUBLIC_APP_URL),
    });
    let userId = invited.data.user?.id ?? null;
    if (!userId) {
      const msg = invited.error?.message?.toLowerCase() ?? "";
      if (
        !msg.includes("already been registered") &&
        !msg.includes("already registered")
      ) {
        return {
          success: false,
          error: invited.error?.message ?? "Erro ao criar o acesso do dono",
        };
      }
      const listed = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 200,
      });
      userId =
        listed.data.users.find(
          (user) => user.email?.toLowerCase() === email.toLowerCase(),
        )?.id ?? null;
      if (!userId) {
        return {
          success: false,
          error: "Este email já está cadastrado e não deu para vincular.",
        };
      }
    }

    const { error: memberError } = await admin.from("memberships").insert({
      user_id: userId,
      org_id: orgId,
      role: "client_owner",
    });
    if (memberError && !memberError.message.includes("duplicate")) {
      return { success: false, error: memberError.message };
    }
    if (donoNome) {
      await admin
        .from("profiles")
        .update({ full_name: donoNome })
        .eq("id", userId);
    }
  }

  revalidatePath("/admin/clientes");
  revalidatePath(`/admin/clientes/${org.slug}`);
  return { success: true, data: { orgId } };
}

export async function viewClienteAsAdmin(orgId: string): Promise<void> {
  const supabase = await createClient();
  const role = await getPlatformRole(supabase);
  if (!role) {
    throw new Error("Acesso negado. Apenas administradores da plataforma.");
  }
  const orgAccess = await authorizeOrg(orgId);
  if (!orgAccess.ok) {
    throw new Error(orgAccess.error);
  }

  const admin = await createAdminClient();
  const { data: org } = await admin
    .from("organizations")
    .select("slug, is_internal, deleted_at")
    .eq("id", orgId)
    .maybeSingle();

  if (!org) {
    throw new Error("Organização não encontrada");
  }

  await setActiveOrganizationCookie(orgId);

  if (org.deleted_at) {
    redirect(`/admin/clientes/${org.slug as string}`);
  }
  if (org.is_internal) {
    redirect("/dashboard");
  }
  redirect(`/clientes/${org.slug as string}`);
}
