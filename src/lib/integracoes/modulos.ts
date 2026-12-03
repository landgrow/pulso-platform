import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  MODULOS,
  type Modulo,
  type ModoModulo,
} from "@/lib/integracoes/catalogo";

/** Modo de cada módulo de uma empresa. Sem linha gravada, vale "nativo". */
export async function modosDaEmpresa(
  orgId: string,
): Promise<Record<Modulo, ModoModulo>> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("org_modulos")
    .select("modulo, modo")
    .eq("org_id", orgId);
  const mapa = Object.fromEntries(MODULOS.map((m) => [m, "nativo"])) as Record<
    Modulo,
    ModoModulo
  >;
  for (const linha of data ?? []) {
    const modulo = linha.modulo as Modulo;
    if (MODULOS.includes(modulo)) mapa[modulo] = linha.modo as ModoModulo;
  }
  return mapa;
}
