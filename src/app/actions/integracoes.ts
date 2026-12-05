"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { podeVerFinanceiroDoCliente } from "@/lib/acesso/recursos";
import { authorizeOrg } from "@/lib/auth/org-access";
import { getPlatformRole } from "@/lib/supabase/platform-role-server";
import { autorizarGestaoDeIntegracoes } from "@/lib/integracoes/acesso";
import {
  ehModo,
  ehModulo,
  type Modulo,
  type ModoModulo,
  type Provedor,
} from "@/lib/integracoes/catalogo";
import { modosDaEmpresa } from "@/lib/integracoes/modulos";
import { chaveDeIntegracaoConfigurada } from "@/lib/integracoes/seguranca";
import { erroSeguro } from "@/lib/integracoes/minimizacao";
import {
  contaAzulConfigurado,
  revogarContaAzul,
} from "@/lib/integracoes/conectores/conta-azul";
import {
  lerSegredoDaConexao,
  sincronizarContaAzul,
} from "@/lib/integracoes/sync";
import { verificadoEmDuasEtapas } from "@/lib/financeiro-cliente/acesso";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export interface ConexaoResumo {
  id: string;
  provedor: Provedor;
  status: "pendente" | "ativa" | "erro" | "revogada";
  rotuloConta: string | null;
  ultimoSyncEm: string | null;
  ultimoErro: string | null;
}

/** Totais do que veio do sistema do cliente (sem nenhum dado de pessoa). */
export interface ResumoFinanceiroImportado {
  lancamentos: number;
  aReceber: number;
  aPagar: number;
  recebido: number;
  pago: number;
}

export interface PainelIntegracoes {
  modos: Record<Modulo, ModoModulo>;
  conexoes: ConexaoResumo[];
  resumoFinanceiro: ResumoFinanceiroImportado | null;
  /** Só a equipe Land Grow define o modo dos módulos. */
  podeDefinirModulos: boolean;
  podeGerenciar: boolean;
  ambiente: { chave: boolean; contaAzul: boolean };
}

const uuid = z.string().guid();

export async function carregarPainelIntegracoes(
  orgId: string,
): Promise<Result<PainelIntegracoes>> {
  if (!uuid.safeParse(orgId).success) {
    return { success: false, error: "Empresa inválida." };
  }
  const acesso = await authorizeOrg(orgId);
  if (!acesso.ok) return { success: false, error: acesso.error };

  const admin = await createAdminClient();
  const [modos, { data }, gestao, { data: lancamentos }] = await Promise.all([
    modosDaEmpresa(orgId),
    admin
      .from("integracoes_conexoes")
      .select("id, provedor, status, rotulo_conta, ultimo_sync_em, ultimo_erro")
      .eq("org_id", orgId)
      .order("created_at", { ascending: true }),
    autorizarGestaoDeIntegracoes(orgId),
    // Totais do financeiro só para a própria empresa.
    podeVerFinanceiroDoCliente(acesso.access) &&
    (await verificadoEmDuasEtapas())
      ? admin
          .from("finance_entries")
          .select("kind, status, amount")
          .eq("org_id", orgId)
          .eq("source", "integracao")
          .neq("status", "cancelado")
          .limit(20000)
      : Promise.resolve({ data: null }),
  ]);

  let resumoFinanceiro: ResumoFinanceiroImportado | null = null;
  if (lancamentos && lancamentos.length > 0) {
    resumoFinanceiro = {
      lancamentos: lancamentos.length,
      aReceber: 0,
      aPagar: 0,
      recebido: 0,
      pago: 0,
    };
    for (const l of lancamentos) {
      const valor = Number(l.amount) || 0;
      const entrada = l.kind === "entrada";
      if (l.status === "realizado") {
        if (entrada) resumoFinanceiro.recebido += valor;
        else resumoFinanceiro.pago += valor;
      } else if (entrada) resumoFinanceiro.aReceber += valor;
      else resumoFinanceiro.aPagar += valor;
    }
  }

  return {
    success: true,
    data: {
      resumoFinanceiro,
      modos,
      conexoes: (data ?? []).map((c) => ({
        id: c.id as string,
        provedor: c.provedor as Provedor,
        status: c.status as ConexaoResumo["status"],
        rotuloConta: (c.rotulo_conta as string | null) ?? null,
        ultimoSyncEm: (c.ultimo_sync_em as string | null) ?? null,
        ultimoErro: (c.ultimo_erro as string | null) ?? null,
      })),
      podeDefinirModulos: acesso.access.platformRole !== null,
      podeGerenciar: gestao.ok,
      ambiente: {
        chave: chaveDeIntegracaoConfigurada(),
        contaAzul: contaAzulConfigurado(),
      },
    },
  };
}

