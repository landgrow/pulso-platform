import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  criptografarSegredo,
  descriptografarSegredo,
  referenciaPseudonima,
} from "@/lib/integracoes/seguranca";
import { erroSeguro } from "@/lib/integracoes/minimizacao";
import {
  buscarIdEmpresa,
  buscarParcelas,
  ErroAcessoRevogado,
  renovarTokenContaAzul,
  type TokensContaAzul,
} from "@/lib/integracoes/conectores/conta-azul";
import {
  mapearParcela,
  type LancamentoImportado,
  type TipoParcela,
} from "@/lib/integracoes/conectores/conta-azul-mapa";

export interface ResultadoSync {
  ok: boolean;
  lidos: number;
  gravados: number;
  /** Texto curto, sem dado do cliente, para mostrar na tela. */
  mensagem: string;
}

const PROVEDOR = "conta_azul";
const MARGEM_RENOVACAO_MS = 2 * 60 * 1000;
const TRAVA_VELHA_MS = 10 * 60 * 1000;
const LOTE = 200;

interface SegredoContaAzul extends Record<string, unknown> {
  access_token: string;
  refresh_token: string;
  expira_em: string;
  id_empresa?: string;
}

function hojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function somarMeses(iso: string, meses: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + meses);
  return d.toISOString().slice(0, 10);
}

function lerSegredo(bruto: Record<string, unknown>): SegredoContaAzul {
  const { access_token, refresh_token, expira_em, id_empresa } = bruto;
  if (
    typeof access_token !== "string" ||
    typeof refresh_token !== "string" ||
    typeof expira_em !== "string"
  ) {
    throw new Error("Credenciais da conexão incompletas. Conecte de novo.");
  }
  return {
    access_token,
    refresh_token,
    expira_em,
    ...(typeof id_empresa === "string" ? { id_empresa } : {}),
  };
}

/** Guarda os tokens recém-emitidos (criptografados) preso à conexão. */
export async function guardarTokensContaAzul(
  conexaoId: string,
  tokens: TokensContaAzul,
  idEmpresa?: string | null,
): Promise<SegredoContaAzul> {
  const segredo: SegredoContaAzul = {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expira_em: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    ...(idEmpresa ? { id_empresa: idEmpresa } : {}),
  };
  const admin = await createAdminClient();
  const { error } = await admin.from("integracoes_segredos").upsert(
    {
      conexao_id: conexaoId,
      segredo_enc: criptografarSegredo(segredo, conexaoId),
      chave_versao: 1,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "conexao_id" },
  );
  if (error) throw new Error("Não foi possível guardar as credenciais.");
  return segredo;
}

export async function lerSegredoDaConexao(
  conexaoId: string,
): Promise<SegredoContaAzul | null> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("integracoes_segredos")
    .select("segredo_enc")
    .eq("conexao_id", conexaoId)
    .maybeSingle();
  if (!data?.segredo_enc) return null;
  return lerSegredo(
    descriptografarSegredo(data.segredo_enc as string, conexaoId),
  );
}

async function finalizarLog(
  logId: string,
  campos: {
    status: "ok" | "parcial" | "erro";
    lidos: number;
    gravados: number;
    erro?: string;
  },
): Promise<void> {
  const admin = await createAdminClient();
  await admin
    .from("integracoes_sync_log")
    .update({
      status: campos.status,
      itens_lidos: campos.lidos,
      itens_gravados: campos.gravados,
      erro: campos.erro ?? null,
      concluido_em: new Date().toISOString(),
    })
    .eq("id", logId);
}

/**
 * Sincroniza uma conexão do Conta Azul para o livro financeiro da empresa.
 * Só uma execução por conexão: o Conta Azul troca o refresh token a cada
 * renovação, então duas ao mesmo tempo invalidariam a conexão.
 */
