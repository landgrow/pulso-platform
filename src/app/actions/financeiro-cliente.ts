"use server";

/**
 * Financeiro do próprio cliente. Toda ação autoriza a pessoa na empresa antes
 * de usar o client admin, e toda consulta filtra por `org_id`: o livro interno
 * da Land Grow é outra organização e não passa por aqui.
 */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeClientSlug } from "@/lib/auth/org-access";
import { podeVerFinanceiroDoCliente } from "@/lib/acesso/recursos";
import { createAdminClient } from "@/lib/supabase/admin";
import { modosDaEmpresa } from "@/lib/integracoes/modulos";
import { hojeEmBrasilia } from "@/lib/financeiro-cliente/carregar";
import { lerTodos } from "@/lib/financeiro-cliente/ler-todos";
import { mascarar } from "@/lib/financeiro-cliente/mascarar";
import { cifrar, decifrar } from "@/lib/financeiro-cliente/cofre";
import { verificadoEmDuasEtapas } from "@/lib/financeiro-cliente/acesso";
import { registrarNoHistorico } from "@/lib/financeiro-cliente/historico";
import { gerarCsv } from "@/lib/financeiro-cliente/exportar";
import {
  conferir,
  lerPlanilha,
  MAX_LINHAS,
  type Lancamento,
  type LancamentoConferido,
  type Leitura,
} from "@/lib/financeiro-cliente/importar";

type Result<T> = { success: true; data: T } | { success: false; error: string };
type Admin = Awaited<ReturnType<typeof createAdminClient>>;

const IMPORTACAO = "importacao";
const FALHA = "Não consegui gravar agora. Tente de novo.";
const SO_INTEGRACAO =
  "Nesta empresa os lançamentos vêm do sistema conectado, não de envio manual.";

const slugSchema = z.string().min(1).max(80);
const dataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const lancamentoSchema = z.object({
  data: dataSchema,
  tipo: z.enum(["entrada", "saida"]),
  valor: z.number().finite().positive().max(999_999_999_999),
  // Mascara de novo no servidor: o navegador não é de confiança.
  descricao: z
    .string()
    .trim()
    .min(1, "Escreva a descrição")
    .max(200)
    .transform(mascarar),
  centro: z.string().trim().max(60).default("").transform(mascarar),
  status: z.enum(["previsto", "realizado"]),
});

async function abrir(slug: string): Promise<
  | {
      ok: true;
      admin: Admin;
      orgId: string;
      userId: string;
      dono: boolean;
      /** Empresa integrada não envia arquivo nem lança à mão. */
      integrado: boolean;
    }
  | { ok: false; error: string }
> {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) return { ok: false, error: "Empresa inválida" };
  const auth = await authorizeClientSlug(parsed.data, {
    write: true,
    recurso: "financeiro",
  });
  if (!auth.ok) return auth;
  if (!podeVerFinanceiroDoCliente(auth.access)) {
    return { ok: false, error: "Só a própria empresa acessa o financeiro" };
  }
  if (!(await verificadoEmDuasEtapas())) {
    return {
      ok: false,
      error: "Confirme o código de verificação. Recarregue a página.",
    };
  }
  const modos = await modosDaEmpresa(auth.org.id);
  if (modos.financeiro === "desligado") {
    return { ok: false, error: "O financeiro está desligado nesta empresa" };
  }
  return {
    ok: true,
    admin: await createAdminClient(),
    orgId: auth.org.id,
    userId: auth.access.user.id,
    dono: auth.access.memberRole === "client_owner",
    integrado: modos.financeiro === "integrado",
  };
}

function atualizar(slug: string): void {
  revalidatePath(`/clientes/${slug}/financeiro`);
}

async function gravadosNoPeriodo(
  admin: Admin,
  orgId: string,
  datas: string[],
): Promise<Lancamento[]> {
  if (datas.length === 0) return [];
  const ordenadas = [...datas].sort();
  const folga = (data: string, dias: number): string =>
    new Date(Date.parse(data) + dias * 86_400_000).toISOString().slice(0, 10);
  const linhas = await lerTodos((de, ate) =>
    admin
      .from("finance_entries")
      .select("competence_date, due_date, kind, amount, description")
      .eq("org_id", orgId)
      .neq("status", "cancelado")
      .gte("competence_date", folga(ordenadas[0]!, -3))
      .lte("competence_date", folga(ordenadas.at(-1)!, 3))
      .order("id")
      .range(de, ate),
  );
  return linhas.map((l) => ({
    data: String(l.competence_date),
    tipo: l.kind as Lancamento["tipo"],
    valor: Number(l.amount) || 0,
    descricao: decifrar(orgId, String(l.description ?? "")),
  }));
}

