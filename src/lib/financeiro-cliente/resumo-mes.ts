/** Quanto entrou e saiu em cada mês, por centro de custo. Só o que foi realizado. */
export interface LinhaDoMes {
  tipo: "entrada" | "saida";
  status: string;
  valor: number;
  data: string;
  centro: string | null;
}

export interface CentroDoMes {
  nome: string;
  entrou: number;
  saiu: number;
}

export interface ResumoMes {
  mes: string;
  entrou: number;
  saiu: number;
  centros: CentroDoMes[];
}

export const SEM_CENTRO = "Sem centro de custo";

export function resumirPorMes(linhas: LinhaDoMes[]): ResumoMes[] {
  // Soma em centavos para não acumular erro de ponto flutuante.
  const meses = new Map<string, Map<string, CentroDoMes>>();
  for (const l of linhas) {
    if (l.status !== "realizado") continue;
    const mes = l.data.slice(0, 7);
    const centros = meses.get(mes) ?? new Map<string, CentroDoMes>();
    meses.set(mes, centros);
    const nome = l.centro?.trim() || SEM_CENTRO;
    const chave = nome.toLocaleLowerCase("pt-BR");
    const centro = centros.get(chave) ?? { nome, entrou: 0, saiu: 0 };
    centros.set(chave, centro);
    const centavos = Math.round(l.valor * 100);
    if (l.tipo === "entrada") centro.entrou += centavos;
    else centro.saiu += centavos;
  }
  return [...meses]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([mes, mapa]) => {
      const centros = [...mapa.values()].sort(
        (a, b) => b.saiu - a.saiu || b.entrou - a.entrou,
      );
      return {
        mes,
        entrou: centros.reduce((s, c) => s + c.entrou, 0) / 100,
        saiu: centros.reduce((s, c) => s + c.saiu, 0) / 100,
        centros: centros.map((c) => ({
          nome: c.nome,
          entrou: c.entrou / 100,
          saiu: c.saiu / 100,
        })),
      };
    });
}
