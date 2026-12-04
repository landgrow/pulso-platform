"use client";

import type { ReactNode } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { ChartTooltip } from "@/components/charts/chart-tooltip";
import { CHART, CHART_AXIS, formatAxisMoney } from "@/lib/charts/theme";
import type {
  FatiaDeCategoria,
  Indicadores,
} from "@/lib/financeiro-cliente/indicadores";
import { cn, formatCurrency } from "@/lib/utils";

/** Par validado para daltonismo e contraste nos temas claro e escuro. */
const RECEITA = "#6366f1";
const DESPESA = "#d97706";

const pct = (n: number): string => `${n.toLocaleString("pt-BR")}%`;
/** Espaço não separável: "200 mil" não quebra no eixo. */
const eixo = (v: number): string => formatAxisMoney(v).replace(" ", " ");
const mesCurto = (rotulo: string): string => rotulo.split("/")[0] ?? rotulo;

function Cartao({
  titulo,
  valor,
  nota,
  icone,
  cor,
  children,
}: {
  titulo: string;
  valor: string;
  nota: ReactNode;
  icone: ReactNode;
  cor: string;
  children?: ReactNode;
}): JSX.Element {
  return (
    <div className="relative min-w-0 overflow-hidden rounded-xl border border-border bg-surface-1 p-4">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-1"
        style={{ background: cor }}
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-text-2">{titulo}</p>
        <span
          aria-hidden
          className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2"
          style={{ color: cor }}
        >
          {icone}
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-text-1">
        {valor}
      </p>
      <div className="mt-1 text-xs text-text-3">{nota}</div>
      {children}
    </div>
  );
}

