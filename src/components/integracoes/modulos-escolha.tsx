"use client";

import {
  MODOS,
  MODO_ROTULO,
  MODULOS,
  MODULO_ROTULO,
  type ModoModulo,
  type Modulo,
} from "@/lib/integracoes/catalogo";

export type EscolhaDeModulos = Record<Modulo, ModoModulo>;

export const MODULOS_PADRAO: EscolhaDeModulos = {
  financeiro: "nativo",
  crm: "nativo",
  suporte: "nativo",
  tarefas: "nativo",
};

/** Por módulo: usa o do PULSO, integra com o sistema do cliente ou fica desligado. */
export function ModulosEscolha({
  value,
  onChange,
  disabled = false,
}: {
  value: EscolhaDeModulos;
  onChange: (valor: EscolhaDeModulos) => void;
  disabled?: boolean;
}): JSX.Element {
  return (
    <div className="space-y-2">
      {MODULOS.map((modulo) => (
        <div
          key={modulo}
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
        >
          <span className="text-sm text-text-1">{MODULO_ROTULO[modulo]}</span>
          <select
            aria-label={`${MODULO_ROTULO[modulo]}: usar o do PULSO ou integrar`}
            className="flex h-9 rounded-md border border-border bg-surface-1 px-2 text-sm"
            value={value[modulo]}
            disabled={disabled}
            onChange={(e) =>
              onChange({ ...value, [modulo]: e.target.value as ModoModulo })
            }
          >
            {MODOS.map((modo) => (
              <option key={modo} value={modo}>
                {MODO_ROTULO[modo]}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}
