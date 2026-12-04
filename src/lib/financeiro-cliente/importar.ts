/**
 * Leitura de planilha (Excel ou CSV) do financeiro do cliente e comparação com
 * o que já está gravado. Funções puras.
 */
import { financeEntryFingerprint } from "@/lib/financeiro/import-csv";
import { mascarar } from "@/lib/financeiro-cliente/mascarar";

export type Celula = string | number | boolean | null;
export type Tipo = "entrada" | "saida";

export interface Lancamento {
  data: string;
  tipo: Tipo;
  valor: number;
  descricao: string;
}

export interface LancamentoLido extends Lancamento {
  linha: number;
  status: "previsto" | "realizado";
  /** Centro de custo; vazio quando o arquivo não informa. */
  centro: string;
}

export type Situacao = "novo" | "repetido" | "parecido";

export interface LancamentoConferido extends LancamentoLido {
  situacao: Situacao;
}

export interface Leitura {
  itens: LancamentoLido[];
  ignoradas: { linha: number; motivo: string }[];
  /** Há linhas sem como saber se é receita ou despesa: perguntar à pessoa. */
  precisaTipo: boolean;
  erro: string | null;
}

export const MAX_LINHAS = 3000;

const COLUNAS = {
  data: [
    "data",
    "data_lancamento",
    "data_do_lancamento",
    "data_de_competencia",
    "data_de_vencimento",
    "data_de_pagamento",
    "data_movimento",
    "data_vencimento",
    "vencimento",
    "competencia",
    "date",
  ],
  valor: ["valor", "valor_r$", "valor_(r$)", "amount", "value"],
  entrada: ["entrada", "entradas", "credito", "credito_(r$)", "receita"],
  saida: ["saida", "saidas", "debito", "debito_(r$)", "despesa"],
  descricao: [
    "descricao",
    "historico",
    "lancamento",
    "detalhes",
    "memo",
    "description",
  ],
  tipo: ["tipo", "natureza", "kind"],
  status: ["status", "situacao"],
  centro: [
    "centro_de_custo",
    "centro_de_custo_1",
    "centro_de_custos",
    "centro_custo",
    "centro_de_resultado",
    "centro",
    "categoria",
    "categoria_1",
  ],
} as const;

type Coluna = keyof typeof COLUNAS;

const TIPOS: Record<string, Tipo> = {
  entrada: "entrada",
  receita: "entrada",
  credito: "entrada",
  c: "entrada",
  receber: "entrada",
  a_receber: "entrada",
  saida: "saida",
  despesa: "saida",
  debito: "saida",
  d: "saida",
  pagar: "saida",
  a_pagar: "saida",
};

const PAGOS = ["pago", "recebido", "realizado", "liquidado", "quitado"];
const ABERTOS = [
  "previsto",
  "aberto",
  "em_aberto",
  "pendente",
  "a_pagar",
  "a_receber",
  "vencido",
  "atrasado",
];

function chave(valor: Celula): string {
  return String(valor ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "_");
}

/** Aceita 1.234,56 · 1,234.56 · 1234.56 · R$ -10 · (10,00) · 10,00 D */
export function lerValor(bruto: Celula): number | null {
  if (typeof bruto === "number") return Number.isFinite(bruto) ? bruto : null;
  let texto = String(bruto ?? "")
    .replace(/r\$/i, "")
    .replace(/\s/g, "");
  if (!texto) return null;
  const negativo = /^\(.*\)$|^-|-$|d$/i.test(texto);
  texto = texto.replace(/[()+\-cd]/gi, "");
  const virgula = texto.lastIndexOf(",");
  const ponto = texto.lastIndexOf(".");
  if (virgula > ponto) texto = texto.replace(/\./g, "").replace(",", ".");
  else if (virgula >= 0) texto = texto.replace(/,/g, "");
  // Só pontos: "1.234" e "1.234.567" são milhar; "1234.56" é decimal.
  else if (/^\d{1,3}(\.\d{3})+$/.test(texto)) texto = texto.replace(/\./g, "");
  if (!/^\d+(\.\d+)?$/.test(texto)) return null;
  const numero = Math.round(Number(texto) * 100) / 100;
  return negativo ? -numero : numero;
}

/** Texto dd/mm/aaaa ou aaaa-mm-dd, ou o número de série de data do Excel. */
export function lerData(bruto: Celula): string | null {
  if (typeof bruto === "number") {
    // 20000 a 80000: de 1954 a 2119. Fora disso não é data.
    if (bruto < 20_000 || bruto > 80_000) return null;
    return new Date(
      Date.UTC(1899, 11, 30) + Math.floor(bruto + 1e-6) * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
  }
  const texto = String(bruto ?? "").trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto);
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s|$)/.exec(texto);
  let partes: [number, number, number];
  if (iso) partes = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (br) {
    const ano = Number(br[3]);
    partes = [ano < 100 ? 2000 + ano : ano, Number(br[2]), Number(br[1])];
  } else return null;
  const [ano, mes, dia] = partes;
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  // Rejeita 31/02 e afins, que o Date empurraria para o mês seguinte.
  if (data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) return null;
  return data.toISOString().slice(0, 10);
}

