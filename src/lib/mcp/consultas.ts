/**
 * O que o Claude pode ler. Só leitura, colunas escolhidas uma a uma. Nada de
 * financeiro, do método do BIN, de contatos ou de arquivos.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

interface Empresa {
  id: string;
  slug: string;
  name: string;
  plan: string | null;
}

const PAGINA = 1000;

async function tudo<T>(
  consulta: (
    de: number,
    ate: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    const pagina = (data ?? []) as T[];
    linhas.push(...pagina);
    if (pagina.length < PAGINA) return linhas;
  }
}

export async function listarEmpresas(
  db: SupabaseClient,
  slug?: string,
): Promise<Empresa[]> {
  const empresas = await tudo<Empresa>((de, ate) => {
    let q = db
      .from("organizations")
      .select("id, slug, name, plan")
      .is("deleted_at", null);
    if (slug) q = q.eq("slug", slug);
    return q.order("name").range(de, ate);
  });
  if (slug && empresas.length === 0) {
    throw new Error(`Empresa "${slug}" não encontrada. Liste as empresas.`);
  }
  return empresas;
}

export interface Atividade {
  empresa: string;
  titulo: string;
  situacao: string;
  prioridade: string | null;
  prazo: string | null;
  setor: string | null;
  atrasada: boolean;
}

/** Mesma regra do painel: atrasada = prazo antes de hoje e não encerrada. */
export function classificar(
  coluna: string,
  prazo: string | null,
  hoje: string,
): { encerrada: boolean; atrasada: boolean } {
  const encerrada = /conclu|cancel/i.test(coluna);
  return {
    encerrada,
    atrasada: !encerrada && !!prazo && prazo.slice(0, 10) < hoje,
  };
}

/** Atividades em aberto, as de prazo mais antigo primeiro. */
export async function atividadesAbertas(
  db: SupabaseClient,
  slug?: string,
): Promise<Atividade[]> {
  const empresas = await listarEmpresas(db, slug);
  const nomes = new Map(empresas.map((e) => [e.id, e.name]));
  if (empresas.length === 0) return [];
  const quadros = await tudo<{ id: string; org_id: string }>((de, ate) =>
    db
      .from("boards")
      .select("id, org_id")
      .eq("module", "atividades")
      .in("org_id", [...nomes.keys()])
      .order("id")
      .range(de, ate),
  );
  if (quadros.length === 0) return [];
  const ids = quadros.map((q) => q.id);
  const dono = new Map(quadros.map((q) => [q.id, nomes.get(q.org_id) ?? ""]));
  const colunas = await tudo<{ id: string; label: string }>((de, ate) =>
    db
      .from("board_columns")
      .select("id, label")
      .in("board_id", ids)
      .order("id")
      .range(de, ate),
  );
  const rotulo = new Map(colunas.map((c) => [c.id, c.label]));
  const cartoes = await tudo<{
    board_id: string;
    column_id: string;
    titulo: string;
    prioridade: string | null;
    prazo: string | null;
    setor: string | null;
  }>((de, ate) =>
    db
      .from("board_cards")
      .select("board_id, column_id, titulo, prioridade, prazo, setor")
      .in("board_id", ids)
      .order("id")
      .range(de, ate),
  );

  const hoje = new Date().toISOString().slice(0, 10);
  const abertas: Atividade[] = [];
  for (const c of cartoes) {
    const situacao = rotulo.get(c.column_id);
    if (situacao === undefined) continue;
    const { encerrada, atrasada } = classificar(situacao, c.prazo, hoje);
    if (encerrada) continue;
    abertas.push({
      empresa: dono.get(c.board_id) ?? "",
      titulo: c.titulo,
      situacao,
      prioridade: c.prioridade,
      prazo: c.prazo,
      setor: c.setor,
      atrasada,
    });
  }
  return abertas.sort((a, b) =>
    (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"),
  );
}

export async function objetivos(
  db: SupabaseClient,
  slug?: string,
): Promise<unknown[]> {
  const empresas = await listarEmpresas(db, slug);
  const nomes = new Map(empresas.map((e) => [e.id, e.name]));
  if (empresas.length === 0) return [];
  const linhas = await tudo<{
    org_id: string;
    title: string;
    setor: string | null;
    status: string;
    worksmart_key_results: unknown[];
  }>((de, ate) =>
    db
      .from("worksmart_objectives")
      .select(
        "org_id, title, setor, status, worksmart_key_results(title, target_value, current_value, unit)",
      )
      .in("org_id", [...nomes.keys()])
      .order("created_at", { ascending: false })
      .range(de, ate),
  );
  return linhas.map((o) => ({
    empresa: nomes.get(o.org_id),
    objetivo: o.title,
    setor: o.setor,
    situacao: o.status,
    resultados_chave: o.worksmart_key_results,
  }));
}

/** Reuniões a partir de `dias` atrás, incluindo as marcadas para frente. */
export async function reunioes(
  db: SupabaseClient,
  dias: number,
  slug?: string,
): Promise<unknown[]> {
  const empresas = await listarEmpresas(db, slug);
  const nomes = new Map(empresas.map((e) => [e.id, e.name]));
  if (empresas.length === 0) return [];
  const desde = new Date(Date.now() - dias * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const linhas = await tudo<{
    org_id: string;
    titulo: string;
    data: string;
    hora_inicio: string | null;
    resumo: string | null;
  }>((de, ate) =>
    db
      .from("meetings")
      .select("org_id, titulo, data, hora_inicio, resumo")
      .in("org_id", [...nomes.keys()])
      .gte("data", desde)
      .order("data", { ascending: false })
      .range(de, ate),
  );
  return linhas.map((r) => ({
    empresa: nomes.get(r.org_id),
    titulo: r.titulo,
    data: r.data,
    hora: r.hora_inicio,
    resumo: r.resumo?.slice(0, 600) ?? null,
  }));
}

export async function indicadores(
  db: SupabaseClient,
  slug?: string,
): Promise<Record<string, unknown>> {
  const [empresas, abertas, metas, encontros] = await Promise.all([
    listarEmpresas(db, slug),
    atividadesAbertas(db, slug),
    objetivos(db, slug),
    reunioes(db, 30, slug),
  ]);
  const porSituacao: Record<string, number> = {};
  for (const o of metas as { situacao: string }[]) {
    porSituacao[o.situacao] = (porSituacao[o.situacao] ?? 0) + 1;
  }
  return {
    empresas: empresas.length,
    atividades_abertas: abertas.length,
    atividades_atrasadas: abertas.filter((a) => a.atrasada).length,
    objetivos_por_situacao: porSituacao,
    reunioes_ultimos_30_dias_e_futuras: encontros.length,
  };
}