function Linha({ valores }: { valores: number[] }): JSX.Element {
  const menor = Math.min(...valores);
  const faixa = Math.max(...valores) - menor || 1;
  const pontos = valores
    .map(
      (v, i) =>
        `${(i / Math.max(1, valores.length - 1)) * 100},${28 - ((v - menor) / faixa) * 24}`,
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      className="mt-2 h-10 w-full"
      aria-hidden
    >
      <polygon
        points={`0,32 ${pontos} 100,32`}
        fill={CHART.net}
        opacity="0.12"
      />
      <polyline
        points={pontos}
        fill="none"
        stroke={CHART.net}
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Resumo({ ind }: { ind: Indicadores }): JSX.Element {
  const meses = ind.realizadoVsPrevisto;
  const sobra = meses.map((m) => ({
    rotulo: m.rotulo,
    sobra: m.entradaTotal - m.saidaTotal,
  }));
  const atual = sobra.at(-1);
  const anterior = sobra.at(-2);
  const variacao =
    atual && anterior ? atual.sobra - anterior.sobra : (null as number | null);
  const em30 = ind.janelas[0];
  const i = ind.inadimplencia;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Cartao
        titulo={`Sobra de ${atual ? mesCurto(atual.rotulo) : "—"}`}
        valor={formatCurrency(atual?.sobra ?? 0)}
        cor={CHART.net}
        icone={<Wallet className="h-4 w-4" />}
        nota={
          variacao === null ? (
            "Receitas menos despesas do mês, pagas ou não."
          ) : (
            <span
              className={cn(
                "inline-flex items-center gap-1 font-medium",
                variacao >= 0 ? "text-positive" : "text-negative",
              )}
            >
              {variacao >= 0 ? (
                <TrendingUp className="h-3.5 w-3.5" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5" />
              )}
              {formatCurrency(Math.abs(variacao))}
              {variacao >= 0 ? " acima" : " abaixo"} do mês anterior
            </span>
          )
        }
      >
        <Linha valores={sobra.map((s) => s.sobra)} />
      </Cartao>
      <Cartao
        titulo="A receber em 30 dias"
        valor={formatCurrency(em30?.aReceber ?? 0)}
        cor={RECEITA}
        icone={<ArrowDownRight className="h-4 w-4" />}
        nota="Parcelas em aberto que vencem na janela."
      />
      <Cartao
        titulo="A pagar em 30 dias"
        valor={formatCurrency(em30?.aPagar ?? 0)}
        cor={DESPESA}
        icone={<ArrowUpRight className="h-4 w-4" />}
        nota={
          em30 ? (
            <span
              className={cn(
                "font-medium",
                em30.saldo >= 0 ? "text-positive" : "text-negative",
              )}
            >
              {em30.saldo >= 0 ? "Sobram " : "Faltam "}
              {formatCurrency(Math.abs(em30.saldo))} na janela
            </span>
          ) : null
        }
      />
      <Cartao
        titulo="Vencido a receber"
        valor={formatCurrency(i.vencidoReceber)}
        cor={CHART.out}
        icone={<Clock className="h-4 w-4" />}
        nota={`${i.quantidadeReceber} parcela(s) esperando cobrança`}
      />
    </div>
  );
}

interface Coluna {
  rotulo: string;
  receita: number;
  despesa: number;
  recebido?: number;
  pago?: number;
}

/** Barras receita x despesa, com a tabela de apoio para quem não lê gráfico. */
function BarrasPorMes({
  dados,
  nomes,
}: {
  dados: Coluna[];
  nomes: [string, string];
}): JSX.Element {
  const comBaixa = dados.some((d) => d.recebido !== undefined);
  return (
    <>
      <div className="mb-3">
        <ChartLegend
          items={[
            { label: nomes[0], color: RECEITA, swatch: "bar" },
            { label: nomes[1], color: DESPESA, swatch: "bar" },
          ]}
        />
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} barGap={2} margin={{ left: 0, right: 4 }}>
            <CartesianGrid
              stroke={CHART.grid}
              strokeDasharray="3 6"
              vertical={false}
            />
            <XAxis dataKey="rotulo" {...CHART_AXIS} />
            <YAxis {...CHART_AXIS} tickFormatter={eixo} width={64} />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={<ChartTooltip />}
            />
            <Bar
              dataKey="receita"
              name={nomes[0]}
              fill={RECEITA}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
            <Bar
              dataKey="despesa"
              name={nomes[1]}
              fill={DESPESA}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-text-2">
        <summary className="cursor-pointer">Ver em tabela</summary>
        <table className="mt-2 w-full tabular-nums">
          <thead>
            <tr className="text-left">
              <th className="py-1 font-medium">Mês</th>
              <th className="py-1 text-right font-medium">{nomes[0]}</th>
              <th className="py-1 text-right font-medium">{nomes[1]}</th>
              {comBaixa ? (
                <>
                  <th className="py-1 text-right font-medium">Recebido</th>
                  <th className="py-1 text-right font-medium">Pago</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {dados.map((d) => (
              <tr key={d.rotulo} className="border-t border-border">
                <td className="py-1">{d.rotulo}</td>
                <td className="py-1 text-right">{formatCurrency(d.receita)}</td>
                <td className="py-1 text-right">{formatCurrency(d.despesa)}</td>
                {comBaixa ? (
                  <>
                    <td className="py-1 text-right">
                      {formatCurrency(d.recebido ?? 0)}
                    </td>
                    <td className="py-1 text-right">
                      {formatCurrency(d.pago ?? 0)}
                    </td>
                  </>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

function Barras({
  itens,
  cor,
}: {
  itens: { nome: string; valor: number; nota?: string }[];
  cor: string;
}): JSX.Element {
  const maior = Math.max(1, ...itens.map((i) => i.valor));
  if (itens.length === 0) {
    return <p className="text-xs text-text-2">Sem lançamentos.</p>;
  }
  return (
    <ul className="space-y-3">
      {itens.map((i) => (
        <li key={i.nome} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-text-1">{i.nome}</span>
            <span className="shrink-0 text-xs tabular-nums text-text-2">
              {formatCurrency(i.valor)}
              {i.nota ? ` · ${i.nota}` : ""}
            </span>
          </div>
          <div className="h-2 rounded-full bg-surface-2">
            <div
              className="h-full rounded-full"
              style={{ width: `${(i.valor / maior) * 100}%`, background: cor }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Anel do quanto do a receber em aberto já venceu. */
function Anel({ valor }: { valor: number }): JSX.Element {
  const raio = 52;
  const volta = 2 * Math.PI * raio;
  const cheio = (Math.min(100, Math.max(0, valor)) / 100) * volta;
  return (
    <div className="relative h-36 w-36 shrink-0">
      <svg
        viewBox="0 0 128 128"
        className="h-full w-full -rotate-90"
        role="img"
        aria-label={`${pct(valor)} do a receber em aberto já venceu`}
      >
        <circle
          cx="64"
          cy="64"
          r={raio}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth="12"
        />
        <circle
          cx="64"
          cy="64"
          r={raio}
          fill="none"
          stroke={CHART.out}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${cheio} ${volta}`}
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="text-2xl font-semibold text-text-1">{pct(valor)}</span>
        <span className="text-[11px] text-text-3">em atraso</span>
      </div>
    </div>
  );
}

const comPct = (
  itens: FatiaDeCategoria[],
): { nome: string; valor: number; nota: string }[] =>
  itens.map((f) => ({ nome: f.nome, valor: f.valor, nota: pct(f.pct) }));

export function PainelIndicadores({ ind }: { ind: Indicadores }): JSX.Element {
  const i = ind.inadimplencia;
  const c = ind.concentracao;
  const p = ind.prazos;
  const faixas = [
    { nome: "Até 30 dias", valor: i.faixas.ate30 },
    { nome: "31 a 60 dias", valor: i.faixas.ate60 },
    { nome: "61 a 90 dias", valor: i.faixas.ate90 },
    { nome: "Mais de 90 dias", valor: i.faixas.acima90 },
  ];
  const extras = [
    p.prazoMedioRecebimentoDias !== null
      ? ["Prazo de recebimento", `${p.prazoMedioRecebimentoDias} dias`]
      : null,
    p.prazoMedioPagamentoDias !== null
      ? ["Prazo de pagamento", `${p.prazoMedioPagamentoDias} dias`]
      : null,
    p.parcelaMediaReceber !== null
      ? ["Parcela média a receber", formatCurrency(p.parcelaMediaReceber)]
      : null,
    p.parcelaMediaPagar !== null
      ? ["Parcela média a pagar", formatCurrency(p.parcelaMediaPagar)]
      : null,
    c.maiorPagadorPct !== null
      ? ["Maior pagador, do a receber", pct(c.maiorPagadorPct)]
      : null,
    c.maiorFornecedorPct !== null
      ? ["Maior fornecedor, do a pagar", pct(c.maiorFornecedorPct)]
      : null,
  ].filter((x): x is [string, string] => x !== null);

  return (
    <div className="space-y-3">
      <Resumo ind={ind} />

      <div className="grid gap-3 lg:grid-cols-5">
        <ChartFrame
          className="min-w-0 lg:col-span-3"
          title="Receitas e despesas"
          hint="Seis meses, pelo mês de competência, pagos ou não."
        >
          <BarrasPorMes
            nomes={["Receitas", "Despesas"]}
            dados={ind.realizadoVsPrevisto.map((m) => ({
              rotulo: mesCurto(m.rotulo),
              receita: m.entradaTotal,
              despesa: m.saidaTotal,
              recebido: m.entradaRealizada,
              pago: m.saidaRealizada,
            }))}
          />
        </ChartFrame>
        <ChartFrame
          className="min-w-0 lg:col-span-2"
          title="O que vem pela frente"
          hint="Parcelas em aberto por vencimento. Não é o saldo do banco."
        >
          <BarrasPorMes
            nomes={["A receber", "A pagar"]}
            dados={ind.vencimentos.map((m) => ({
              rotulo: mesCurto(m.rotulo),
              receita: m.aReceber,
              despesa: m.aPagar,
            }))}
          />
          <dl className="mt-3 grid grid-cols-3 gap-2">
            {ind.janelas.map((j) => (
              <div key={j.dias} className="rounded-lg bg-surface-2 p-2">
                <dt className="text-[11px] text-text-3">{j.dias} dias</dt>
                <dd
                  className={cn(
                    "text-sm font-semibold tabular-nums",
                    j.saldo >= 0 ? "text-positive" : "text-negative",
                  )}
                >
                  {formatCurrency(j.saldo)}
                </dd>
              </div>
            ))}
          </dl>
        </ChartFrame>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <ChartFrame
          title="Inadimplência"
          hint="A receber que venceu e continua em aberto."
        >
          <div className="mb-4 flex items-center gap-4">
            <Anel valor={i.pesoDoAtrasoPct} />
            <div className="min-w-0 space-y-2">
              <p className="text-xs text-text-3">Vencido a receber</p>
              <p className="text-lg font-semibold text-text-1">
                {formatCurrency(i.vencidoReceber)}
              </p>
              <p className="text-xs text-text-3">
                A pagar vencido: {formatCurrency(i.aPagarVencido)}
              </p>
            </div>
          </div>
          <Barras itens={faixas} cor={CHART.out} />
        </ChartFrame>
        <ChartFrame title="De onde vem o dinheiro">
          <Barras itens={comPct(ind.categorias.entrada)} cor={RECEITA} />
        </ChartFrame>
        <ChartFrame title="Para onde vai o dinheiro">
          <Barras itens={comPct(ind.categorias.saida)} cor={DESPESA} />
        </ChartFrame>
      </div>

      {extras.length > 0 ? (
        <dl className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
          {extras.map(([rotulo, valor]) => (
            <div
              key={rotulo}
              className="rounded-xl border border-border bg-surface-1 p-4"
            >
              <dt className="text-xs text-text-2">{rotulo}</dt>
              <dd className="mt-1 text-lg font-semibold text-text-1">
                {valor}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
