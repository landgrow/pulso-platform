"use client";

import { useState } from "react";
import type { ResumoMes } from "@/lib/financeiro-cliente/resumo-mes";
import { formatCurrency } from "@/lib/utils";

const RECEITA = "#6366f1";
const DESPESA = "#d97706";

function nomeDoMes(mes: string): string {
  const [ano, numero] = mes.split("-").map(Number);
  const texto = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(ano!, numero! - 1, 1)));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function Valor({
  rotulo,
  valor,
  cor,
}: {
  rotulo: string;
  valor: number;
  cor?: string;
}): JSX.Element {
  return (
    <div className="rounded-lg border border-border bg-surface-1 p-4">
      <p className="flex items-center gap-2 text-xs text-text-2">
        {cor ? (
          <span
            aria-hidden
            className="h-2 w-2 rounded-full"
            style={{ background: cor }}
          />
        ) : null}
        {rotulo}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-text-1">
        {formatCurrency(valor)}
      </p>
    </div>
  );
}

export function ResumoDoMes({ meses }: { meses: ResumoMes[] }): JSX.Element {
  const [escolhido, setEscolhido] = useState(meses[0]?.mes ?? "");
  const resumo = meses.find((m) => m.mes === escolhido) ?? meses[0];
  if (!resumo) return <></>;
  const sobra = Math.round((resumo.entrou - resumo.saiu) * 100) / 100;
  const maior = Math.max(1, ...resumo.centros.map((c) => c.saiu));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-2">
          Quanto rolou no mês
        </h2>
        <select
          aria-label="Mês"
          value={resumo.mes}
          onChange={(e) => setEscolhido(e.target.value)}
          className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
        >
          {meses.map((m) => (
            <option key={m.mes} value={m.mes}>
              {nomeDoMes(m.mes)}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Valor rotulo="Entrou" valor={resumo.entrou} cor={RECEITA} />
        <Valor rotulo="Saiu" valor={resumo.saiu} cor={DESPESA} />
        <Valor rotulo={sobra < 0 ? "Faltou" : "Sobrou"} valor={sobra} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-surface-1">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-text-2">
              <th className="px-3 py-2 font-medium">Centro de custo</th>
              <th className="w-1/3 px-3 py-2 font-medium">Peso nas saídas</th>
              <th className="px-3 py-2 text-right font-medium">Saiu</th>
              <th className="px-3 py-2 text-right font-medium">Entrou</th>
            </tr>
          </thead>
          <tbody>
            {resumo.centros.map((c) => {
              const peso = resumo.saiu > 0 ? (c.saiu / resumo.saiu) * 100 : 0;
              return (
                <tr
                  key={c.nome}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-3 py-2 text-text-1">{c.nome}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 rounded-full bg-surface-2">
                        <div
                          className="h-2 rounded-full"
                          style={{
                            width: `${(c.saiu / maior) * 100}%`,
                            background: DESPESA,
                          }}
                        />
                      </div>
                      <span className="w-10 text-right text-xs tabular-nums text-text-2">
                        {Math.round(peso)}%
                      </span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatCurrency(c.saiu)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatCurrency(c.entrou)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-text-3">
        Conta o que já foi pago ou recebido, pela data de cada lançamento.
      </p>
    </section>
  );
}