export async function sincronizarContaAzul(
  conexaoId: string,
): Promise<ResultadoSync> {
  const admin = await createAdminClient();

  const { data: conexao } = await admin
    .from("integracoes_conexoes")
    .select("id, org_id, provedor, status, cursor")
    .eq("id", conexaoId)
    .maybeSingle();
  if (!conexao || conexao.provedor !== PROVEDOR) {
    return {
      ok: false,
      lidos: 0,
      gravados: 0,
      mensagem: "Conexão não encontrada.",
    };
  }
  if (conexao.status === "revogada" || conexao.status === "pendente") {
    return {
      ok: false,
      lidos: 0,
      gravados: 0,
      mensagem: "Conexão inativa. Conecte de novo.",
    };
  }
  const orgId = conexao.org_id as string;

  // Trava: derruba execuções antigas que ficaram penduradas e tenta abrir uma nova.
  await admin
    .from("integracoes_sync_log")
    .update({
      status: "erro",
      erro: "Interrompida.",
      concluido_em: new Date().toISOString(),
    })
    .eq("conexao_id", conexaoId)
    .eq("status", "rodando")
    .lt("iniciado_em", new Date(Date.now() - TRAVA_VELHA_MS).toISOString());
  const { data: log, error: erroLog } = await admin
    .from("integracoes_sync_log")
    .insert({ conexao_id: conexaoId, org_id: orgId })
    .select("id")
    .single();
  if (erroLog || !log) {
    return {
      ok: false,
      lidos: 0,
      gravados: 0,
      mensagem: "Já existe uma sincronização em andamento.",
    };
  }
  const logId = log.id as string;
  const inicio = new Date();

  try {
    let segredo = await lerSegredoDaConexao(conexaoId);
    if (!segredo) throw new ErroAcessoRevogado("sem_credenciais");

    if (
      new Date(segredo.expira_em).getTime() - Date.now() <
      MARGEM_RENOVACAO_MS
    ) {
      const novos = await renovarTokenContaAzul(segredo.refresh_token);
      // O novo refresh token precisa ser salvo ANTES de qualquer outra coisa.
      segredo = await guardarTokensContaAzul(
        conexaoId,
        novos,
        segredo.id_empresa ?? null,
      );
    }
    if (!segredo.id_empresa) {
      const id = await buscarIdEmpresa(segredo.access_token);
      if (id) {
        segredo = await guardarTokensContaAzul(
          conexaoId,
          {
            access_token: segredo.access_token,
            refresh_token: segredo.refresh_token,
            expires_in: Math.max(
              60,
              Math.floor(
                (new Date(segredo.expira_em).getTime() - Date.now()) / 1000,
              ),
            ),
          },
          id,
        );
      }
    }

    const cursor = (conexao.cursor ?? {}) as { alteracaoDe?: string };
    const hoje = hojeIso();
    const filtro = {
      vencimentoDe: somarMeses(hoje, -24),
      vencimentoAte: somarMeses(hoje, 24),
      ...(cursor.alteracaoDe ? { alteradoDesde: cursor.alteracaoDe } : {}),
    };

    const gravar = new Map<string, LancamentoImportado>();
    const remover = new Set<string>();
    let lidos = 0;
    let completo = true;

    for (const tipo of ["receber", "pagar"] as TipoParcela[]) {
      const busca = await buscarParcelas(segredo.access_token, tipo, filtro);
      completo = completo && busca.completo;
      lidos += busca.itens.length;
      for (const bruta of busca.itens) {
        const mapeada = mapearParcela(bruta, tipo, {
          hoje,
          referencia: (valor) => referenciaPseudonima(orgId, valor),
        });
        if (!mapeada) continue;
        for (const l of mapeada.gravar) gravar.set(l.external_id, l);
        for (const id of mapeada.remover) remover.add(id);
      }
    }
    for (const id of gravar.keys()) remover.delete(id);

    const linhas = [...gravar.values()].map((l) => ({
      org_id: orgId,
      external_provider: PROVEDOR,
      external_id: l.external_id,
      kind: l.kind,
      status: l.status,
      amount: l.amount,
      currency: "BRL",
      competence_date: l.competence_date,
      due_date: l.due_date,
      paid_at: l.paid_at,
      description: l.description,
      counterparty_ref: l.counterparty_ref,
      source: "integracao",
    }));
    for (let i = 0; i < linhas.length; i += LOTE) {
      const { error } = await admin
        .from("finance_entries")
        .upsert(linhas.slice(i, i + LOTE), {
          onConflict: "org_id,external_provider,external_id",
        });
      if (error) throw new Error("Falha ao gravar os lançamentos.");
    }
    const ids = [...remover];
    for (let i = 0; i < ids.length; i += LOTE) {
      const { error } = await admin
        .from("finance_entries")
        .delete()
        .eq("org_id", orgId)
        .eq("external_provider", PROVEDOR)
        .in("external_id", ids.slice(i, i + LOTE));
      if (error) throw new Error("Falha ao atualizar os lançamentos.");
    }

    await admin
      .from("integracoes_conexoes")
      .update({
        status: "ativa",
        ultimo_sync_em: new Date().toISOString(),
        ultimo_erro: null,
        // Sobreposição de 5 min para não perder alteração feita durante a leitura.
        ...(completo
          ? {
              cursor: {
                alteracaoDe: new Date(
                  inicio.getTime() - 5 * 60 * 1000,
                ).toISOString(),
              },
            }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", conexaoId);
    await finalizarLog(logId, {
      status: completo ? "ok" : "parcial",
      lidos,
      gravados: linhas.length,
    });
    return {
      ok: true,
      lidos,
      gravados: linhas.length,
      mensagem: completo
        ? `${linhas.length} lançamentos atualizados.`
        : `${linhas.length} lançamentos atualizados. Há mais dados; a próxima sincronização continua.`,
    };
  } catch (erro) {
    const revogada = erro instanceof ErroAcessoRevogado;
    const mensagem = revogada
      ? "O acesso ao Conta Azul foi encerrado. Conecte de novo."
      : erroSeguro(erro);
    await admin
      .from("integracoes_conexoes")
      .update({
        status: revogada ? "revogada" : "erro",
        ultimo_erro: mensagem,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conexaoId);
    if (revogada) {
      await admin
        .from("integracoes_segredos")
        .delete()
        .eq("conexao_id", conexaoId);
    }
    await finalizarLog(logId, {
      status: "erro",
      lidos: 0,
      gravados: 0,
      erro: mensagem,
    });
    return { ok: false, lidos: 0, gravados: 0, mensagem };
  }
}

/**
 * Chamado pelo cron: sincroniza as conexões ativas, uma de cada vez, parando
 * quando o tempo da função está acabando.
 */
export async function sincronizarConexoesAtivas(
  limiteMs = 45_000,
): Promise<{ tentadas: number; ok: number }> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("integracoes_conexoes")
    .select("id")
    .eq("provedor", PROVEDOR)
    .in("status", ["ativa", "erro"])
    .order("ultimo_sync_em", { ascending: true, nullsFirst: true });
  const inicio = Date.now();
  let tentadas = 0;
  let ok = 0;
  for (const linha of data ?? []) {
    if (Date.now() - inicio > limiteMs) break;
    tentadas += 1;
    const resultado = await sincronizarContaAzul(linha.id as string);
    if (resultado.ok) ok += 1;
  }
  return { tentadas, ok };
}
