/**
 * Indicadores do financeiro que vem do sistema do cliente (Conta Azul etc.).
 * Funções puras: recebem os lançamentos já importados e a data de hoje.
 *
 * Só há contas a pagar e a receber: o que sai daqui é caixa projetado, não saldo
 * bancário, margem nem DRE. A data de pagamento é aproximada (última alteração).
 */

export interface LancamentoFin {
  kind: "entrada" | "saida";
  status: "previsto" | "realizado" | "cancelado";
  amount: number;
  competence_date: string;
  due_date: string | null;
  paid_at: string | null;
  /** Categoria da lista do sistema do cliente, ou texto genérico. */
  description: string;
  /** Código irreversível de quem pagou ou recebeu. */
  counterparty_ref: string | null;
}

export interface JanelaDeCaixa {
  dias: 30 | 60 | 90;
  aReceber: number;
  aPagar: number;
  saldo: number;
}

export interface MesDeVencimento {
  mes: string;
  rotulo: string;
  aReceber: number;
  aPagar: number;
}

export interface MesRealizado {
  mes: string;
  rotulo: string;
  entradaTotal: number;
  entradaRealizada: number;
  saidaTotal: number;
  saidaRealizada: number;
}

export interface FatiaDeCategoria {
  nome: string;
  valor: number;
  pct: number;
}

export interface Indicadores {
  hoje: string;
  total: number;
  janelas: JanelaDeCaixa[];
  vencimentos: MesDeVencimento[];
  inadimplencia: {
    vencidoReceber: number;
    quantidadeReceber: number;
    faixas: { ate30: number; ate60: number; ate90: number; acima90: number };
    aPagarVencido: number;
    /** Parte do a receber em aberto que já venceu (0 a 100). */
    pesoDoAtrasoPct: number;
  };
  realizadoVsPrevisto: MesRealizado[];
  categorias: { entrada: FatiaDeCategoria[]; saida: FatiaDeCategoria[] };
  concentracao: {
    /** Parcela do a receber em aberto que vem do maior pagador (0 a 100). */
    maiorPagadorPct: number | null;
    maiorFornecedorPct: number | null;
  };
  prazos: {
    parcelaMediaReceber: number | null;
    parcelaMediaPagar: number | null;
    prazoMedioRecebimentoDias: number | null;
    prazoMedioPagamentoDias: number | null;
  };
}

const DIA = 86_400_000;
const MESES = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

function ms(data: string): number {
  return Date.UTC(
    Number(data.slice(0, 4)),
    Number(data.slice(5, 7)) - 1,
    Number(data.slice(8, 10)),
  );
}

function diasEntre(de: string, ate: string): number {
  return Math.round((ms(ate) - ms(de)) / DIA);
}

function somaDias(data: string, n: number): string {
  return new Date(ms(data) + n * DIA).toISOString().slice(0, 10);
}

function arredonda(n: number): number {
  return Math.round(n * 100) / 100;
}

function mesDe(data: string): string {
  return data.slice(0, 7);
}