const previaSchema = z.object({
  linhas: z
    .array(
      z
        .array(
          z.union([z.string().max(500), z.number(), z.boolean(), z.null()]),
        )
        .max(40),
    )
    .min(1, "Arquivo vazio")
    .max(MAX_LINHAS + 20, `Divida o arquivo: até ${MAX_LINHAS} linhas por vez`),
  tipoPadrao: z.enum(["entrada", "saida"]).optional(),
});

export interface Previa {
  itens: LancamentoConferido[];
  ignoradas: Leitura["ignoradas"];
  precisaTipo: boolean;
}

export async function previaImportacao(
  slug: string,
  raw: unknown,
): Promise<Result<Previa>> {
  const parsed = previaSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Arquivo inválido",
    };
  }
  const acesso = await abrir(slug);
  if (!acesso.ok) return { success: false, error: acesso.error };
  if (acesso.integrado) return { success: false, error: SO_INTEGRACAO };

  const leitura = lerPlanilha(
    parsed.data.linhas,
    hojeEmBrasilia(),
    parsed.data.tipoPadrao,
  );
  if (leitura.erro) return { success: false, error: leitura.erro };

  try {
    const gravados = await gravadosNoPeriodo(
      acesso.admin,
      acesso.orgId,
      leitura.itens.map((i) => i.data),
    );
    return {
      success: true,
      data: {
        itens: conferir(leitura.itens, gravados),
        ignoradas: leitura.ignoradas,
        precisaTipo: leitura.precisaTipo,
      },
    };
  } catch {
    return {
      success: false,
      error: "Não consegui comparar com o que já está gravado.",
    };
  }
}

const confirmarSchema = z.object({
  itens: z
    .array(
      lancamentoSchema.extend({
        linha: z.number().int().positive(),
        incluir: z.boolean(),
        /** O que a prévia mostrou: repetido ou parecido marcado entra mesmo assim. */
        visto: z.enum(["novo", "repetido", "parecido"]),
      }),
    )
    .min(1, "Marque ao menos um lançamento")
    .max(MAX_LINHAS),
});

export async function confirmarImportacao(
  slug: string,
  raw: unknown,
): Promise<Result<{ gravados: number; pulados: number }>> {
  const parsed = confirmarSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const acesso = await abrir(slug);
  if (!acesso.ok) return { success: false, error: acesso.error };
  if (acesso.integrado) return { success: false, error: SO_INTEGRACAO };

  try {
    const { itens } = parsed.data;
    // Confere de novo: outro envio pode ter gravado entre a prévia e o clique.
    // Vai o arquivo inteiro, para o pareamento ser o mesmo da prévia.
    const conferidos = conferir(
      itens,
      await gravadosNoPeriodo(
        acesso.admin,
        acesso.orgId,
        itens.map((i) => i.data),
      ),
    );
    const marcados = itens.filter((item) => item.incluir);
    const entram = itens.filter(
      (item, i) =>
        item.incluir &&
        (item.visto !== "novo" || conferidos[i]!.situacao === "novo"),
    );
    const pulados = marcados.length - entram.length;
    if (entram.length === 0) {
      return { success: true, data: { gravados: 0, pulados } };
    }

    const lote = randomUUID();
    const { error } = await acesso.admin.from("finance_entries").insert(
      entram.map((item, i) => ({
        org_id: acesso.orgId,
        kind: item.tipo,
        status: item.status,
        amount: item.valor,
        competence_date: item.data,
        due_date: item.data,
        paid_at: item.status === "realizado" ? item.data : null,
        description: cifrar(acesso.orgId, item.descricao),
        cost_center: item.centro || null,
        source: "manual",
        external_provider: IMPORTACAO,
        external_id: `${lote}:${i}`,
        created_by: acesso.userId,
      })),
    );
    if (error) return { success: false, error: FALHA };
    await registrarNoHistorico(acesso, "importou", entram.length);
    atualizar(slug);
    return { success: true, data: { gravados: entram.length, pulados } };
  } catch {
    return { success: false, error: FALHA };
  }
}

export async function desfazerImportacao(
  slug: string,
  lote: string,
): Promise<Result<{ removidos: number }>> {
  const parsed = z.string().guid().safeParse(lote);
  if (!parsed.success) return { success: false, error: "Importação inválida" };
  const acesso = await abrir(slug);
  if (!acesso.ok) return { success: false, error: acesso.error };

  const { data, error } = await acesso.admin
    .from("finance_entries")
    .delete()
    .eq("org_id", acesso.orgId)
    .eq("external_provider", IMPORTACAO)
    .like("external_id", `${parsed.data}:%`)
    .select("id");
  if (error) return { success: false, error: FALHA };
  await registrarNoHistorico(acesso, "desfez_importacao", data?.length ?? 0);
  atualizar(slug);
  return { success: true, data: { removidos: data?.length ?? 0 } };
}

