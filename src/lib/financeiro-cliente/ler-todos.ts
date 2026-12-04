/** O Supabase devolve no máximo 1000 linhas por consulta: lê em páginas. */
export async function lerTodos<T>(
  pagina: (
    de: number,
    ate: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    tudo.push(...(data ?? []));
    // shortcut: teto de 50 mil lançamentos por empresa; acima disso, agregar no banco.
    if ((data?.length ?? 0) < 1000 || tudo.length >= 50_000) return tudo;
  }
}