function somaMes(mes: string, n: number): string {
  const ano = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7)) - 1 + n;
  const d = new Date(Date.UTC(ano, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function rotuloDoMes(mes: string): string {
  return `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes}/${mes.slice(0, 4)}`;
}

function soma(lista: LancamentoFin[]): number {
  return arredonda(lista.reduce((n, l) => n + l.amount, 0));
}

function media(valores: number[]): number | null {
  if (valores.length === 0) return null;
  return arredonda(valores.reduce((n, v) => n + v, 0) / valores.length);
}

function fatias(lista: LancamentoFin[]): FatiaDeCategoria[] {
  const total = soma(lista);
  if (total <= 0) return [];
  const porNome = new Map<string, number>();
  for (const l of lista) {
    porNome.set(l.description, (porNome.get(l.description) ?? 0) + l.amount);
  }
  const ordenadas = [...porNome.entries()].sort((a, b) => b[1] - a[1]);
  const topo = ordenadas.slice(0, 5);
  const resto = ordenadas.slice(5).reduce((n, [, v]) => n + v, 0);
  const itens = resto > 0 ? [...topo, ["Outras", resto] as const] : topo;
  return itens.map(([nome, valor]) => ({
    nome,
    valor: arredonda(valor),
    pct: Math.round((valor / total) * 1000) / 10,
  }));
}

function maiorParcela(lista: LancamentoFin[]): number | null {
  const total = soma(lista);
  if (total <= 0) return null;
  const porPessoa = new Map<string, number>();
  for (const l of lista) {
    if (!l.counterparty_ref) continue;
    porPessoa.set(
      l.counterparty_ref,
      (porPessoa.get(l.counterparty_ref) ?? 0) + l.amount,
    );
  }
  const maior = Math.max(0, ...porPessoa.values());
  return maior > 0 ? Math.round((maior / total) * 1000) / 10 : null;
}

export function calcularIndicadores(
  lancamentos: LancamentoFin[],
  hoje: string,
): Indicadores {
  const ativos = lancamentos.filter((l) => l.status !== "cancelado");
  const abertos = ativos.filter((l) => l.status === "previsto");
  const realizados = ativos.filter((l) => l.status === "realizado");
  const abertosReceber = abertos.filter((l) => l.kind === "entrada");
  const abertosPagar = abertos.filter((l) => l.kind === "saida");

  const janelas = ([30, 60, 90] as const).map((dias) => {
    const limite = somaDias(hoje, dias);
    const dentro = (l: LancamentoFin): boolean =>
      l.due_date !== null && l.due_date >= hoje && l.due_date <= limite;
    const aReceber = soma(abertosReceber.filter(dentro));
    const aPagar = soma(abertosPagar.filter(dentro));
    return { dias, aReceber, aPagar, saldo: arredonda(aReceber - aPagar) };
  });

  const mesAtual = mesDe(hoje);
  const vencimentos: MesDeVencimento[] = [0, 1, 2].map((n) => {
    const mes = somaMes(mesAtual, n);
    const doMes = (l: LancamentoFin): boolean =>
      l.due_date !== null && l.due_date >= hoje && mesDe(l.due_date) === mes;
    return {
      mes,
      rotulo: rotuloDoMes(mes),
      aReceber: soma(abertosReceber.filter(doMes)),
      aPagar: soma(abertosPagar.filter(doMes)),
    };
  });

  const vencidoReceber = abertosReceber.filter(
    (l) => l.due_date !== null && l.due_date < hoje,
  );
  const atraso = (l: LancamentoFin): number =>
    diasEntre(l.due_date ?? hoje, hoje);
  const faixa = (min: number, max: number): number =>
    soma(vencidoReceber.filter((l) => atraso(l) >= min && atraso(l) <= max));
  const totalAbertoReceber = soma(abertosReceber);
  const valorVencido = soma(vencidoReceber);

  const realizadoVsPrevisto: MesRealizado[] = [-5, -4, -3, -2, -1, 0].map(
    (n) => {
      const mes = somaMes(mesAtual, n);
      const doMes = ativos.filter((l) => mesDe(l.competence_date) === mes);
      const entradas = doMes.filter((l) => l.kind === "entrada");
      const saidas = doMes.filter((l) => l.kind === "saida");
      return {
        mes,
        rotulo: rotuloDoMes(mes),
        entradaTotal: soma(entradas),
        entradaRealizada: soma(
          entradas.filter((l) => l.status === "realizado"),
        ),
        saidaTotal: soma(saidas),
        saidaRealizada: soma(saidas.filter((l) => l.status === "realizado")),
      };
    },
  );

  const prazo = (tipo: "entrada" | "saida"): number | null =>
    media(
      realizados
        .filter((l) => l.kind === tipo && l.paid_at !== null)
        .map((l) => diasEntre(l.competence_date, l.paid_at ?? hoje))
        .filter((d) => d >= 0),
    );
  const valoresDe = (tipo: "entrada" | "saida"): number[] =>
    ativos.filter((l) => l.kind === tipo).map((l) => l.amount);

  return {
    hoje,
    total: lancamentos.length,
    janelas,
    vencimentos,
    inadimplencia: {
      vencidoReceber: valorVencido,
      quantidadeReceber: vencidoReceber.length,
      faixas: {
        ate30: faixa(1, 30),
        ate60: faixa(31, 60),
        ate90: faixa(61, 90),
        acima90: faixa(91, Number.POSITIVE_INFINITY),
      },
      aPagarVencido: soma(
        abertosPagar.filter((l) => l.due_date !== null && l.due_date < hoje),
      ),
      pesoDoAtrasoPct:
        totalAbertoReceber > 0
          ? Math.round((valorVencido / totalAbertoReceber) * 1000) / 10
          : 0,
    },
    realizadoVsPrevisto,
    categorias: {
      entrada: fatias(ativos.filter((l) => l.kind === "entrada")),
      saida: fatias(ativos.filter((l) => l.kind === "saida")),
    },
    concentracao: {
      maiorPagadorPct: maiorParcela(abertosReceber),
      maiorFornecedorPct: maiorParcela(abertosPagar),
    },
    prazos: {
      parcelaMediaReceber: media(valoresDe("entrada")),
      parcelaMediaPagar: media(valoresDe("saida")),
      prazoMedioRecebimentoDias: prazo("entrada"),
      prazoMedioPagamentoDias: prazo("saida"),
    },
  };
}

function reais(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}

/**
 * Resumo em texto para o chat da IA. Só números agregados: nenhuma pessoa,
 * nenhum lançamento individual.
 */
export function resumoFinanceiroParaIA(ind: Indicadores): string {
  const linhas = [
    `Financeiro importado do sistema do cliente (contas a pagar e a receber; sem saldo bancário), em ${ind.hoje}:`,
  ];
  for (const j of ind.janelas) {
    linhas.push(
      `- Próximos ${j.dias} dias: a receber ${reais(j.aReceber)}, a pagar ${reais(j.aPagar)}, saldo projetado ${reais(j.saldo)}`,
    );
  }
  const i = ind.inadimplencia;
  linhas.push(
    `- Inadimplência: ${reais(i.vencidoReceber)} vencidos em ${i.quantidadeReceber} parcelas (${i.pesoDoAtrasoPct}% do a receber em aberto); até 30 dias ${reais(i.faixas.ate30)}, 31 a 60 ${reais(i.faixas.ate60)}, 61 a 90 ${reais(i.faixas.ate90)}, acima de 90 ${reais(i.faixas.acima90)}; a pagar vencido ${reais(i.aPagarVencido)}`,
  );
  for (const m of ind.realizadoVsPrevisto) {
    if (m.entradaTotal === 0 && m.saidaTotal === 0) continue;
    linhas.push(
      `- ${m.rotulo}: receita ${reais(m.entradaRealizada)} recebida de ${reais(m.entradaTotal)}; despesa ${reais(m.saidaRealizada)} paga de ${reais(m.saidaTotal)}`,
    );
  }
  const topo = (lista: FatiaDeCategoria[]): string =>
    lista
      .slice(0, 3)
      .map((f) => `${f.nome} ${f.pct}%`)
      .join(", ");
  if (ind.categorias.entrada.length > 0) {
    linhas.push(
      `- Maiores categorias de receita: ${topo(ind.categorias.entrada)}`,
    );
  }
  if (ind.categorias.saida.length > 0) {
    linhas.push(
      `- Maiores categorias de despesa: ${topo(ind.categorias.saida)}`,
    );
  }
  if (ind.concentracao.maiorPagadorPct !== null) {
    linhas.push(
      `- O maior pagador concentra ${ind.concentracao.maiorPagadorPct}% do a receber em aberto`,
    );
  }
  const p = ind.prazos;
  if (p.prazoMedioRecebimentoDias !== null) {
    linhas.push(
      `- Prazo médio de recebimento: ${p.prazoMedioRecebimentoDias} dias (aproximado)`,
    );
  }
  if (p.prazoMedioPagamentoDias !== null) {
    linhas.push(
      `- Prazo médio de pagamento: ${p.prazoMedioPagamentoDias} dias (aproximado)`,
    );
  }
  return linhas.join("\n");
}