export async function criarLancamentoDoCliente(
  slug: string,
  raw: unknown,
): Promise<Result<null>> {
  const parsed = lancamentoSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos",
    };
  }
  const acesso = await abrir(slug);
  if (!acesso.ok) return { success: false, error: acesso.error };
  if (acesso.integrado) return { success: false, error: SO_INTEGRACAO };
  const l = parsed.data;

  let descricao: string;
  try {
    descricao = cifrar(acesso.orgId, l.descricao);
  } catch {
    return { success: false, error: FALHA };
  }
  const { error } = await acesso.admin.from("finance_entries").insert({
    org_id: acesso.orgId,
    kind: l.tipo,
    status: l.status,
    amount: l.valor,
    competence_date: l.data,
    due_date: l.data,
    paid_at: l.status === "realizado" ? l.data : null,
    description: descricao,
    cost_center: l.centro || null,
    source: "manual",
    created_by: acesso.userId,
  });
  if (error) return { success: false, error: FALHA };
  await registrarNoHistorico(acesso, "lancou", 1);
  atualizar(slug);
  return { success: true, data: null };
}

const idSchema = z.string().guid();

/** Marca como pago ou recebido. Lançamento vindo de integração não muda aqui. */
export async function quitarLancamentoDoCliente(
  slug: string,
  id: string,
): Promise<Result<null>> {
  if (!idSchema.safeParse(id).success) {
    return { success: false, error: "Lançamento inválido" };
  }
  const acesso = await abrir(slug);
  if (!acesso.ok) return { success: false, error: acesso.error };

  const { data, error } = await acesso.admin
    .from("finance_entries")
    .update({ status: "realizado", paid_at: hojeEmBrasilia() })
    .eq("id", id)
    .eq("org_id", acesso.orgId)
    .neq("source", "integracao")
    .select("id");
  if (error || !data?.length) return { success: false, error: FALHA };
  await registrarNoHistorico(acesso, "quitou", 1);
  atualizar(slug);
  return { success: true, data: null };
}

export async function excluirLancamentoDoCliente(
  slug: string,
  id: string,
): Promise<Result<null>> {
  if (!idSchema.safeParse(id).success) {
    return { success: false, error: "Lançamento inválido" };
  }
  const acesso = await abrir(slug);
  if (!acesso.ok) return { success: false, error: acesso.error };

  const { data, error } = await acesso.admin
    .from("finance_entries")
    .delete()
    .eq("id", id)
    .eq("org_id", acesso.orgId)
    .neq("source", "integracao")
    .select("id");
  if (error || !data?.length) return { success: false, error: FALHA };
  await registrarNoHistorico(acesso, "excluiu", 1);
  atualizar(slug);
  return { success: true, data: null };
}

const SO_DONO = "Só o proprietário da empresa pode fazer isso";

/** CSV com tudo o que é da empresa. Fica registrado no histórico. */
export async function exportarFinanceiro(
  slug: string,
): Promise<Result<{ csv: string }>> {
  const acesso = await abrir(slug);
  if (!acesso.ok) return { success: false, error: acesso.error };
  if (!acesso.dono) return { success: false, error: SO_DONO };

  try {
    const linhas = await lerTodos((de, ate) =>
      acesso.admin
        .from("finance_entries")
        .select(
          "competence_date, kind, status, amount, description, cost_center",
        )
        .eq("org_id", acesso.orgId)
        .order("competence_date")
        .order("id")
        .range(de, ate),
    );
    // Sem registro não sai arquivo: exportação tem que deixar rastro.
    if (!(await registrarNoHistorico(acesso, "exportou", linhas.length))) {
      return { success: false, error: FALHA };
    }
    return {
      success: true,
      data: {
        csv: gerarCsv(
          linhas.map((l) => ({
            data: String(l.competence_date),
            tipo: String(l.kind),
            status: String(l.status),
            valor: Number(l.amount) || 0,
            descricao: decifrar(acesso.orgId, String(l.description ?? "")),
            centro: String(l.cost_center ?? ""),
          })),
        ),
      },
    };
  } catch {
    return { success: false, error: "Não consegui gerar o arquivo." };
  }
}

/** Apaga todos os lançamentos da empresa. Pede a palavra APAGAR. */
export async function apagarFinanceiro(
  slug: string,
  confirmacao: string,
): Promise<Result<{ removidos: number }>> {
  if (confirmacao !== "APAGAR") {
    return { success: false, error: "Digite APAGAR para confirmar" };
  }
  const acesso = await abrir(slug);
  if (!acesso.ok) return { success: false, error: acesso.error };
  if (!acesso.dono) return { success: false, error: SO_DONO };

  const { error, count } = await acesso.admin
    .from("finance_entries")
    .delete({ count: "exact" })
    .eq("org_id", acesso.orgId);
  if (error) return { success: false, error: FALHA };
  await registrarNoHistorico(acesso, "apagou_tudo", count ?? 0);
  atualizar(slug);
  return { success: true, data: { removidos: count ?? 0 } };
}
