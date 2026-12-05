import { origemPublica } from "@/lib/mcp/regras";

/** Diz ao Claude onde se faz o login para usar o servidor do PULSO (RFC 9728). */
export function GET(request: Request): Response {
  return Response.json({
    resource: `${origemPublica(request)}/api/mcp`,
    authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
    bearer_methods_supported: ["header"],
    resource_name: "PULSO",
  });
}
