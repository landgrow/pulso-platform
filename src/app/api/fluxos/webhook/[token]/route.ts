import { NextResponse } from "next/server";
import { executarFluxoPorWebhook } from "@/app/actions/boards";

export const runtime = "nodejs";
export const maxDuration = 60;

const LIMITE_BYTES = 20_000;

/**
 * Webhook de um fluxo de trabalho. O token da URL é a credencial.
 * Corpo: JSON com campos de texto, número ou verdadeiro/falso; cada campo vira
 * {{entrada.campo}}. O campo "cardId" liga o fluxo a uma tarefa do quadro.
 */
export async function POST(
  request: Request,
  contexto: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await contexto.params;
  const declarado = Number(request.headers.get("content-length") ?? 0);
  if (declarado > LIMITE_BYTES) {
    return NextResponse.json({ error: "Corpo grande demais" }, { status: 413 });
  }
  const texto = await request.text();
  if (texto.length > LIMITE_BYTES) {
    return NextResponse.json({ error: "Corpo grande demais" }, { status: 413 });
  }
  let corpo: unknown = {};
  if (texto.trim()) {
    try {
      corpo = JSON.parse(texto) as unknown;
    } catch {
      return NextResponse.json(
        { error: "Envie um JSON válido" },
        { status: 400 },
      );
    }
  }
  const resultado = await executarFluxoPorWebhook(token, corpo);
  if (!resultado.ok) {
    return NextResponse.json(
      { error: resultado.erro },
      { status: resultado.codigo },
    );
  }
  return NextResponse.json(
    { ok: true, execucaoId: resultado.execucaoId, status: resultado.status },
    { status: 202 },
  );
}
