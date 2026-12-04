import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { authorizeClientSlug } from "@/lib/auth/org-access";
import { podeVerFinanceiroDoCliente } from "@/lib/acesso/recursos";
import { modosDaEmpresa } from "@/lib/integracoes/modulos";
import {
  carregarFinanceiroDoCliente,
  hojeEmBrasilia,
} from "@/lib/financeiro-cliente/carregar";
import { LancamentosDoCliente } from "@/components/financeiro/lancamentos-do-cliente";
import { PainelIndicadores } from "@/components/financeiro/painel-indicadores";
import { ResumoDoMes } from "@/components/financeiro/resumo-do-mes";
import { DadosDaEmpresa } from "@/components/financeiro/dados-da-empresa";
import { VerificacaoEmDuasEtapas } from "@/components/financeiro/verificacao-duas-etapas";
import { verificadoEmDuasEtapas } from "@/lib/financeiro-cliente/acesso";
import { historicoDoFinanceiro } from "@/lib/financeiro-cliente/historico";
import { EmptyState, PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Financeiro" };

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
          <a
            href="#lancamentos"
            className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
          >
            Importar ou lançar
          </a>
        }
        description={`${auth.org.name} · Entradas, saídas e centro de custo${fonte ? ` · ${fonte}` : ""}${leitura ? `, última leitura ${leitura}` : ""}.`}
      />
      <ResumoDoMes meses={meses} />
      {indicadores ? (
        <PainelIndicadores ind={indicadores} />
      ) : (
        <EmptyState
          title="Ainda não há dados financeiros"
          description="Baixe o arquivo do mês no seu sistema financeiro e envie aqui."
        />
      )}
      <div id="lancamentos">
        <LancamentosDoCliente
          slug={slug}
          hoje={hojeEmBrasilia()}
          podeEditar={auth.access.canWrite}
          registros={registros.slice(0, 30)}
          total={registros.length}
          lotes={lotes.slice(0, 5)}
        />
      </div>
      {dono ? <DadosDaEmpresa slug={slug} eventos={eventos} /> : null}
    </div>
  );
}
