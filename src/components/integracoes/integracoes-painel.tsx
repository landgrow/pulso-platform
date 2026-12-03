"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plug, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MenuSelect } from "@/components/ui/menu-select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { formatCurrency } from "@/lib/utils";
import {
  CATALOGO,
  MODO_ROTULO,
  MODOS,
  MODULOS,
  MODULO_ROTULO,
  type Modulo,
  type ProvedorInfo,
} from "@/lib/integracoes/catalogo";
import {
  carregarPainelIntegracoes,
  definirModoModulo,
  desconectarIntegracao,
  sincronizarIntegracao,
  type ConexaoResumo,
  type PainelIntegracoes,
} from "@/app/actions/integracoes";

const STATUS_ROTULO: Record<ConexaoResumo["status"], string> = {
  pendente: "Pendente",
  ativa: "Conectada",
  erro: "Com erro",
  revogada: "Desconectada",
};

const RESULTADO_URL: Record<string, { ok: boolean; texto: string }> = {
  ok: { ok: true, texto: "Conta Azul conectada." },
  cancelado: { ok: false, texto: "A conexão foi cancelada." },
  estado: { ok: false, texto: "A conexão expirou. Tente de novo." },
  erro: { ok: false, texto: "Não foi possível conectar. Tente de novo." },
};

