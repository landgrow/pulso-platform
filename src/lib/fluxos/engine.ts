/**
 * Fluxos de trabalho: um acionador e etapas ligadas entre si (IA, aprovação,
 * ação na tarefa, condição, mesclagem). Motor puro: quem chama entrega os
 * executores (IA, banco, aviso) e guarda o estado.
 */

import { lerAcao, type Acao } from "@/lib/boards/regras";

export type GatilhoDoFluxo =
  | { tipo: "manual"; perguntas: { id: string; rotulo: string }[] }
  | { tipo: "card_criado" }
  | { tipo: "card_movido"; colunaId: string }
  /** Recebe um POST de outro sistema na URL do fluxo. */
  | { tipo: "webhook" }
  /** Roda no cron do servidor (hoje, uma vez por dia, 8h de Brasília). */
  | { tipo: "agendado"; frequencia: "diaria" | "semanal"; diaSemana: number };

export type CampoDaCondicao = "prioridade" | "status" | "titulo" | "agente";
export type OperadorDaCondicao = "igual" | "diferente" | "contem";

export type Passo =
  | { tipo: "acionador"; gatilho: GatilhoDoFluxo }
  | { tipo: "agente"; instrucoes: string }
  | { tipo: "aprovacao"; userId: string; mensagem: string }
  | { tipo: "acao"; acao: Acao }
  | {
      tipo: "condicao";
      campo: CampoDaCondicao;
      operador: OperadorDaCondicao;
      valor: string;
    }
  | { tipo: "mesclagem" }
  | { tipo: "aguardar"; quantidade: number; unidade: "horas" | "dias" };

export interface No {
  id: string;
  passo: Passo;
  /** Próximas etapas (rodam todas: caminhos paralelos). */
  proximos: string[];
  /** Só na condição: caminho quando é verdade e quando não é. */
  sim?: string[];
  nao?: string[];
}

export interface Fluxo {
  nos: No[];
}

export const LIMITE_DE_PASSOS = 50;

const ACIONADOR = "acionador";

export function noPorId(fluxo: Fluxo, id: string): No | undefined {
  return fluxo.nos.find((n) => n.id === id);
}

export function acionadorDoFluxo(fluxo: Fluxo): No | undefined {
  return fluxo.nos.find((n) => n.passo.tipo === ACIONADOR);
}

function saidas(no: No): string[] {
  return [...no.proximos, ...(no.sim ?? []), ...(no.nao ?? [])];
}

// ─── Validação ──────────────────────────────────────────────────────────────

export interface ProblemaDoFluxo {
  noId: string | null;
  mensagem: string;
}

function problemaDoPasso(no: No): string | null {
  const p = no.passo;
  switch (p.tipo) {
    case "agente":
      return p.instrucoes.trim() ? null : "Adicione as instruções da IA";
    case "aprovacao":
      return p.userId ? null : "Escolha quem aprova";
    case "acao":
      return lerAcao(p.acao) ? null : "Complete a ação";
    case "condicao":
      return p.valor.trim() ? null : "Informe o valor da condição";
    case "acionador":
      if (p.gatilho.tipo === "card_movido" && !p.gatilho.colunaId) {
        return "Escolha a coluna";
      }
      return null;
    case "aguardar":
      return Number.isInteger(p.quantidade) &&
        p.quantidade >= 1 &&
        p.quantidade <= 365
        ? null
        : "Informe quanto tempo esperar";
    case "mesclagem":
      return null;
  }
}

/** Tudo que ainda precisa ser configurado ou que quebra o fluxo. */
export function validarFluxo(fluxo: Fluxo): ProblemaDoFluxo[] {
  const problemas: ProblemaDoFluxo[] = [];
  const ids = new Set<string>();
  for (const no of fluxo.nos) {
    if (ids.has(no.id)) {
      problemas.push({ noId: no.id, mensagem: "Etapa repetida" });
    }
    ids.add(no.id);
  }
  const acionadores = fluxo.nos.filter((n) => n.passo.tipo === ACIONADOR);
  if (acionadores.length !== 1) {
    problemas.push({
      noId: null,
      mensagem: "O fluxo precisa de exatamente um acionador",
    });
  }
  for (const no of fluxo.nos) {
    for (const destino of saidas(no)) {
      if (!ids.has(destino)) {
        problemas.push({
          noId: no.id,
          mensagem: "Ligação para etapa que não existe",
        });
      }
      if (destino === no.id) {
        problemas.push({ noId: no.id, mensagem: "Etapa ligada a ela mesma" });
      }
    }
    const pendente = problemaDoPasso(no);
    if (pendente) problemas.push({ noId: no.id, mensagem: pendente });
  }
  if (temCiclo(fluxo)) {
    problemas.push({
      noId: null,
      mensagem: "O fluxo volta para uma etapa anterior (ciclo)",
    });
  }
  return problemas;
}