function acharCabecalho(
  matriz: Celula[][],
): { indice: number; colunas: Partial<Record<Coluna, number>> } | null {
  // Extrato de banco costuma ter título e dados da conta antes do cabeçalho.
  for (let indice = 0; indice < Math.min(matriz.length, 20); indice += 1) {
    const nomes = (matriz[indice] ?? []).map(chave);
    const colunas: Partial<Record<Coluna, number>> = {};
    for (const coluna of Object.keys(COLUNAS) as Coluna[]) {
      for (const nome of COLUNAS[coluna]) {
        const i = nomes.indexOf(nome);
        if (i >= 0) {
          colunas[coluna] = i;
          break;
        }
      }
    }
    const temValor =
      colunas.valor !== undefined ||
      colunas.entrada !== undefined ||
      colunas.saida !== undefined;
    if (colunas.data !== undefined && temValor) return { indice, colunas };
  }
  return null;
}

export function lerPlanilha(
  matriz: Celula[][],
  hoje: string,
  tipoPadrao?: Tipo,
): Leitura {
  const vazio: Leitura = {
    itens: [],
    ignoradas: [],
    precisaTipo: false,
    erro: null,
  };
  const cabecalho = acharCabecalho(matriz);
  if (!cabecalho) {
    return {
      ...vazio,
      erro: 'Não achei o cabeçalho. A planilha precisa das colunas "data", "valor" e "descrição".',
    };
  }
  const { indice, colunas } = cabecalho;
  if (colunas.descricao === undefined) {
    return { ...vazio, erro: 'Falta a coluna "descrição" (ou "histórico").' };
  }
  const corpo = matriz.slice(indice + 1);
  const celula = (linha: Celula[], coluna: Coluna): Celula => {
    const i = colunas[coluna];
    return i === undefined ? null : (linha[i] ?? null);
  };
  // Com algum valor negativo, o sinal diz o que é cada linha (extrato).
  const usaSinal = corpo.some((l) => (lerValor(celula(l, "valor")) ?? 0) < 0);

  const leitura = vazio;
  corpo.forEach((linha, i) => {
    const numero = indice + i + 2;
    if (linha.every((c) => String(c ?? "").trim() === "")) return;
    const ignorar = (motivo: string): void => {
      leitura.ignoradas.push({ linha: numero, motivo });
    };
    const data = lerData(celula(linha, "data"));
    if (!data) return ignorar("sem data válida");
    const texto = (coluna: Coluna, max: number): string =>
      mascarar(String(celula(linha, coluna) ?? "").replace(/\s+/g, " "))
        .trim()
        .slice(0, max);
    const descricao = texto("descricao", 200);
    if (!descricao) return ignorar("sem descrição");
    if (/^saldo\b/i.test(descricao)) return ignorar("linha de saldo");

    let valor = lerValor(celula(linha, "valor"));
    let tipo: Tipo | undefined = TIPOS[chave(celula(linha, "tipo"))];
    const credito = lerValor(celula(linha, "entrada"));
    const debito = lerValor(celula(linha, "saida"));
    if (valor === null && credito) {
      valor = credito;
      tipo = "entrada";
    } else if (valor === null && debito) {
      valor = debito;
      tipo = "saida";
    }
    if (valor === null || valor === 0) return ignorar("sem valor");
    if (!tipo) {
      if (usaSinal) tipo = valor < 0 ? "saida" : "entrada";
      else tipo = tipoPadrao;
    }
    if (!tipo) {
      leitura.precisaTipo = true;
      return;
    }

    const situacao = chave(celula(linha, "status"));
    if (situacao === "cancelado") return ignorar("cancelado");
    const status = PAGOS.includes(situacao)
      ? "realizado"
      : ABERTOS.includes(situacao) || data > hoje
        ? "previsto"
        : "realizado";

    leitura.itens.push({
      linha: numero,
      data,
      tipo,
      valor: Math.abs(valor),
      descricao,
      status,
      centro: texto("centro", 60),
    });
  });
  return leitura;
}

function diasEntre(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

const digital = (l: Lancamento): string =>
  financeEntryFingerprint({
    competenceDate: l.data,
    kind: l.tipo,
    amount: l.valor,
    description: l.descricao,
  });

/**
 * Cada lançamento gravado "explica" no máximo uma linha do arquivo.
 * repetido: igual a um gravado. parecido: mesmo tipo e valor em até 3 dias,
 * ou a mesma linha duas vezes no arquivo. A pessoa decide os dois.
 */
export function conferir(
  itens: LancamentoLido[],
  gravados: Lancamento[],
): LancamentoConferido[] {
  const livres = new Set(gravados.keys());
  const porDigital = new Map<string, number[]>();
  gravados.forEach((g, i) => {
    const d = digital(g);
    porDigital.set(d, [...(porDigital.get(d) ?? []), i]);
  });

  // Os iguais primeiro, para um "parecido" não tomar o par de um igual.
  const saida: LancamentoConferido[] = itens.map((item) => {
    const par = porDigital.get(digital(item))?.shift();
    if (par === undefined) return { ...item, situacao: "novo" };
    livres.delete(par);
    return { ...item, situacao: "repetido" };
  });

  const porValor = new Map<string, number[]>();
  for (const i of livres) {
    const g = gravados[i]!;
    const k = `${g.tipo}|${g.valor.toFixed(2)}`;
    porValor.set(k, [...(porValor.get(k) ?? []), i]);
  }
  const noArquivo = new Set<string>();
  for (const item of saida) {
    const d = digital(item);
    if (item.situacao === "novo") {
      const candidatos = porValor.get(`${item.tipo}|${item.valor.toFixed(2)}`);
      const posicao =
        candidatos?.findIndex(
          (i) => diasEntre(gravados[i]!.data, item.data) <= 3,
        ) ?? -1;
      if (posicao >= 0) {
        candidatos!.splice(posicao, 1);
        item.situacao = "parecido";
      } else if (noArquivo.has(d)) item.situacao = "parecido";
    }
    noArquivo.add(d);
  }
  return saida;
}
