/**
 * Edição do fluxo na tela: adicionar, remover e reconfigurar etapas, e a
 * posição de cada etapa no desenho. Puro, sem banco.
 */

import type { Fluxo, No, Passo } from "./engine";

export const ACIONADOR_ID = "acionador";

export type Ramo = "proximos" | "sim" | "nao";

export function novoFluxo(): Fluxo {
  return {
    nos: [
      {
        id: ACIONADOR_ID,
        passo: {
          tipo: "acionador",
          gatilho: { tipo: "manual", perguntas: [] },
        },
        proximos: [],
      },
    ],
  };
}

function novoId(existentes: readonly No[]): string {
  const usados = new Set(existentes.map((n) => n.id));
  let i = existentes.length;
  let id = `etapa${i}`;
  while (usados.has(id)) {
    i += 1;
    id = `etapa${i}`;
  }
  return id;
}

function passoNovo(passo: Passo): Passo {
  return passo;
}

/** Cria a etapa e liga depois de `aPartirDe`, no ramo escolhido. */
export function adicionarEtapa(
  fluxo: Fluxo,
  aPartirDe: string,
  passo: Passo,
  ramo: Ramo = "proximos",
): { fluxo: Fluxo; id: string } {
  const id = novoId(fluxo.nos);
  const novo: No =
    passo.tipo === "condicao"
      ? { id, passo: passoNovo(passo), proximos: [], sim: [], nao: [] }
      : { id, passo: passoNovo(passo), proximos: [] };
  const nos = fluxo.nos.map((n): No => {
    if (n.id !== aPartirDe) return n;
    if (n.passo.tipo === "condicao" && ramo !== "proximos") {
      return ramo === "sim"
        ? { ...n, sim: [...(n.sim ?? []), id] }
        : { ...n, nao: [...(n.nao ?? []), id] };
    }
    return { ...n, proximos: [...n.proximos, id] };
  });
  return { fluxo: { nos: [...nos, novo] }, id };
}

/** Tira a etapa e religa quem apontava para ela com o que vinha depois. */
export function removerEtapa(fluxo: Fluxo, id: string): Fluxo {
  const alvo = fluxo.nos.find((n) => n.id === id);
  if (!alvo || alvo.passo.tipo === "acionador") return fluxo;
  const herdados = [...alvo.proximos, ...(alvo.sim ?? []), ...(alvo.nao ?? [])];
  const trocar = (lista: string[] | undefined): string[] | undefined => {
    if (!lista) return undefined;
    const saida: string[] = [];
    for (const item of lista) {
      if (item === id) saida.push(...herdados);
      else saida.push(item);
    }
    return [...new Set(saida)];
  };
  const nos = fluxo.nos
    .filter((n) => n.id !== id)
    .map((n): No => {
      const proximos = trocar(n.proximos) ?? [];
      const sim = trocar(n.sim);
      const nao = trocar(n.nao);
      return {
        ...n,
        proximos,
        ...(sim ? { sim } : {}),
        ...(nao ? { nao } : {}),
      };
    });
  return { nos };
}

export function atualizarPasso(fluxo: Fluxo, id: string, passo: Passo): Fluxo {
  return {
    nos: fluxo.nos.map((n): No => {
      if (n.id !== id) return n;
      if (passo.tipo === "condicao") {
        return { ...n, passo, sim: n.sim ?? [], nao: n.nao ?? [] };
      }
      const { sim: _sim, nao: _nao, ...resto } = n;
      void _sim;
      void _nao;
      return { ...resto, passo };
    }),
  };
}

// ─── Desenho ────────────────────────────────────────────────────────────────

export const LARGURA_DO_NO = 280;
export const ALTURA_DO_NO = 84;
const ESPACO_X = 56;
const ESPACO_Y = 72;

export interface PosicaoDoNo {
  x: number;
  y: number;
  nivel: number;
}

export interface DesenhoDoFluxo {
  posicoes: Record<string, PosicaoDoNo>;
  largura: number;
  altura: number;
}

/** Posição de cada etapa: uma linha por nível, centralizada. */
export function desenharFluxo(fluxo: Fluxo): DesenhoDoFluxo {
  const mapa = new Map(fluxo.nos.map((n) => [n.id, n]));
  const nivel = new Map<string, number>();
  const raiz =
    fluxo.nos.find((n) => n.passo.tipo === "acionador") ?? fluxo.nos[0];
  if (raiz) {
    nivel.set(raiz.id, 0);
    // relaxamento por caminho mais longo (o fluxo não tem ciclo; limite de segurança)
    for (let volta = 0; volta < fluxo.nos.length + 1; volta += 1) {
      let mudou = false;
      for (const n of fluxo.nos) {
        const base = nivel.get(n.id);
        if (base === undefined) continue;
        for (const d of [...n.proximos, ...(n.sim ?? []), ...(n.nao ?? [])]) {
          if (!mapa.has(d)) continue;
          if ((nivel.get(d) ?? -1) < base + 1) {
            nivel.set(d, base + 1);
            mudou = true;
          }
        }
      }
      if (!mudou) break;
    }
  }
  // etapas soltas (sem ligação) ficam no fim
  let ultimo = Math.max(0, ...nivel.values());
  for (const n of fluxo.nos) {
    if (!nivel.has(n.id)) {
      ultimo += 1;
      nivel.set(n.id, ultimo);
    }
  }
  const porNivel = new Map<number, string[]>();
  for (const n of fluxo.nos) {
    const nv = nivel.get(n.id)!;
    porNivel.set(nv, [...(porNivel.get(nv) ?? []), n.id]);
  }
  const maxColunas = Math.max(
    1,
    ...[...porNivel.values()].map((l) => l.length),
  );
  const largura = maxColunas * LARGURA_DO_NO + (maxColunas - 1) * ESPACO_X;
  const posicoes: Record<string, PosicaoDoNo> = {};
  for (const [nv, ids] of porNivel) {
    const larguraDaLinha =
      ids.length * LARGURA_DO_NO + (ids.length - 1) * ESPACO_X;
    const inicio = (largura - larguraDaLinha) / 2;
    ids.forEach((id, i) => {
      posicoes[id] = {
        x: inicio + i * (LARGURA_DO_NO + ESPACO_X),
        y: nv * (ALTURA_DO_NO + ESPACO_Y),
        nivel: nv,
      };
    });
  }
  const niveis = Math.max(0, ...porNivel.keys()) + 1;
  return {
    posicoes,
    largura,
    altura: niveis * ALTURA_DO_NO + (niveis - 1) * ESPACO_Y,
  };
}

export interface Ligacao {
  de: string;
  para: string;
  rotulo: "sim" | "nao" | null;
}

export function ligacoesDoFluxo(fluxo: Fluxo): Ligacao[] {
  const ids = new Set(fluxo.nos.map((n) => n.id));
  return fluxo.nos.flatMap((n) => [
    ...n.proximos
      .filter((d) => ids.has(d))
      .map((d): Ligacao => ({ de: n.id, para: d, rotulo: null })),
    ...(n.sim ?? [])
      .filter((d) => ids.has(d))
      .map((d): Ligacao => ({ de: n.id, para: d, rotulo: "sim" })),
    ...(n.nao ?? [])
      .filter((d) => ids.has(d))
      .map((d): Ligacao => ({ de: n.id, para: d, rotulo: "nao" })),
  ]);
}
