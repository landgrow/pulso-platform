"use client";

import { ListChecks, Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { salvarChecklists } from "@/app/actions/boards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  adicionarItem,
  alternarItem,
  criarChecklist,
  progressoChecklist,
  removerChecklist,
  removerItem,
  renomearChecklist,
  type Checklist,
} from "@/lib/boards/checklists";
import { cn } from "@/lib/utils";

/**
 * Checklists nomeados da atividade. Cada alteração grava a lista inteira.
 * Diferente da subtarefa, o item de checklist é só um passo: não abre cartão.
 */
export function CardChecklists({
  cardId,
  checklists,
  onChanged,
}: {
  cardId: string;
  checklists: Checklist[];
  onChanged: () => void;
}): JSX.Element {
  const [listas, setListas] = useState<Checklist[]>(checklists);
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});
  const [novoNome, setNovoNome] = useState("");
  const [criando, setCriando] = useState(false);

  async function gravar(proximas: Checklist[]): Promise<void> {
    const anteriores = listas;
    setListas(proximas);
    const resultado = await salvarChecklists({ cardId, checklists: proximas });
    if (!resultado.success) {
      setListas(anteriores);
      toast.error(resultado.error);
      return;
    }
    onChanged();
  }

  return (
    <div className="space-y-3">
      {listas.map((lista) => {
        const { feitos, total } = progressoChecklist(lista);
        return (
          <div
            key={lista.id}
            className="space-y-1.5 rounded-lg border border-border bg-surface-1 p-3"
          >
            <div className="flex items-center gap-2">
              <ListChecks
                className="h-4 w-4 shrink-0 text-text-2"
                aria-hidden
              />
              <input
                defaultValue={lista.titulo}
                aria-label="Nome do checklist"
                onBlur={(event) => {
                  const nome = event.target.value.trim();
                  if (nome && nome !== lista.titulo) {
                    void gravar(renomearChecklist(listas, lista.id, nome));
                  } else {
                    event.target.value = lista.titulo;
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-sm font-medium focus:outline-none focus:ring-1 focus:ring-border"
              />
              <span className="shrink-0 text-xs text-text-2">
                {feitos}/{total}
              </span>
              <button
                type="button"
                aria-label={`Remover checklist ${lista.titulo}`}
                onClick={() => void gravar(removerChecklist(listas, lista.id))}
              >
                <X className="h-3.5 w-3.5 text-text-2 hover:text-error" />
              </button>
            </div>

            {lista.itens.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2 pl-6 text-sm"
              >
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() =>
                    void gravar(alternarItem(listas, lista.id, item.id))
                  }
                  className="h-4 w-4 shrink-0"
                />
                <span
                  className={cn(
                    "min-w-0 flex-1",
                    item.done ? "text-text-2 line-through" : "text-text-1",
                  )}
                >
                  {item.texto}
                </span>
                <button
                  type="button"
                  aria-label={`Remover ${item.texto}`}
                  onClick={() =>
                    void gravar(removerItem(listas, lista.id, item.id))
                  }
                >
                  <X className="h-3 w-3 text-text-2 hover:text-error" />
                </button>
              </div>
            ))}

            <Input
              placeholder="Adicionar item"
              className="ml-6 h-8 w-[calc(100%-1.5rem)] border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-1"
              value={rascunhos[lista.id] ?? ""}
              onChange={(event) =>
                setRascunhos((atual) => ({
                  ...atual,
                  [lista.id]: event.target.value,
                }))
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                const texto = rascunhos[lista.id] ?? "";
                if (!texto.trim()) return;
                setRascunhos((atual) => ({ ...atual, [lista.id]: "" }));
                void gravar(adicionarItem(listas, lista.id, texto));
              }}
            />
          </div>
        );
      })}

      {criando ? (
        <div className="flex items-center gap-2">
          <Input
            autoFocus
            value={novoNome}
            placeholder="Nome do checklist"
            className="h-8 text-sm"
            onChange={(event) => setNovoNome(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setCriando(false);
              if (event.key === "Enter") {
                void gravar(criarChecklist(listas, novoNome));
                setNovoNome("");
                setCriando(false);
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            onClick={() => {
              void gravar(criarChecklist(listas, novoNome));
              setNovoNome("");
              setCriando(false);
            }}
          >
            Criar
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setCriando(false)}
          >
            Cancelar
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setCriando(true)}
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Criar checklist
        </Button>
      )}
    </div>
  );
}
