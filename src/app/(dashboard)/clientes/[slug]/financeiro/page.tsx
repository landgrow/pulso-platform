import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { authorizeClientSlug } from "@/lib/auth/org-access";
import { podeVerFinanceiroDoCliente } from "@/lib/acesso/recursos";
import { modosDaEmpresa } from "@/lib/integracoes/modulos";
import {
  carregarFinanceiroDoCliente,
  hojeEmBrasilia,
} from "@/lib/financeiro-cliente/carregar";
import {
  ConectarSistema,
  type ConexaoFinanceira,
} from "@/components/financeiro/conectar-sistema";
import { createAdminClient } from "@/lib/supabase/admin";
import { chaveDeIntegracaoConfigurada } from "@/lib/integracoes/seguranca";
import { contaAzulConfigurado } from "@/lib/integracoes/conectores/conta-azul";
import { LancamentosDoCliente } from "@/components/financeiro/lancamentos-do-cliente";
import { PainelIndicadores } from "@/components/financeiro/painel-indicadores";
import { ResumoDoMes } from "@/components/financeiro/resumo-do-mes";
import { DadosDaEmpresa } from "@/components/financeiro/dados-da-empresa";
import { VerificacaoEmDuasEtapas } from "@/components/financeiro/verificacao-duas-etapas";
import { verificadoEmDuasEtapas } from "@/lib/financeiro-cliente/acesso";
import { historicoDoFinanceiro } from "@/lib/financeiro-cliente/historico";
import { EmptyState, PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Financeiro" };

async function conexaoFinanceira(
  orgId: string,
): Promise<ConexaoFinanceira | null> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("integracoes_conexoes")
    .select("id, status, ultimo_sync_em, ultimo_erro")
    .eq("org_id", orgId)
    .eq("provedor", "conta_azul")
    .neq("status", "revogada")
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id as string,
    status: data.status as string,
    ultimoSyncEm: (data.ultimo_sync_em as string | null) ?? null,
    ultimoErro: (data.ultimo_erro as string | null) ?? null,
  };
}

export default async function ClienteFinanceiroPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<JSX.Element> {
  const { slug } = await params;
  const auth = await authorizeClientSlug(slug, { recurso: "financeiro" });
  if (!auth.ok) notFound();
  if (!podeVerFinanceiroDoCliente(auth.access)) {
    if (auth.access.platformRole === null) notFound();
    return (
      <EmptyState
        title="Só a empresa vê o próprio financeiro"
        description="A equipe Land Grow não tem acesso a esta área."
      />
    );
  }

  const modos = await modosDaEmpresa(auth.org.id);
  if (modos.financeiro === "desligado") notFound();

  // Nada do financeiro é carregado antes do código de verificação.
  if (!(await verificadoEmDuasEtapas())) {
    return (
      <div className="space-y-8">
        <PageHeader title="Financeiro" description={auth.org.name} />
        <VerificacaoEmDuasEtapas />
      </div>
    );
  }
  const dono = auth.access.memberRole === "client_owner";
  const eventos = dono ? await historicoDoFinanceiro(auth.org.id) : [];
  const integrado = modos.financeiro === "integrado";
  const conexao = integrado ? await conexaoFinanceira(auth.org.id) : null;

  const { indicadores, meses, fonte, ultimaLeituraEm, registros, lotes } =
    await carregarFinanceiroDoCliente(auth.org.id);
  const leitura = ultimaLeituraEm
    ? new Date(ultimaLeituraEm).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Financeiro"
        actions={
          integrado ? null : (
            <a
              href="#lancamentos"
              className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
            >
              Importar ou lançar
            </a>
          )
        }
        description={`${auth.org.name} · Entradas, saídas e centro de custo${fonte ? ` · ${fonte}` : ""}${leitura ? `, última leitura ${leitura}` : ""}.`}
      />
      {integrado ? (
        <ConectarSistema
          slug={slug}
          dono={dono}
          disponivel={chaveDeIntegracaoConfigurada() && contaAzulConfigurado()}
          conexao={conexao}
        />
      ) : null}
      <ResumoDoMes meses={meses} />
      {indicadores ? (
        <PainelIndicadores ind={indicadores} />
      ) : (
        <EmptyState
          title="Ainda não há dados financeiros"
          description={
            integrado
              ? "Os números aparecem depois da primeira leitura do seu sistema."
              : "Baixe o arquivo do mês no seu sistema financeiro e envie aqui."
          }
        />
      )}
      {integrado && registros.length === 0 ? null : (
        <div id="lancamentos">
          <LancamentosDoCliente
            slug={slug}
            hoje={hojeEmBrasilia()}
            podeEditar={auth.access.canWrite}
            integrado={integrado}
            registros={registros.slice(0, 30)}
            total={registros.length}
            lotes={lotes.slice(0, 5)}
          />
        </div>
      )}
      {dono ? <DadosDaEmpresa slug={slug} eventos={eventos} /> : null}
    </div>
  );
}
