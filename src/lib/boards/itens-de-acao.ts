/**
 * Lê uma lista de itens de ação (o que a IA devolve de uma ata) e separa cada
 * linha em título, responsável e prazo. Uma linha por item, no formato:
 *   ação | responsável | prazo
 * Responsável e prazo são opcionais; "a definir" conta como vazio.
 */

export interface ItemDeAcao {
  titulo: string;
  /** Nome como veio no texto; quem chama procura a pessoa. */
  responsavel: string | null;
  /** AAAA-MM-DD */
  prazo: string | null;
}

export const MAX_ITENS_DE_ACAO = 20;

const VAZIOS = new Set([
  "",
  "a definir",
  "a combinar",
  "n/a",
  "-",
  "—",
  "sem prazo",
  "nenhum",
  "indefinido",
]);

function limpa(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

function ehVazio(texto: string): boolean {
  return VAZIOS.has(limpa(texto).toLowerCase());
}

/** "2026-12-10", "10/12/2026" ou "10/12/26" viram AAAA-MM-DD. Outra coisa vira null. */
export function lerPrazo(texto: string): string | null {
  const t = limpa(texto);
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const br = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  let ano: number;
  let mes: number;
  let dia: number;
  if (iso) {
    ano = Number(iso[1]);
    mes = Number(iso[2]);
    dia = Number(iso[3]);
  } else if (br) {
    dia = Number(br[1]);
    mes = Number(br[2]);
    ano = br[3]!.length === 2 ? 2000 + Number(br[3]) : Number(br[3]);
  } else {
    return null;
  }
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    data.getUTCFullYear() !== ano ||
    data.getUTCMonth() !== mes - 1 ||
    data.getUTCDate() !== dia
  ) {
    return null;
  }
  return `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function tiraMarcador(linha: string): string {
  return linha.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, "");
}

export function lerItensDeAcao(texto: string): ItemDeAcao[] {
  const itens: ItemDeAcao[] = [];
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = limpa(tiraMarcador(bruta));
    if (!linha) continue;
    // cabeçalhos como "Itens de ação:" não viram tarefa
    if (/^[^|]{1,60}:$/.test(linha)) continue;
    const [primeiro, segundo, terceiro] = linha.split("|").map(limpa);
    const titulo = (primeiro ?? "").slice(0, 300);
    if (!titulo || ehVazio(titulo)) continue;
    itens.push({
      titulo,
      responsavel: segundo && !ehVazio(segundo) ? segundo.slice(0, 80) : null,
      prazo: terceiro && !ehVazio(terceiro) ? lerPrazo(terceiro) : null,
    });
    if (itens.length >= MAX_ITENS_DE_ACAO) break;
  }
  return itens;
}

/** Acha a pessoa pelo nome escrito no texto (sem acento, por trecho). */
export function acharPessoa<T extends { name: string }>(
  pessoas: readonly T[],
  nome: string | null,
): T | null {
  if (!nome) return null;
  const sem = (t: string): string =>
    t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
  const alvo = sem(nome);
  if (!alvo) return null;
  const exato = pessoas.filter((p) => sem(p.name) === alvo);
  if (exato.length === 1) return exato[0]!;
  const parecidos = pessoas.filter(
    (p) =>
      sem(p.name).includes(alvo) ||
      alvo.includes(sem(p.name).split(" ")[0] ?? "§"),
  );
  return parecidos.length === 1 ? parecidos[0]! : null;
}