export function temCiclo(fluxo: Fluxo): boolean {
  const estado = new Map<string, 0 | 1 | 2>(); // 1 visitando, 2 pronto
  const mapa = new Map(fluxo.nos.map((n) => [n.id, n]));
  function visitar(id: string): boolean {
    const atual = estado.get(id);
    if (atual === 1) return true;
    if (atual === 2) return false;
    estado.set(id, 1);
    const no = mapa.get(id);
    for (const destino of no ? saidas(no) : []) {
      if (mapa.has(destino) && visitar(destino)) return true;
    }
    estado.set(id, 2);
    return false;
  }
  return fluxo.nos.some((n) => visitar(n.id));
}

// ─── Variáveis ──────────────────────────────────────────────────────────────

/** Troca {{chave}} pelo valor guardado. Chave desconhecida vira vazio. */
export function interpolar(
  texto: string,
  variaveis: Readonly<Record<string, string>>,
): string {
  return texto.replace(
    /\{\{\s*([\w.]+)\s*\}\}/g,
    (_, chave: string) => variaveis[chave] ?? "",
  );
}

export function avaliarCondicao(
  passo: Extract<Passo, { tipo: "condicao" }>,
  valorDoCampo: string,
  variaveis: Readonly<Record<string, string>>,
): boolean {
  const alvo = interpolar(passo.valor, variaveis).trim().toLowerCase();
  const atual = valorDoCampo.trim().toLowerCase();
  switch (passo.operador) {
    case "igual":
      return atual === alvo;
    case "diferente":
      return atual !== alvo;
    case "contem":
      return alvo.length > 0 && atual.includes(alvo);
  }
}

// ─── Execução ───────────────────────────────────────────────────────────────

export type StatusDaExecucao =
  "concluida" | "aguardando_aprovacao" | "aguardando_tempo" | "erro";

export interface PassoDoLog {
  noId: string;
  tipo: Passo["tipo"];
  resultado: "ok" | "aguardando" | "erro" | "pulado";
  detalhe: string | null;
  em: string;
}

export interface EstadoDaExecucao {
  /** Etapas que ainda faltam rodar, na ordem. */
  fila: string[];
  variaveis: Record<string, string>;
  log: PassoDoLog[];
  status: StatusDaExecucao;
  /** Etapa de aprovação ou de espera que está parando o fluxo. */
  aguardandoNo: string | null;
  /** Quando a espera acaba (só na etapa Aguardar). */
  retomarEm?: string | null;
  erro: string | null;
}

export interface Executores {
  agente(
    instrucoes: string,
    variaveis: Record<string, string>,
  ): Promise<string>;
  acao(acao: Acao, variaveis: Record<string, string>): Promise<void>;
  pedirAprovacao(
    passo: Extract<Passo, { tipo: "aprovacao" }>,
    variaveis: Record<string, string>,
  ): Promise<void>;
  valorDoCampo(
    campo: CampoDaCondicao,
    variaveis: Record<string, string>,
  ): Promise<string>;
  agora?: () => string;
}

export function estadoInicial(
  fluxo: Fluxo,
  variaveis: Record<string, string>,
): EstadoDaExecucao {
  const inicio = acionadorDoFluxo(fluxo);
  return {
    fila: inicio ? [...inicio.proximos] : [],
    variaveis,
    log: [],
    status: "concluida",
    aguardandoNo: null,
    retomarEm: null,
    erro: null,
  };
}

const MS_POR_UNIDADE = { horas: 3_600_000, dias: 86_400_000 } as const;

export function duracaoDaEspera(
  passo: Extract<Passo, { tipo: "aguardar" }>,
): number {
  return passo.quantidade * MS_POR_UNIDADE[passo.unidade];
}

function registrar(
  estado: EstadoDaExecucao,
  no: No,
  resultado: PassoDoLog["resultado"],
  detalhe: string | null,
  agora: () => string,
): void {
  estado.log.push({
    noId: no.id,
    tipo: no.passo.tipo,
    resultado,
    detalhe,
    em: agora(),
  });
}

/**
 * Roda as etapas da fila até acabar, pedir uma aprovação ou dar erro.
 * Cada etapa roda uma vez por execução, mesmo que dois caminhos cheguem nela
 * (é o que a mesclagem faz). Passa de 50 etapas, para.
 */
