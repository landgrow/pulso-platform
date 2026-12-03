/**
 * Minimização de dados: só entra no PULSO o que o painel precisa.
 *
 * Regra de ouro: texto livre de ERP/CRM costuma ter nome de pessoa, CPF, CNPJ,
 * telefone e e-mail. Por isso o conector NÃO importa descrição livre por
 * padrão; usa só categoria e tipo (listas controladas). Quando um texto livre
 * for liberado no futuro, ele passa por `removerDadosPessoais` e por
 * `limitarTexto` antes de gravar. Nome de pessoa não é detectável por regra:
 * esse é o motivo de a descrição livre ficar de fora.
 */

const REMOVIDO = "[removido]";

const PADROES: RegExp[] = [
  // e-mail
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
  // CNPJ com ou sem pontuação
  /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g,
  // CPF com ou sem pontuação
  /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,
  // telefone brasileiro (com ou sem DDD, +55, 9 inicial)
  /(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?9?\d{4}[-\s]?\d{4}\b/g,
  // links
  /https?:\/\/\S+/gi,
  // qualquer sequência longa de dígitos (conta, agência, boleto, chave)
  /\b\d{8,}\b/g,
];

export function removerDadosPessoais(texto: string): string {
  return PADROES.reduce(
    (atual, padrao) => atual.replace(padrao, REMOVIDO),
    texto,
  );
}

export function limitarTexto(texto: string, max: number): string {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length <= max ? limpo : `${limpo.slice(0, max - 1).trimEnd()}…`;
}

/** Texto de apoio que pode ser gravado: sem dado pessoal e curto. */
export function textoSeguro(
  texto: string | null | undefined,
  max = 80,
): string {
  if (!texto) return "";
  return limitarTexto(removerDadosPessoais(texto), max);
}

/**
 * Descrição de um lançamento importado: só tipo e categoria (lista controlada
 * do próprio ERP). Nunca a descrição livre.
 */
export function descricaoDeLancamento(input: {
  tipo: "entrada" | "saida";
  categoria?: string | null;
}): string {
  const categoria = textoSeguro(input.categoria, 60);
  if (categoria && categoria !== REMOVIDO) return categoria;
  return input.tipo === "entrada"
    ? "Recebimento importado"
    : "Pagamento importado";
}

/**
 * Registro de erro sem vazar token, e-mail ou documento. Vai para a tela e para
 * o histórico de sincronização.
 */
export function erroSeguro(erro: unknown, max = 200): string {
  const bruto = erro instanceof Error ? erro.message : String(erro);
  const semToken = bruto.replace(
    /(bearer\s+|token["':=\s]+|secret["':=\s]+|key["':=\s]+)[A-Za-z0-9._~+/=-]{8,}/gi,
    "$1[removido]",
  );
  return limitarTexto(removerDadosPessoais(semToken), max);
}
