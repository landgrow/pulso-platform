/**
 * Esconde dado pessoal e bancário no texto ANTES de gravar: a plataforma só
 * precisa de valor, data e centro de custo. Função pura e idempotente.
 *
 * shortcut: não reconhece nome de pessoa; se precisar, só com revisão humana ou
 * NER, e o texto já é criptografado no banco.
 */
const REGRAS: [RegExp, string | ((...partes: string[]) => string)][] = [
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]"],
  // Chave Pix aleatória.
  [
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
    "[chave Pix]",
  ],
  // CNPJ e CPF com pontuação.
  [/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, "[CNPJ]"],
  [/\b\d{3}\.\d{3}\.\d{3}-?\d{2}\b/g, "[CPF]"],
  // Agência e conta, com o rótulo na frente.
  [
    /\b(ag[eê]ncia|ag|conta|c\/c|cc)([.:]?\s*)\d[\d.-]{2,}[\dxX]\b/gi,
    (_tudo, rotulo, meio) => `${rotulo}${meio}••••`,
  ],
  // Telefone formatado.
  [/(\+55\s?)?(\(\d{2}\)|\b\d{2})\s?9?\d{4}-\d{4}\b/g, "[telefone]"],
  // Sequência longa: CPF/CNPJ sem pontos, telefone, código de barras, conta.
  [/\d{10,}/g, "••••"],
];

export function mascarar(texto: string): string {
  return REGRAS.reduce(
    (atual, [padrao, troca]) =>
      typeof troca === "string"
        ? atual.replace(padrao, troca)
        : atual.replace(padrao, troca),
    texto,
  );
}
