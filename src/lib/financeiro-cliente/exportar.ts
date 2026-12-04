/** CSV que abre no Excel em português e pode ser importado de volta. */
export interface LinhaExportada {
  data: string;
  tipo: string;
  status: string;
  valor: number;
  descricao: string;
  centro: string;
}

function campo(texto: string): string {
  // Célula começando com = + - @ seria executada como fórmula no Excel.
  const seguro = /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
  return `"${seguro.replace(/"/g, '""')}"`;
}

export function gerarCsv(linhas: LinhaExportada[]): string {
  const corpo = linhas.map((l) =>
    [
      l.data.split("-").reverse().join("/"),
      l.tipo,
      l.status,
      l.valor.toFixed(2).replace(".", ","),
      campo(l.descricao),
      campo(l.centro),
    ].join(";"),
  );
  // BOM: sem ele o Excel lê os acentos errado.
  return `﻿data;tipo;status;valor;descricao;centro_de_custo\r\n${corpo.join("\r\n")}`;
}
