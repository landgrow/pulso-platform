"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface FatorExistente {
  id: string;
  status: string;
}

interface Fator {
  id: string;
  /** Só no primeiro cadastro. */
  qr?: string;
  segredo?: string;
}

/** Cadastra o aplicativo autenticador na primeira vez; depois só pede o código. */
export function VerificacaoEmDuasEtapas(): JSX.Element {
  const router = useRouter();
  const iniciou = useRef(false);
  const [fator, setFator] = useState<Fator | null>(null);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    // O modo estrito roda o efeito duas vezes: cadastrar uma só.
    if (iniciou.current) return;
    iniciou.current = true;
    void (async () => {
      const { mfa } = createClient().auth;
      const lista = await mfa.listFactors();
      if (lista.error) return setErro("Não consegui iniciar a verificação.");
      const pronto = lista.data.totp.find(
        (f: FatorExistente) => f.status === "verified",
      );
      if (pronto) return setFator({ id: pronto.id });
      // Cadastro abandonado antes impede um novo com o mesmo nome.
      for (const f of lista.data.all as FatorExistente[]) {
        if (f.status !== "verified") await mfa.unenroll({ factorId: f.id });
      }
      const novo = await mfa.enroll({ factorType: "totp" });
      if (novo.error) return setErro("Não consegui iniciar a verificação.");
      setFator({
        id: novo.data.id,
        qr: novo.data.totp.qr_code,
        segredo: novo.data.totp.secret,
      });
    })().catch(() => setErro("Não consegui iniciar a verificação."));
  }, []);

  async function confirmar(): Promise<void> {
    if (!fator) return;
    setOcupado(true);
    setErro("");
    try {
      const { error } = await createClient().auth.mfa.challengeAndVerify({
        factorId: fator.id,
        code: codigo,
      });
      if (error) setErro("Código não confere. Tente o próximo.");
      else router.refresh();
    } catch {
      setErro("Não consegui verificar. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form
      className="mx-auto max-w-md space-y-4 rounded-lg border border-border bg-surface-1 p-6 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void confirmar();
      }}
    >
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-primary" />
        <h2 className="text-base font-semibold text-text-1">
          Verificação em duas etapas
        </h2>
      </div>
      {fator?.qr ? (
        <>
          <p className="text-text-2">
            Para abrir o financeiro, cadastre um aplicativo autenticador (Google
            Authenticator, Microsoft Authenticator ou similar). Leia o código
            abaixo com ele.
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL gerado na hora */}
          <img
            src={fator.qr}
            alt="Código QR para o aplicativo autenticador"
            className="mx-auto h-44 w-44 rounded-md bg-white p-2"
          />
          <p className="break-all text-xs text-text-3">
            Sem câmera? Digite no aplicativo: {fator.segredo}
          </p>
        </>
      ) : (
        <p className="text-text-2">
          Digite o código de 6 números do seu aplicativo autenticador.
        </p>
      )}
      <label className="block space-y-1">
        <span>Código</span>
        <Input
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
        />
      </label>
      {erro ? (
        <p role="alert" className="text-error">
          {erro}
        </p>
      ) : null}
      <Button
        type="submit"
        size="sm"
        disabled={!fator || ocupado || codigo.length !== 6}
      >
        {ocupado || (!fator && !erro) ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : null}
        Abrir financeiro
      </Button>
    </form>
  );
}
