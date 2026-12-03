import { z } from "zod";
import { descricaoDeLancamento } from "@/lib/integracoes/minimizacao";

/**
 * Conversão de uma parcela do Conta Azul para lançamentos do livro financeiro.
 * Função pura: não chama rede nem banco, para testar com exemplos.
 *
 * Minimização: só entram valor, datas, status, a categoria (lista controlada) e
 * uma referência irreversível de quem pagou ou recebeu. A descrição livre, o
 * nome e o documento de cliente e fornecedor são ignorados de propósito.
 *
 * Cada parcela vira até dois lançamentos fixos: `:p` (parte paga, realizada) e
 * `:a` (parte em aberto, prevista). Assim uma parcela que passa de aberta para
 * paga atualiza as mesmas linhas, sem duplicar.
 */

export type TipoParcela = "receber" | "pagar";

export interface LancamentoImportado {
  external_id: string;
  kind: "entrada" | "saida";
  status: "previsto" | "realizado" | "cancelado";
  amount: number;
  competence_date: string;
  due_date: string | null;
  paid_at: string | null;
  description: string;
  counterparty_ref: string | null;
}

export interface ParcelaMapeada {
  gravar: LancamentoImportado[];
  /** external_id de linhas que deixaram de existir (ex.: a parte em aberto foi paga). */
  remover: string[];
}

const pessoaSchema = z
  .object({ id: z.string().optional(), nome: z.string().optional() })
  .partial();

const parcelaSchema = z.object({
  id: z.string().min(1),
  data_vencimento: z.string().optional(),
  data_competencia: z.string().optional(),
  data_alteracao: z.string().optional(),
  status_traduzido: z.string().optional(),
  total: z.number().optional(),
  pago: z.number().optional(),
  nao_pago: z.number().optional(),
  categorias: z
    .array(z.object({ id: z.string().optional(), nome: z.string().optional() }))
    .optional(),
  cliente: pessoaSchema.optional(),
  fornecedor: pessoaSchema.optional(),
});

export const paginaSchema = z.object({
  itens_totais: z.number().optional(),
  itens: z.array(z.unknown()).default([]),
});

function dinheiro(valor: number | undefined): number {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0) {
    return 0;
  }
  return Math.round(valor * 100) / 100;
}

function dia(valor: string | undefined): string | null {
  if (!valor) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(valor);
  return m?.[1] ?? null;
}

const CANCELADOS = new Set(["PERDIDO", "RENEGOCIADO"]);

export function mapearParcela(
  bruta: unknown,
  tipo: TipoParcela,
  opcoes: {
    hoje: string;
    /** Gera a referência irreversível de quem pagou/recebeu. */
    referencia: (valor: string) => string | null;
  },
): ParcelaMapeada | null {
  const lida = parcelaSchema.safeParse(bruta);
  if (!lida.success) return null;
  const p = lida.data;

  const kind = tipo === "receber" ? "entrada" : "saida";
  const contraparte = tipo === "receber" ? p.cliente : p.fornecedor;
  const referencia = contraparte
    ? opcoes.referencia(contraparte.id ?? contraparte.nome ?? "")
    : null;
  const vencimento = dia(p.data_vencimento);
  const competencia = dia(p.data_competencia) ?? vencimento ?? opcoes.hoje;
  const descricao = descricaoDeLancamento({
    tipo: kind,
    categoria: p.categorias?.[0]?.nome ?? null,
  });

  const base = {
    kind,
    competence_date: competencia,
    due_date: vencimento,
    description: descricao,
    counterparty_ref: referencia,
  } as const;

  const idPago = `${p.id}:p`;
  const idAberto = `${p.id}:a`;

  const total = dinheiro(p.total);
  let pago = dinheiro(p.pago);
  let naoPago = dinheiro(p.nao_pago);
  if (p.pago === undefined && p.nao_pago === undefined) naoPago = total;
  if (p.pago === undefined && p.nao_pago !== undefined) {
    pago = Math.max(0, Math.round((total - naoPago) * 100) / 100);
  }

  const status = (p.status_traduzido ?? "").toUpperCase();
  if (CANCELADOS.has(status)) {
    return {
      gravar: [
        {
          ...base,
          external_id: idAberto,
          status: "cancelado",
          amount: total || naoPago,
          paid_at: null,
        },
      ],
      remover: [idPago],
    };
  }

  const gravar: LancamentoImportado[] = [];
  const remover: string[] = [];

  if (pago > 0) {
    // A API não devolve a data do pagamento por parcela; a data da última
    // alteração é a melhor aproximação disponível.
    gravar.push({
      ...base,
      external_id: idPago,
      status: "realizado",
      amount: pago,
      paid_at: dia(p.data_alteracao) ?? vencimento ?? opcoes.hoje,
    });
  } else {
    remover.push(idPago);
  }

  if (naoPago > 0 || (pago === 0 && total > 0)) {
    gravar.push({
      ...base,
      external_id: idAberto,
      status: "previsto",
      amount: naoPago > 0 ? naoPago : total,
      paid_at: null,
    });
  } else {
    remover.push(idAberto);
  }

  return { gravar, remover };
}
