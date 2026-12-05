import { sendTransactionalEmail } from "@/lib/notify/send-email";
import { isRateLimitedBy } from "@/lib/supabase/rate-limit";

const HORA = 60 * 60 * 1000;

/**
 * E-mail quando algo quebra sem tratamento. Sem `ALERTA_ERRO_EMAIL`, não faz
 * nada. Vai só a rota (modelo, sem nomes), o tipo do erro e o código para achar
 * o registro na Vercel: mensagem, endereço e cabeçalhos podem ter dado de
 * cliente.
 */
export async function avisarErro(
  err: unknown,
  metodo: string,
  onde: { routePath: string; routeType: string },
): Promise<void> {
  try {
    const para = process.env.ALERTA_ERRO_EMAIL;
    if (!para) return;
    // Um aviso por rota por hora, e dez no total: uma falha em laço não enche a
    // caixa.
    const rota = `alerta:${onde.routeType}:${onde.routePath}`;
    if (isRateLimitedBy(rota, { max: 1, windowMs: HORA })) return;
    if (isRateLimitedBy("alerta:geral", { max: 10, windowMs: HORA })) return;

    const codigo =
      typeof err === "object" && err !== null && "digest" in err
        ? String(err.digest)
        : "sem código";
    const envio = await sendTransactionalEmail({
      to: para,
      subject: `PULSO: erro em ${onde.routePath}`,
      text: [
        `Rota: ${metodo} ${onde.routePath} (${onde.routeType})`,
        `Tipo: ${err instanceof Error ? err.name : typeof err}`,
        `Código: ${codigo}`,
        `Quando: ${new Date().toISOString()}`,
        "",
        "Detalhe nos registros (Logs) do projeto na Vercel.",
      ].join("\n"),
    });
    if (!envio.ok) console.error("[alerta] aviso não enviado:", envio.error);
  } catch (falha) {
    console.error("[alerta] falhou ao avisar:", falha);
  }
}
