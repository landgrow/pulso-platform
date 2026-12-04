"use client";

import { useEffect } from "react";
import {
  COOKIE_ATIVIDADE,
  LIMITE_PARADO_SEGUNDOS,
  sessaoEncerrada,
} from "@/lib/auth/sessao";

const INTERVALO_MS = 30_000;
const EVENTOS = ["pointerdown", "pointermove", "keydown", "scroll", "wheel"];

function temCookie(nome: string): boolean {
  return document.cookie.split("; ").some((c) => c.startsWith(`${nome}=`));
}

/**
 * Renova o prazo enquanto a pessoa usa a tela e, vencido o prazo, tira os
 * dados da vista indo para o login (o proxy encerra a sessão lá).
 */
export function SessaoVigia(): null {
  useEffect(() => {
    let renovado = 0;
    let saindo = false;

    const encerrou = (): boolean => {
      if (saindo) return true;
      if (!sessaoEncerrada(temCookie)) return false;
      saindo = true;
      // Carga completa de propósito: tira os dados da memória e passa pelo proxy.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login?expired=1");
      return true;
    };

    const usar = (): void => {
      // Vencido não revive: confere antes de renovar.
      if (encerrou() || Date.now() - renovado < INTERVALO_MS) return;
      renovado = Date.now();
      const seguro = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${COOKIE_ATIVIDADE}=1; Path=/; Max-Age=${LIMITE_PARADO_SEGUNDOS}; SameSite=Lax${seguro}`;
    };

    const conferir = (): void => void encerrou();

    usar();
    const opcoes = { capture: true, passive: true };
    EVENTOS.forEach((e) => window.addEventListener(e, usar, opcoes));
    document.addEventListener("visibilitychange", conferir);
    const timer = window.setInterval(conferir, INTERVALO_MS);
    return () => {
      EVENTOS.forEach((e) => window.removeEventListener(e, usar, opcoes));
      document.removeEventListener("visibilitychange", conferir);
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
