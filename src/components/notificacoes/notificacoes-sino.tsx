"use client";

import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  listarNotificacoes,
  marcarNotificacaoLida,
  marcarTodasNotificacoesLidas,
  type NotificacaoItem,
} from "@/app/actions/notificacoes";
import { rotuloDoContador } from "@/lib/notify/inbox-core";
import { cn, formatDate } from "@/lib/utils";

const INTERVALO_MS = 45_000;

/**
 * Sino de notificações. Mostra quantas estão sem ler e abre a lista. Quem é
 * marcado numa atividade ou na Sala, ou recebe uma atividade, vê aqui.
 */
export function NotificacoesSino({
  compact = false,
}: {
  compact?: boolean;
}): JSX.Element {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<NotificacaoItem[]>([]);
  const [naoLidas, setNaoLidas] = useState(0);
  const anterior = useRef<number | null>(null);
  const raiz = useRef<HTMLDivElement>(null);

  const atualizar = useCallback(async (anunciar: boolean) => {
    const resultado = await listarNotificacoes();
    if (!resultado.success) return;
    const { itens: lista, naoLidas: total } = resultado.data;
    setItens(lista);
    setNaoLidas(total);
    if (anunciar && anterior.current !== null && total > anterior.current) {
      const nova = lista.find((item) => !item.lida);
      toast(nova?.titulo ?? "Você tem uma notificação nova", {
        ...(nova?.corpo ? { description: nova.corpo } : {}),
      });
    }
    anterior.current = total;
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void atualizar(false);
    const timer = window.setInterval(() => void atualizar(true), INTERVALO_MS);
    const aoVoltar = (): void => {
      if (document.visibilityState === "visible") void atualizar(true);
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [atualizar]);

  useEffect(() => {
    if (!aberto) return;
    function fora(event: MouseEvent): void {
      if (!raiz.current?.contains(event.target as Node)) setAberto(false);
    }
    function esc(event: KeyboardEvent): void {
      if (event.key === "Escape") setAberto(false);
    }
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  async function abrir(item: NotificacaoItem): Promise<void> {
    setAberto(false);
    if (!item.lida) {
      setItens((atual) =>
        atual.map((row) => (row.id === item.id ? { ...row, lida: true } : row)),
      );
      setNaoLidas((total) => Math.max(0, total - 1));
      anterior.current = Math.max(0, (anterior.current ?? 1) - 1);
      void marcarNotificacaoLida(item.id);
    }
    if (item.href) router.push(item.href);
  }

  async function lerTodas(): Promise<void> {
    setItens((atual) => atual.map((row) => ({ ...row, lida: true })));
    setNaoLidas(0);
    anterior.current = 0;
    await marcarTodasNotificacoesLidas();
  }

  const rotulo = rotuloDoContador(naoLidas);

  return (
    <div ref={raiz} className="relative">
      <button
        type="button"
        onClick={() => setAberto((valor) => !valor)}
        aria-label={
          naoLidas > 0 ? `Notificações, ${naoLidas} sem ler` : "Notificações"
        }
        aria-expanded={aberto}
        className={cn(
          "relative inline-flex items-center justify-center rounded-md text-text-2 transition-colors hover:bg-surface-2 hover:text-foreground",
          compact ? "h-9 w-9" : "h-8 w-8",
        )}
      >
        <Bell className="h-4 w-4" aria-hidden />
        {rotulo ? (
          <span className="absolute -right-0.5 -top-0.5 min-w-[16px] rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 text-primary-foreground">
            {rotulo}
          </span>
        ) : null}
      </button>

      {aberto ? (
        <div
          role="dialog"
          aria-label="Notificações"
          className="absolute left-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-surface-1 shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <p className="text-sm font-semibold">Notificações</p>
            {naoLidas > 0 ? (
              <button
                type="button"
                onClick={() => void lerTodas()}
                className="text-xs text-text-2 hover:text-foreground"
              >
                Marcar todas como lidas
              </button>
            ) : null}
          </div>
          {itens.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-text-2">
              Nada por aqui. Quando alguém marcar você, aparece neste sino.
            </p>
          ) : (
            <ul className="max-h-96 divide-y divide-border overflow-y-auto">
              {itens.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void abrir(item)}
                    className={cn(
                      "flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-2",
                      !item.lida && "bg-surface-2/60",
                    )}
                  >
                    <span className="flex items-start gap-2">
                      {!item.lida ? (
                        <span
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                          aria-label="Sem ler"
                        />
                      ) : null}
                      <span className="text-sm font-medium">{item.titulo}</span>
                    </span>
                    {item.corpo ? (
                      <span className="line-clamp-2 text-xs text-text-2">
                        {item.corpo}
                      </span>
                    ) : null}
                    <span className="text-[11px] text-text-3">
                      {formatDate(item.createdAt, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