export async function executarFluxo(
  fluxo: Fluxo,
  inicial: EstadoDaExecucao,
  exec: Executores,
): Promise<EstadoDaExecucao> {
  const agora = exec.agora ?? ((): string => new Date().toISOString());
  const estado: EstadoDaExecucao = {
    ...inicial,
    fila: [...inicial.fila],
    variaveis: { ...inicial.variaveis },
    log: [...inicial.log],
    status: "concluida",
    aguardandoNo: null,
    retomarEm: null,
    erro: null,
  };
  const jaRodou = new Set(
    estado.log.filter((l) => l.resultado === "ok").map((l) => l.noId),
  );
  let passos = estado.log.length;

  while (estado.fila.length > 0) {
    if (passos >= LIMITE_DE_PASSOS) {
      estado.status = "erro";
      estado.erro = "O fluxo passou do limite de etapas por execução";
      return estado;
    }
    const id = estado.fila.shift()!;
    const no = noPorId(fluxo, id);
    if (!no || jaRodou.has(id)) continue;
    passos += 1;

    try {
      const p = no.passo;
      if (p.tipo === "agente") {
        const saida = await exec.agente(
          interpolar(p.instrucoes, estado.variaveis),
          estado.variaveis,
        );
        estado.variaveis.agente = saida;
        estado.variaveis[`agente_${no.id}`] = saida;
        registrar(estado, no, "ok", saida.slice(0, 300), agora);
        estado.fila.push(...no.proximos);
      } else if (p.tipo === "acao") {
        await exec.acao(p.acao, estado.variaveis);
        registrar(estado, no, "ok", null, agora);
        estado.fila.push(...no.proximos);
      } else if (p.tipo === "condicao") {
        const atual = await exec.valorDoCampo(p.campo, estado.variaveis);
        const verdade = avaliarCondicao(p, atual, estado.variaveis);
        registrar(estado, no, "ok", verdade ? "sim" : "não", agora);
        estado.fila.push(...(verdade ? (no.sim ?? []) : (no.nao ?? [])));
      } else if (p.tipo === "aprovacao") {
        await exec.pedirAprovacao(p, estado.variaveis);
        registrar(estado, no, "aguardando", p.mensagem.slice(0, 300), agora);
        estado.fila.unshift(...no.proximos);
        estado.status = "aguardando_aprovacao";
        estado.aguardandoNo = no.id;
        return estado;
      } else if (p.tipo === "aguardar") {
        const volta = new Date(
          new Date(agora()).getTime() + duracaoDaEspera(p),
        ).toISOString();
        registrar(estado, no, "aguardando", `até ${volta}`, agora);
        estado.fila.unshift(...no.proximos);
        estado.status = "aguardando_tempo";
        estado.aguardandoNo = no.id;
        estado.retomarEm = volta;
        return estado;
      } else if (p.tipo === "mesclagem") {
        registrar(estado, no, "ok", null, agora);
        estado.fila.push(...no.proximos);
      }
      jaRodou.add(id);
    } catch (erro) {
      registrar(
        estado,
        no,
        "erro",
        erro instanceof Error ? erro.message : "Erro na etapa",
        agora,
      );
      estado.status = "erro";
      estado.erro = erro instanceof Error ? erro.message : "Erro na etapa";
      return estado;
    }
  }
  return estado;
}

/** O tempo da etapa Aguardar acabou: a execução volta a andar de onde parou. */
export function retomarAposEspera(
  estado: EstadoDaExecucao,
  agora = new Date().toISOString(),
): EstadoDaExecucao {
  const no = estado.aguardandoNo;
  return {
    ...estado,
    log: estado.log.map((l) =>
      l.noId === no && l.resultado === "aguardando"
        ? {
            ...l,
            resultado: "ok" as const,
            detalhe: "tempo cumprido",
            em: agora,
          }
        : l,
    ),
    status: "concluida",
    aguardandoNo: null,
    retomarEm: null,
  };
}

/** Depois de aprovada, a execução volta a andar de onde parou. */
export function aprovar(
  estado: EstadoDaExecucao,
  noId: string,
  aprovado: boolean,
  agora = new Date().toISOString(),
): EstadoDaExecucao {
  const log = estado.log.map((l) =>
    l.noId === noId && l.resultado === "aguardando"
      ? {
          ...l,
          resultado: aprovado ? ("ok" as const) : ("pulado" as const),
          detalhe: aprovado ? "aprovado" : "reprovado",
          em: agora,
        }
      : l,
  );
  return {
    ...estado,
    log,
    fila: aprovado ? estado.fila : [],
    status: "concluida",
    aguardandoNo: null,
    retomarEm: null,
  };
}

// ─── Leitura do que vem do banco ────────────────────────────────────────────

export function lerFluxo(bruto: unknown): Fluxo {
  if (!bruto || typeof bruto !== "object") return { nos: [] };
  const lista = (bruto as { nos?: unknown }).nos;
  if (!Array.isArray(lista)) return { nos: [] };
  const lerIds = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  const nos = lista.flatMap((item): No[] => {
    if (!item || typeof item !== "object") return [];
    const n = item as Record<string, unknown>;
    if (typeof n.id !== "string" || !n.passo || typeof n.passo !== "object")
      return [];
    const base: No = {
      id: n.id,
      passo: n.passo as Passo,
      proximos: lerIds(n.proximos),
    };
    if (n.sim !== undefined) base.sim = lerIds(n.sim);
    if (n.nao !== undefined) base.nao = lerIds(n.nao);
    return [base];
  });
  return { nos };
}
