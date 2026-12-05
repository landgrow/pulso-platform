import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context,
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { avisarErro } = await import("@/lib/alerta/erro");
  await avisarErro(err, request.method, context);
};
