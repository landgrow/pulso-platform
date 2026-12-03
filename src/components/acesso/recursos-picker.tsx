"use client";

import {
  RECURSOS,
  RECURSOS_PADRAO_EQUIPE,
  RECURSOS_SEM_TELA,
  RECURSO_IDS,
  type RecursoId,
} from "@/lib/acesso/recursos";

const GRUPOS = [...new Set(RECURSOS.map((r) => r.grupo))];

/** Marcar o que uma pessoa da equipe do cliente pode abrir no portal. */
export function RecursosPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: string[];
  onChange: (valor: RecursoId[]) => void;
  disabled?: boolean;
}): JSX.Element {
  const marcados = new Set(value);
  const alternar = (id: RecursoId, ligado: boolean): void => {
    const proximo = new Set(marcados);
    if (ligado) proximo.add(id);
    else proximo.delete(id);
    onChange(RECURSO_IDS.filter((r) => proximo.has(r)));
  };

  return (
    <div className="space-y-2 rounded-md border border-border bg-surface-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-text-1">
          O que esta pessoa pode ver
        </p>
        <div className="flex gap-3 text-xs">
          <button
            type="button"
            className="text-primary hover:underline disabled:opacity-50"
            onClick={() => onChange([...RECURSO_IDS])}
            disabled={disabled}
          >
            Tudo
          </button>
          <button
            type="button"
            className="text-primary hover:underline disabled:opacity-50"
            onClick={() => onChange([...RECURSOS_PADRAO_EQUIPE])}
            disabled={disabled}
          >
            Sem dados sensíveis
          </button>
          <button
            type="button"
            className="text-primary hover:underline disabled:opacity-50"
            onClick={() => onChange([])}
            disabled={disabled}
          >
            Nada
          </button>
        </div>
      </div>
      {GRUPOS.map((grupo) => (
        <div key={grupo} className="space-y-1">
          <p className="text-[11px] uppercase tracking-wide text-text-2">
            {grupo}
          </p>
          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {RECURSOS.filter((r) => r.grupo === grupo).map((recurso) => (
              <label
                key={recurso.id}
                className="flex items-center gap-2 text-sm text-text-1"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--primary,#6366f1)]"
                  checked={marcados.has(recurso.id)}
                  disabled={disabled}
                  onChange={(e) => alternar(recurso.id, e.target.checked)}
                />
                <span>{recurso.label}</span>
                {RECURSOS_SEM_TELA.includes(recurso.id) ? (
                  <span className="text-[11px] text-text-2">
                    (tela em breve)
                  </span>
                ) : null}
              </label>
            ))}
          </div>
        </div>
      ))}
      <p className="text-xs text-text-2">
        Painel e Ajustes ficam sempre abertos. O proprietário vê tudo.
      </p>
    </div>
  );
}
