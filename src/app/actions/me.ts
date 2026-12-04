"use server";

import {
  getPlatformRole,
  getStaffCapabilities,
  type PlatformRole,
} from "@/lib/supabase/platform-role-server";
import {
  getActiveOrganization,
  isActiveOrgInternal,
} from "@/lib/supabase/organization-server";
import type { StaffCapabilityId } from "@/lib/auth/staff-access";
import { authorizeOrg } from "@/lib/auth/org-access";
import { modosDaEmpresa } from "@/lib/integracoes/modulos";
import type { RecursoId } from "@/lib/acesso/recursos";

/**
 * Papel de plataforma do usuário logado, sem exigir nenhum papel específico
 * (diferente de requirePlatformAdmin) — qualquer usuário pode checar o
 * próprio papel. Usado pela sidebar pra decidir o que mostrar.
 * `clientSlug` é a empresa do cliente ativa (null quando está no HQ).
 */
export interface MeInfo {
  role: PlatformRole | null;
  capabilities: StaffCapabilityId[];
  inClientWorkspace: boolean;
  clientSlug: string | null;
  /** Áreas do portal liberadas à pessoa na empresa ativa; null = todas. */
  recursos: RecursoId[] | null;
  /** O financeiro da empresa ativa vem de integração: o portal mostra a tela. */
  financeiroAtivo: boolean;
}

export async function getMyPlatformRole(): Promise<MeInfo> {
  const [role, capabilities, internal, active] = await Promise.all([
    getPlatformRole(),
    getStaffCapabilities(),
    isActiveOrgInternal(),
    getActiveOrganization(),
  ]);
  let recursos: RecursoId[] | null = null;
  if (role === null && active) {
    const acesso = await authorizeOrg(active.org.id);
    if (acesso.ok) recursos = acesso.access.recursos;
  }
  let financeiroAtivo = false;
  if (role === null && active && !internal) {
    const modos = await modosDaEmpresa(active.org.id).catch(() => null);
    financeiroAtivo = modos !== null && modos.financeiro !== "desligado";
  }
  return {
    role,
    capabilities,
    inClientWorkspace: role === null || !internal,
    clientSlug: internal ? null : (active?.org.slug ?? null),
    recursos,
    financeiroAtivo,
  };
}