/** Define se o módulo da empresa é o do PULSO, vem de integração ou está desligado. */
export async function definirModoModulo(input: {
  orgId: string;
  modulo: string;
  modo: string;
}): Promise<Result<{ modulo: Modulo; modo: ModoModulo }>> {
  if (
    !uuid.safeParse(input.orgId).success ||
    !ehModulo(input.modulo) ||
    !ehModo(input.modo)
  ) {
    return { success: false, error: "Dados inválidos." };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const papel = await getPlatformRole(supabase);
  if (!user || !papel) {
    return {
      success: false,
      error: "Só a equipe Land Grow define os módulos.",
    };
  }
  const acesso = await authorizeOrg(input.orgId, { write: true });
  if (!acesso.ok) return { success: false, error: acesso.error };

  const admin = await createAdminClient();
  const { error } = await admin.from("org_modulos").upsert(
    {
      org_id: input.orgId,
      modulo: input.modulo,
      modo: input.modo,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "org_id,modulo" },
  );
  if (error) return { success: false, error: "Não foi possível salvar." };
  revalidatePath("/admin/clientes");
  revalidatePath("/admin/financeiro");
  return { success: true, data: { modulo: input.modulo, modo: input.modo } };
}

async function conexaoDaEmpresa(
  conexaoId: string,
): Promise<Result<{ id: string; orgId: string; provedor: Provedor }>> {
  if (!uuid.safeParse(conexaoId).success) {
    return { success: false, error: "Conexão inválida." };
  }
  const admin = await createAdminClient();
  const { data } = await admin
    .from("integracoes_conexoes")
    .select("id, org_id, provedor")
    .eq("id", conexaoId)
    .maybeSingle();
  if (!data) return { success: false, error: "Conexão não encontrada." };
  const gate = await autorizarGestaoDeIntegracoes(data.org_id as string);
  if (!gate.ok) return { success: false, error: gate.error };
  // Atualizar e desconectar mexem nos dados: a empresa confirma o código antes.
  if (!gate.equipe && !(await verificadoEmDuasEtapas())) {
    return {
      success: false,
      error: "Confirme o código de verificação. Recarregue a página.",
    };
  }
  return {
    success: true,
    data: {
      id: data.id as string,
      orgId: data.org_id as string,
      provedor: data.provedor as Provedor,
    },
  };
}

export async function sincronizarIntegracao(
  conexaoId: string,
): Promise<Result<{ mensagem: string }>> {
  const conexao = await conexaoDaEmpresa(conexaoId);
  if (!conexao.success) return conexao;
  if (conexao.data.provedor !== "conta_azul") {
    return {
      success: false,
      error: "Esta integração ainda não está disponível.",
    };
  }
  const resultado = await sincronizarContaAzul(conexao.data.id);
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/clientes");
  return resultado.ok
    ? { success: true, data: { mensagem: resultado.mensagem } }
    : { success: false, error: resultado.mensagem };
}

/**
 * Desconecta. O acesso é encerrado também no sistema do cliente quando possível,
 * e as credenciais são apagadas. `apagarDados` remove do PULSO o que foi importado.
 */
export async function desconectarIntegracao(input: {
  conexaoId: string;
  apagarDados: boolean;
}): Promise<Result<{ apagou: boolean }>> {
  const conexao = await conexaoDaEmpresa(input.conexaoId);
  if (!conexao.success) return conexao;
  const admin = await createAdminClient();

  if (conexao.data.provedor === "conta_azul") {
    try {
      const segredo = await lerSegredoDaConexao(conexao.data.id);
      if (segredo?.id_empresa) {
        await revogarContaAzul(segredo.access_token, segredo.id_empresa);
      }
    } catch (erro) {
      // Se não deu para avisar o Conta Azul, o cliente ainda pode revogar por lá.
      console.error("[integracoes] revogar:", erroSeguro(erro));
    }
  }

  await admin
    .from("integracoes_segredos")
    .delete()
    .eq("conexao_id", conexao.data.id);
  await admin
    .from("integracoes_conexoes")
    .update({
      status: "revogada",
      ultimo_erro: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conexao.data.id);

  if (input.apagarDados) {
    await admin
      .from("finance_entries")
      .delete()
      .eq("org_id", conexao.data.orgId)
      .eq("external_provider", conexao.data.provedor);
  }
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/clientes");
  return { success: true, data: { apagou: input.apagarDados } };
}
