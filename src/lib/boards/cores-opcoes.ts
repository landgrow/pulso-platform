/**
 * Cor da pílula de uma opção de campo (seleção única e múltipla). Sem cor
 * gravada no banco, a cor vem do texto da opção: a mesma opção tem sempre a
 * mesma cor, em qualquer quadro.
 */
export interface CorDaOpcao {
  fundo: string;
  texto: string;
}

const PALETA: readonly CorDaOpcao[] = [
  { fundo: "#7C3AED", texto: "#FFFFFF" },
  { fundo: "#2563EB", texto: "#FFFFFF" },
  { fundo: "#0891B2", texto: "#FFFFFF" },
  { fundo: "#16A34A", texto: "#FFFFFF" },
  { fundo: "#CA8A04", texto: "#FFFFFF" },
  { fundo: "#EA580C", texto: "#FFFFFF" },
  { fundo: "#DC2626", texto: "#FFFFFF" },
  { fundo: "#DB2777", texto: "#FFFFFF" },
  { fundo: "#4F46E5", texto: "#FFFFFF" },
  { fundo: "#475569", texto: "#FFFFFF" },
];

function hash(texto: string): number {
  let h = 0;
  for (let i = 0; i < texto.length; i += 1) {
    h = (h * 31 + texto.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function corDaOpcao(opcao: string): CorDaOpcao {
  const chave = opcao.trim().toLowerCase();
  return PALETA[hash(chave) % PALETA.length]!;
}
