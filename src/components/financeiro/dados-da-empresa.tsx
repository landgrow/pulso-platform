"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, ShieldCheck, Trash2 } from "lucide-react";
import {
  apagarFinanceiro,
  exportarFinanceiro,
} from "@/app/actions/financeiro-cliente";
import type { EventoDoFinanceiro } from "@/lib/financeiro-cliente/historico";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const quando = (iso: string): string =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

/** Só para o proprietário: baixar, apagar e ver quem mexeu. */
export function DadosDaEmpresa({
  slug,
  eventos,
}: {
  slug: string;
  eventos: EventoDoFinanceiro[];
}): JSX.Element {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [confirmacao, setConfirmacao] = useState("");

  async function baixar(): Promise<void> {
    setOcupado(true);
    const r = await exportarFinanceiro(slug).catch(() => null);
    setOcupado(false);
    if (!r?.success) {
      toast.error(r?.error ?? "Não consegui gerar o arquivo.");
      return;
    }
    const url = URL.createObjectURL(
      new Blob([r.data.csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "financeiro.csv";
    link.click();
    URL.revokeObjectURL(url);
    router.refresh();
  }

  async function apagar(): Promise<void> {
    setOcupado(true);
    const r = await apagarFinanceiro(slug, confirmacao).catch(() => null);
    setOcupado(false);
    if (!r?.success) {
      toast.error(r?.error ?? "Não consegui apagar.");
      return;
    }
    setConfirmacao("");
    toast.success(`${r.data.removidos} lançamento(s) apagado(s).`);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-text-2">
        <ShieldCheck className="h-4 w-4" />
        Seus dados e segurança
      </h2>
      <div className="space-y-4 rounded-lg border border-border bg-surface-1 p-4 text-sm">
        <p className="text-text-2">
          Só pessoas da sua empresa abrem o financeiro, com código de
          verificação. CPF, CNPJ, conta, telefone e e-mail são escondidos antes
          de gravar, e as descrições ficam criptografadas.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={ocupado}
          onClick={() => void baixar()}
        >
          <Download className="h-4 w-4" />
          Baixar tudo (CSV)
        </Button>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void apagar();
          }}
        >
          <p id="aviso-apagar" className="w-full text-xs text-text-2">
            Para apagar todos os lançamentos, digite APAGAR. Não dá para
            desfazer. Com integração ligada, os dados dela voltam na próxima
            leitura.
          </p>
          <Input
            aria-label="Digite APAGAR para confirmar"
            aria-describedby="aviso-apagar"
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
            className="w-40"
          />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={ocupado || confirmacao !== "APAGAR"}
          >
            <Trash2 className="h-4 w-4" />
            Apagar tudo
          </Button>
        </form>
        <div>
          <p className="mb-1 font-medium text-text-1">Últimas ações</p>
          {eventos.length === 0 ? (
            <p className="text-text-3">Nenhuma ação registrada ainda.</p>
          ) : (
            <ul className="max-h-48 overflow-y-auto text-xs text-text-2">
              {eventos.map((e) => (
                <li key={e.id} className="border-b border-border/60 py-1.5">
                  {quando(e.quando)} · {e.quem} · {e.acao} ({e.quantidade})
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
