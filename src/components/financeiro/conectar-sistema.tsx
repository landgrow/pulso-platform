"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plug, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import {
  desconectarIntegracao,
  sincronizarIntegracao,
} from "@/app/actions/integracoes";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { provedorInfo } from "@/lib/integracoes/catalogo";

const RESULTADO: Record<string, { ok: boolean; texto: string }> = {
  ok: { ok: true, texto: "Sistema conectado." },
  cancelado: { ok: false, texto: "A conexão foi cancelada." },
  estado: { ok: false, texto: "A conexão expirou. Tente de novo." },
  erro: { ok: false, texto: "Não foi possível conectar. Tente de novo." },
};

export interface ConexaoFinanceira {
  id: string;
  status: string;
  ultimoSyncEm: string | null;
  ultimoErro: string | null;
}

/** Empresa integrada: o responsável conecta e acompanha o próprio sistema. */
export function ConectarSistema({
  slug,
  dono,
  disponivel,
  conexao,
}: {
  slug: string;
  dono: boolean;
  /** O ambiente tem o que é preciso para abrir a conexão. */
  disponivel: boolean;
  conexao: ConexaoFinanceira | null;
}): JSX.Element {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [confirmNode, confirm] = useConfirm();
  const contaAzul = provedorInfo("conta_azul")!;
  const conectada = conexao?.status === "ativa";

  useEffect(() => {
    const url = new URL(window.location.href);
    const info = RESULTADO[url.searchParams.get("conta_azul") ?? ""];
    if (!info) return;
    (info.ok ? toast.success : toast.error)(info.texto);
    url.searchParams.delete("conta_azul");
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);

  async function conectar(): Promise<void> {
    const aceito = await confirm({
      title: `Conectar ${contaAzul.nome}`,
      description: `O PULSO vai ler: ${contaAzul.leitura} ${contaAzul.naoGuarda} A leitura é só de consulta: nada é criado nem alterado no ${contaAzul.nome}. Você pode desconectar quando quiser.`,
      confirmLabel: "Entendi, conectar",
      destructive: false,
    });
    if (!aceito) return;
    // A senha é digitada no site do próprio sistema, nunca aqui.
    window.open(
      `/api/integracoes/conta_azul/start?slug=${encodeURIComponent(slug)}&consentimento=1`,
      "_self",
    );
  }

  async function atualizar(id: string): Promise<void> {
    setOcupado(true);
    const r = await sincronizarIntegracao(id);
    setOcupado(false);
    if (r.success) toast.success(r.data.mensagem);
    else toast.error(r.error);
    router.refresh();
  }

  async function desconectar(id: string): Promise<void> {
    const certo = await confirm({
      title: "Desconectar o sistema?",
      description:
        "O PULSO para de ler o sistema e apaga as credenciais guardadas.",
      confirmLabel: "Desconectar",
    });
    if (!certo) return;
    const apagar = await confirm({
      title: "Apagar também os dados importados?",
      description:
        "Confirmar remove do PULSO os lançamentos que vieram deste sistema. Cancelar mantém os dados e só desconecta.",
      confirmLabel: "Apagar os dados",
    });
    setOcupado(true);
    const r = await desconectarIntegracao({
      conexaoId: id,
      apagarDados: apagar,
    });
    setOcupado(false);
    if (r.success) toast.success("Desconectado.");
    else toast.error(r.error);
    router.refresh();
  }

  const ultimaLeitura = conexao?.ultimoSyncEm
    ? new Date(conexao.ultimoSyncEm).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "America/Sao_Paulo",
      })
    : null;

  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface-1 p-4">
      {confirmNode}
      <h2 className="text-sm font-semibold text-text-1">
        {conectada ? `${contaAzul.nome} conectado` : "Seu sistema financeiro"}
      </h2>
      <p className="text-sm text-text-2">
        {conectada
          ? ultimaLeitura
            ? `Última leitura: ${ultimaLeitura}.`
            : "Aguardando a primeira leitura."
          : `Os números desta tela vêm direto do seu sistema. Hoje a conexão disponível é com o ${contaAzul.nome}.`}
      </p>
      {conexao?.ultimoErro ? (
        <p className="text-sm text-destructive">{conexao.ultimoErro}</p>
      ) : null}
      {!dono ? (
        conectada ? null : (
          <p className="text-sm text-text-2">
            A conexão é feita pelo responsável da empresa.
          </p>
        )
      ) : (
        <div className="flex flex-wrap gap-2">
          {conectada ? null : (
            <Button
              type="button"
              size="sm"
              disabled={!disponivel || ocupado}
              onClick={() => void conectar()}
            >
              <Plug className="h-4 w-4" />
              Conectar meu sistema
            </Button>
          )}
          {conexao ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={ocupado}
                onClick={() => void atualizar(conexao.id)}
              >
                {ocupado ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                Atualizar agora
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={ocupado}
                onClick={() => void desconectar(conexao.id)}
              >
                <Unplug className="h-4 w-4" />
                Desconectar
              </Button>
            </>
          ) : null}
        </div>
      )}
      {dono && !conectada && !disponivel ? (
        <p className="text-xs text-text-2">
          A conexão ainda não está liberada. Fale com a Land Grow.
        </p>
      ) : null}
    </section>
  );
}
