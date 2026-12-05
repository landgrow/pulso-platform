import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { OAuthGrant } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { ultimaDecisao } from "@/lib/mcp/acesso";
import {
  autorizacaoVale,
  emailLiberado,
  enderecoDoClaude,
  VALIDADE_DIAS,
} from "@/lib/mcp/regras";
import { isPlatformAdmin } from "@/lib/supabase/platform-role-server";
import { getRequestUser } from "@/lib/supabase/request-user";
import { createClient } from "@/lib/supabase/server";
import { decidirConexao, desconectar } from "./actions";

export const metadata: Metadata = { title: "Conexão com o Claude" };

const AVISOS: Record<string, string> = {
  expirou: "Esse pedido venceu. Comece de novo no Claude.",
  destino: "O pedido não veio do Claude e foi barrado.",
  falhou: "Não consegui concluir. Tente de novo.",
  desconectado: "Conexão desligada.",
};

function Moldura({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-surface-1 p-6 text-sm text-text-2">
        <h1 className="text-base font-semibold text-text-1">
          Conexão com o Claude
        </h1>
        {children}
      </div>
    </main>
  );
}

export default async function ConexaoClaude({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string; aviso?: string }>;
}): Promise<JSX.Element> {
  const { authorization_id: pedidoId, aviso } = await searchParams;
  const supabase = await createClient();
  const user = await getRequestUser();
  if (!user) redirect("/login");
  if (!(await isPlatformAdmin(supabase)) || !emailLiberado(user.email)) {
    return (
      <Moldura>
        <p>Esta conta não pode conectar o Claude.</p>
      </Moldura>
    );
  }

  let continuar: string | null = null;
  if (pedidoId) {
    const { data, error } =
      await supabase.auth.oauth.getAuthorizationDetails(pedidoId);
    if (error || !data) {
      return (
        <Moldura>
          <p role="alert">{AVISOS.expirou}</p>
        </Moldura>
      );
    }
    if ("authorization_id" in data) {
      const doClaude = enderecoDoClaude(data.redirect_uri);
      return (
        <Moldura>
          <p>
            <strong>{data.client.name}</strong> quer ler o PULSO com a sua
            conta, por {VALIDADE_DIAS} dias.
          </p>
          <p>
            Poderá ler: empresas, atividades, objetivos, reuniões (com o resumo)
            e contagens. Não lê financeiro e não grava nada. Autorize só se você
            acabou de pedir isso no seu Claude. O que for lido é enviado à
            Anthropic, dona do Claude.
          </p>
          {doClaude ? null : <p role="alert">{AVISOS.destino}</p>}
          <form action={decidirConexao} className="flex gap-2">
            <input type="hidden" name="authorization_id" value={pedidoId} />
            {doClaude ? (
              <Button type="submit" name="decisao" value="autorizar" size="sm">
                Autorizar
              </Button>
            ) : null}
            <Button
              type="submit"
              name="decisao"
              value="recusar"
              size="sm"
              variant="outline"
            >
              Recusar
            </Button>
          </form>
        </Moldura>
      );
    }
    // O Supabase já tinha o consentimento e devolveu o endereço de volta.
    if (enderecoDoClaude(data.redirect_url)) continuar = data.redirect_url;
  }

  const { data: ligacoes, error } = await supabase.auth.oauth.listGrants();
  const linhas = await Promise.all(
    ((ligacoes ?? []) as OAuthGrant[]).map(async (g) => ({
      id: g.client.id,
      nome: g.client.name,
      vale: autorizacaoVale(await ultimaDecisao(user.id, g.client.id)),
    })),
  );

  return (
    <Moldura>
      {aviso && AVISOS[aviso] ? <p role="status">{AVISOS[aviso]}</p> : null}
      {error ? (
        <p role="alert">A conexão ainda não está ligada no Supabase.</p>
      ) : linhas.length === 0 ? (
        <p>
          Nenhuma conexão ativa. Para ligar, adicione o conector no Claude com o
          endereço do PULSO terminado em /api/mcp.
        </p>
      ) : (
        <ul className="space-y-2">
          {linhas.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2">
              <span>
                {l.nome}
                {l.vale ? "" : " (vencida: desligue e conecte de novo)"}
              </span>
              <form action={desconectar}>
                <input type="hidden" name="client_id" value={l.id} />
                <Button type="submit" size="sm" variant="outline">
                  Desconectar
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {continuar && linhas.some((l) => l.vale) ? (
        <a href={continuar} className="text-primary underline">
          Continuar para o Claude
        </a>
      ) : null}
    </Moldura>
  );
}
