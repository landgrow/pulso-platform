import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { authorizeClientSlug } from "@/lib/auth/org-access";
import { modosDaEmpresa } from "@/lib/integracoes/modulos";
import { carregarFinanceiroDoCliente } from "@/lib/financeiro-cliente/carregar";
import type {
  FatiaDeCategoria,
  Indicadores,
} from "@/lib/financeiro-cliente/indicadores";
import { formatCurrency } from "@/lib/utils";
import { EmptyState, KpiCard, PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Financeiro" };

function Secao({
  titulo,
  dica,
  children,
}: {
  titulo: string;
  dica?: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-2">
          {titulo}
        </h2>
        {dica ? <p className="text-xs text-text-3">{dica}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Barra({ pct }: { pct: number }): JSX.Element {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
      <div
        className="h-full rounded-full bg-primary"
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
      />
    </div>
  );
}

function ListaDeFatias({
  titulo,
  itens,
}: {
  titulo: string;
  itens: FatiaDeCategoria[];
}): JSX.Element {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface-1 p-4">
      <p className="text-sm font-medium text-text-1">{titulo}</p>
      {itens.length === 0 ? (
        <p className="text-xs text-text-2">Sem lançamentos.</p>
      ) : (
        <ul className="space-y-2.5">
          {itens.map((f) => (
            <li key={f.nome} className="space-y-1">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-text-1">{f.nome}</span>
                <span className="shrink-0 text-xs tabular-nums text-text-2">
                  {formatCurrency(f.valor)} · {f.pct}%
                </span>
              </div>
              <Barra pct={f.pct} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function pctDe(parte: number, total: number): number {
  return total > 0 ? Math.round((parte / total) * 100) : 0;
}

function Painel({ ind }: { ind: Indicadores }): JSX.Element {
  const i = ind.inadimplencia;
  const faixas = [
    { rotulo: "Até 30 dias", valor: i.faixas.ate30 },
    { rotulo: "31 a 60 dias", valor: i.faixas.ate60 },
    { rotulo: "61 a 90 dias", valor: i.faixas.ate90 },
    { rotulo: "Mais de 90 dias", valor: i.faixas.acima90 },
  ];
  const p = ind.prazos;
  const dias = (n: number | null): string => (n === null ? "—" : `${n} dias`);
  const moeda = (n: number | null): string =>
    n === null ? "—" : formatCurrency(n);

  return (
    <div className="space-y-8">
      <Secao
        titulo="Caixa projetado"
        dica="Contas a receber menos contas a pagar que vencem na janela. Não é o saldo do banco."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ind.janelas.map((j) => (
            <KpiCard
              key={j.dias}
              label={`Próximos ${j.dias} dias`}
              value={formatCurrency(j.saldo)}
              hint={`Receber ${formatCurrency(j.aReceber)} · Pagar ${formatCurrency(j.aPagar)}`}
              accent={j.saldo >= 0 ? "lime" : "primary"}
            />
          ))}
        </div>
        <div className="overflow-x-auto rounded-lg border border-border bg-surface-1">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-text-2">
                <th className="px-4 py-2 font-medium">Vencimento</th>
                <th className="px-4 py-2 text-right font-medium">A receber</th>
                <th className="px-4 py-2 text-right font-medium">A pagar</th>
              </tr>
            </thead>
            <tbody>
              {ind.vencimentos.map((m) => (
                <tr
                  key={m.mes}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-4 py-2 text-text-1">{m.rotulo}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCurrency(m.aReceber)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCurrency(m.aPagar)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Secao>

      <Secao
        titulo="Inadimplência"
        dica="Parcelas a receber que já venceram e continuam em aberto."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <KpiCard
            label="Vencido a receber"
            value={formatCurrency(i.vencidoReceber)}
            hint={`${i.quantidadeReceber} parcelas`}
            accent="primary"
          />
          <KpiCard
            label="Peso do atraso"
            value={`${i.pesoDoAtrasoPct}%`}
            hint="do a receber em aberto já venceu"
            accent="neutral"
          />
          <KpiCard
            label="A pagar vencido"
            value={formatCurrency(i.aPagarVencido)}
            accent="neutral"
          />
        </div>
        <ul className="space-y-2.5 rounded-lg border border-border bg-surface-1 p-4">
          {faixas.map((f) => (
            <li key={f.rotulo} className="space-y-1">
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-1">{f.rotulo}</span>
                <span className="text-xs tabular-nums text-text-2">
                  {formatCurrency(f.valor)}
                </span>
              </div>
              <Barra pct={pctDe(f.valor, i.vencidoReceber)} />
            </li>
          ))}
        </ul>
      </Secao>

      <Secao
        titulo="Realizado e previsto"
        dica="Por mês de competência: quanto já foi recebido ou pago do total."
      >
        <div className="overflow-x-auto rounded-lg border border-border bg-surface-1">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-text-2">
                <th className="px-4 py-2 font-medium">Mês</th>
                <th className="px-4 py-2 text-right font-medium">Receita</th>
                <th className="px-4 py-2 text-right font-medium">Recebido</th>
                <th className="px-4 py-2 text-right font-medium">Despesa</th>
                <th className="px-4 py-2 text-right font-medium">Pago</th>
              </tr>
            </thead>
            <tbody>
              {ind.realizadoVsPrevisto.map((m) => (
                <tr
                  key={m.mes}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-4 py-2 text-text-1">{m.rotulo}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCurrency(m.entradaTotal)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCurrency(m.entradaRealizada)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCurrency(m.saidaTotal)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatCurrency(m.saidaRealizada)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Secao>

      <Secao
        titulo="Concentração por categoria"
        dica="Onde está o peso das receitas e das despesas."
      >
        <div className="grid gap-3 lg:grid-cols-2">
          <ListaDeFatias titulo="Receitas" itens={ind.categorias.entrada} />
          <ListaDeFatias titulo="Despesas" itens={ind.categorias.saida} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <KpiCard
            label="Maior pagador"
            value={
              ind.concentracao.maiorPagadorPct === null
                ? "—"
                : `${ind.concentracao.maiorPagadorPct}%`
            }
            hint="do a receber em aberto vem de um só cliente"
            accent="neutral"
          />
          <KpiCard
            label="Maior fornecedor"
            value={
              ind.concentracao.maiorFornecedorPct === null
                ? "—"
                : `${ind.concentracao.maiorFornecedorPct}%`
            }
            hint="do a pagar em aberto vai para um só fornecedor"
            accent="neutral"
          />
        </div>
      </Secao>

      <Secao
        titulo="Prazos e tamanho das parcelas"
        dica="Prazo de recebimento e de pagamento é aproximado: o sistema não informa a data exata."
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard
            label="Prazo de recebimento"
            value={dias(p.prazoMedioRecebimentoDias)}
            accent="neutral"
          />
          <KpiCard
            label="Prazo de pagamento"
            value={dias(p.prazoMedioPagamentoDias)}
            accent="neutral"
          />
          <KpiCard
            label="Parcela média a receber"
            value={moeda(p.parcelaMediaReceber)}
            accent="neutral"
          />
          <KpiCard
            label="Parcela média a pagar"
            value={moeda(p.parcelaMediaPagar)}
            accent="neutral"
          />
        </div>
      </Secao>
    </div>
  );
}

export default async function ClienteFinanceiroPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<JSX.Element> {
  const { slug } = await params;
  const auth = await authorizeClientSlug(slug, { recurso: "financeiro" });
  if (!auth.ok) notFound();

  const modos = await modosDaEmpresa(auth.org.id);
  if (modos.financeiro !== "integrado") notFound();

  const { indicadores, fonte, ultimaLeituraEm } =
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
        description={`${auth.org.name} · Contas a pagar e a receber${fonte ? ` vindas do ${fonte}` : ""}${leitura ? ` · última leitura ${leitura}` : ""}.`}
      />
      {indicadores ? (
        <Painel ind={indicadores} />
      ) : (
        <EmptyState
          title="Ainda não há dados financeiros"
          description="Quando o sistema financeiro do cliente for conectado e a primeira leitura terminar, os indicadores aparecem aqui."
        />
      )}
    </div>
  );
}