function quando(iso: string | null): string {
  if (!iso) return "ainda não sincronizou";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function IntegracoesPainel({
  orgId,
  orgSlug,
}: {
  orgId: string;
  orgSlug: string;
}): JSX.Element {
  const [painel, setPainel] = useState<PainelIntegracoes | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmNode, confirm] = useConfirm();

  const recarregar = useCallback(async (): Promise<void> => {
    const r = await carregarPainelIntegracoes(orgId);
    if (r.success) {
      setPainel(r.data);
      setErro(null);
    } else {
      setErro(r.error);
    }
  }, [orgId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void recarregar();
  }, [recarregar]);

  useEffect(() => {
    // Mensagem de quando o usuário volta do login do sistema do cliente.
    const params = new URLSearchParams(window.location.search);
    const resultado = params.get("conta_azul");
    if (!resultado) return;
    const info = RESULTADO_URL[resultado];
    if (info) (info.ok ? toast.success : toast.error)(info.texto);
    params.delete("conta_azul");
    const resto = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${resto ? `?${resto}` : ""}`,
    );
  }, []);

  async function mudarModo(modulo: Modulo, modo: string): Promise<void> {
    setOcupado(`modo-${modulo}`);
    const r = await definirModoModulo({ orgId, modulo, modo });
    setOcupado(null);
    if (!r.success) return void toast.error(r.error);
    toast.success(`${MODULO_ROTULO[modulo]}: ${MODO_ROTULO[r.data.modo]}.`);
    await recarregar();
  }

  async function conectar(provedor: ProvedorInfo): Promise<void> {
    const aceito = await confirm({
      title: `Conectar ${provedor.nome}`,
      description: `O PULSO vai ler: ${provedor.leitura} ${provedor.naoGuarda} A leitura é só de consulta: nada é criado nem alterado no ${provedor.nome}. A empresa pode desconectar quando quiser.`,
      confirmLabel: "Entendi, conectar",
      destructive: false,
    });
    if (!aceito) return;
    // Navegação completa: a rota de início redireciona para o login do sistema do cliente.
    window.open(
      `/api/integracoes/${provedor.id}/start?slug=${encodeURIComponent(orgSlug)}&consentimento=1`,
      "_self",
    );
  }

  async function sincronizar(conexao: ConexaoResumo): Promise<void> {
    setOcupado(conexao.id);
    const r = await sincronizarIntegracao(conexao.id);
    setOcupado(null);
    if (r.success) toast.success(r.data.mensagem);
    else toast.error(r.error);
    await recarregar();
  }

  async function desconectar(conexao: ConexaoResumo): Promise<void> {
    const certo = await confirm({
      title: "Desconectar esta integração?",
      description:
        "O PULSO para de ler o sistema e apaga as credenciais guardadas. Na próxima tela você escolhe o que fazer com os dados já importados.",
      confirmLabel: "Desconectar",
    });
    if (!certo) return;
    const apagar = await confirm({
      title: "Apagar também os dados importados?",
      description:
        "Confirmar remove do PULSO os lançamentos que vieram deste sistema. Cancelar mantém os dados e só desconecta.",
      confirmLabel: "Apagar os dados",
    });
    setOcupado(conexao.id);
    const r = await desconectarIntegracao({
      conexaoId: conexao.id,
      apagarDados: apagar,
    });
    setOcupado(null);
    if (r.success) {
      toast.success(
        r.data.apagou ? "Desconectado e dados apagados." : "Desconectado.",
      );
    } else {
      toast.error(r.error);
    }
    await recarregar();
  }

  if (erro) return <p className="text-sm text-text-2">{erro}</p>;
  if (!painel) {
    return (
      <div className="flex items-center gap-2 text-sm text-text-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando integrações…
      </div>
    );
  }

  const conexaoDe = (id: string): ConexaoResumo | undefined =>
    painel.conexoes.find((c) => c.provedor === id && c.status !== "revogada");
  const categoriaAtiva = (modulo: Modulo): boolean =>
    painel.conexoes.some(
      (c) =>
        c.status === "ativa" &&
        CATALOGO.find((p) => p.id === c.provedor)?.categoria === modulo,
    );

  return (
    <div className="space-y-6">
      {confirmNode}

      {!painel.ambiente.chave && (
        <p className="rounded-md border border-border bg-surface-2 p-3 text-sm text-text-2">
          A chave de criptografia das integrações ainda não foi definida neste
          ambiente. Enquanto isso, conectar fica bloqueado.
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Módulos desta empresa</CardTitle>
          <CardDescription>
            Escolha, para cada área, se a empresa usa o módulo do PULSO ou se os
            dados vêm do sistema que ela já usa. Em &quot;integrado&quot;, a
            empresa não precisa preencher o módulo do PULSO.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {MODULOS.map((modulo) => {
            const modo = painel.modos[modulo];
            return (
              <div
                key={modulo}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text-1">
                    {MODULO_ROTULO[modulo]}
                  </p>
                  {modo === "integrado" && !categoriaAtiva(modulo) && (
                    <p className="text-xs text-text-2">
                      Aguardando a conexão do sistema do cliente.
                    </p>
                  )}
                </div>
                <div className="w-64 max-w-full">
                  <MenuSelect
                    aria-label={`Modo do módulo ${MODULO_ROTULO[modulo]}`}
                    value={modo}
                    disabled={
                      !painel.podeDefinirModulos || ocupado === `modo-${modulo}`
                    }
                    onChange={(valor) => void mudarModo(modulo, valor)}
                    options={MODOS.map((m) => ({
                      value: m,
                      label: MODO_ROTULO[m],
                    }))}
                  />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {painel.resumoFinanceiro && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Financeiro importado</CardTitle>
            <CardDescription>
              {painel.resumoFinanceiro.lancamentos} lançamentos vindos do
              sistema do cliente. Só valores, datas e categorias.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {(
              [
                ["A receber", painel.resumoFinanceiro.aReceber],
                ["A pagar", painel.resumoFinanceiro.aPagar],
                ["Recebido", painel.resumoFinanceiro.recebido],
                ["Pago", painel.resumoFinanceiro.pago],
              ] as const
            ).map(([rotulo, valor]) => (
              <div
                key={rotulo}
                className="rounded-md border border-border px-3 py-2"
              >
                <p className="text-xs text-text-2">{rotulo}</p>
                <p className="text-base font-semibold text-text-1">
                  {formatCurrency(valor)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Sistemas do cliente</CardTitle>
          <CardDescription>
            O PULSO só lê. Credenciais ficam criptografadas no servidor e nunca
            chegam ao navegador.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {CATALOGO.map((provedor) => {
            const conexao = conexaoDe(provedor.id);
            const ocupadoAqui = conexao ? ocupado === conexao.id : false;
            return (
              <div
                key={provedor.id}
                className="flex flex-col gap-2 rounded-md border border-border p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-text-1">
                    {provedor.nome}
                  </p>
                  {conexao ? (
                    <Badge variant="outline">
                      {STATUS_ROTULO[conexao.status]}
                    </Badge>
                  ) : !provedor.disponivel ? (
                    <Badge variant="outline" className="text-text-2">
                      Em breve
                    </Badge>
                  ) : null}
                </div>
                <p className="text-xs text-text-2">{provedor.leitura}</p>
                {conexao && (
                  <p className="text-xs text-text-2">
                    Última leitura: {quando(conexao.ultimoSyncEm)}
                  </p>
                )}
                {conexao?.ultimoErro && (
                  <p className="text-xs text-destructive">
                    {conexao.ultimoErro}
                  </p>
                )}
                {provedor.disponivel && painel.podeGerenciar && (
                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    {conexao ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={ocupadoAqui}
                          onClick={() => void sincronizar(conexao)}
                        >
                          {ocupadoAqui ? (
                            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="mr-1 h-3.5 w-3.5" />
                          )}
                          Sincronizar agora
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={ocupadoAqui}
                          onClick={() => void desconectar(conexao)}
                        >
                          <Unplug className="mr-1 h-3.5 w-3.5" /> Desconectar
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        disabled={
                          !painel.ambiente.chave || !painel.ambiente.contaAzul
                        }
                        onClick={() => void conectar(provedor)}
                      >
                        <Plug className="mr-1 h-3.5 w-3.5" /> Conectar
                      </Button>
                    )}
                  </div>
                )}
                {provedor.disponivel &&
                  !conexao &&
                  !painel.ambiente.contaAzul && (
                    <p className="text-xs text-text-2">
                      Falta cadastrar o app do {provedor.nome} neste ambiente.
                    </p>
                  )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
