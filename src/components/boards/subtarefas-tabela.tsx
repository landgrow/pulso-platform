"use client";

import { Check, Circle, CircleCheck, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  createCard,
  deleteCard,
  moveCard,
  updateCard,
} from "@/app/actions/boards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  alternarColuna,
  dataCurta,
  lerColunas,
  SUBTAREFA_COLUNAS,
  SUBTAREFA_COLUNAS_PADRAO,
  type SubtarefaColunaId,
} from "@/lib/boards/subtarefas";
import {
  PRIORIDADE_LABELS,
  type BoardCard,
  type BoardColumn,
  type Prioridade,
} from "@/types/boards";
import { cn } from "@/lib/utils";

const CHAVE_COLUNAS = "pulso:subtarefas:colunas";
const CAMPO =
  "h-7 w-full rounded-md border border-transparent bg-transparent px-1.5 text-sm text-text-1 hover:border-border focus:border-border focus:outline-none";
const COLUNA_CONCLUIDO = "Concluído";

type Pessoa = { userId: string; name: string };

/**
 * Subtarefas em tabela. Cada linha é um cartão de verdade: clique no nome
 * para abrir, com responsável, vencimento, prioridade, comentários e
 * dependências próprios. As colunas mostradas ficam salvas neste navegador.
 */
export function SubtarefasTabela({
  boardId,
  parent,
  subtarefas,
  columns,
  team,
  onOpen,
  onChanged,
}: {
  boardId: string;
  parent: BoardCard;
  subtarefas: BoardCard[];
  columns: BoardColumn[];
  team: Pessoa[];
  onOpen: (card: BoardCard) => void;
  onChanged: () => void;
}): JSX.Element {
  const [colunas, setColunas] = useState<SubtarefaColunaId[]>([
    ...SUBTAREFA_COLUNAS_PADRAO,
  ]);
  const [seletorAberto, setSeletorAberto] = useState(false);
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [prazo, setPrazo] = useState("");
  const [prioridade, setPrioridade] = useState<Prioridade | "">("");
  const [ocupado, setOcupado] = useState(false);
  const seletorRef = useRef<HTMLDivElement>(null);

  const colunaFeita = columns.find((c) => c.label === COLUNA_CONCLUIDO) ?? null;
  const colunaAberta =
    [...columns]
      .sort((a, b) => a.position - b.position)
      .find((c) => c.label !== COLUNA_CONCLUIDO) ?? null;
  const feita = (c: BoardCard): boolean =>
    colunaFeita !== null && c.column_id === colunaFeita.id;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setColunas(lerColunas(window.localStorage.getItem(CHAVE_COLUNAS)));
  }, []);

  useEffect(() => {
    if (!seletorAberto) return;
    function fora(event: MouseEvent): void {
      if (!seletorRef.current?.contains(event.target as Node)) {
        setSeletorAberto(false);
      }
    }
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [seletorAberto]);

  function guardarColunas(proximas: SubtarefaColunaId[]): void {
    setColunas(proximas);
    window.localStorage.setItem(CHAVE_COLUNAS, JSON.stringify(proximas));
  }

  async function aplicar(
    promessa: Promise<{ success: boolean; error?: string }>,
  ): Promise<boolean> {
    const resultado = await promessa;
    if (!resultado.success) {
      toast.error(resultado.error ?? "Não deu para salvar.");
      return false;
    }
    onChanged();
    return true;
  }

  async function alternarFeita(c: BoardCard): Promise<void> {
    const alvo = feita(c) ? colunaAberta : colunaFeita;
    if (!alvo) {
      toast.error("O quadro precisa ter uma coluna Concluído.");
      return;
    }
    await aplicar(moveCard({ cardId: c.id, columnId: alvo.id, position: 0 }));
  }

  async function criar(): Promise<void> {
    const texto = nome.trim();
    if (!texto) return;
    if (!colunaAberta) {
      toast.error("O quadro ainda não tem coluna.");
      return;
    }
    setOcupado(true);
    const ok = await aplicar(
      createCard({
        boardId,
        columnId: colunaAberta.id,
        titulo: texto,
        parentCardId: parent.id,
        ...(prazo ? { prazo } : {}),
        ...(prioridade ? { prioridade } : {}),
      }),
    );
    setOcupado(false);
    if (ok) {
      setNome("");
      setPrazo("");
      setPrioridade("");
    }
  }

  const feitas = subtarefas.filter(feita).length;
  const total = subtarefas.length;
  const percentual = total === 0 ? 0 : Math.round((feitas / total) * 100);
  const mostra = (id: SubtarefaColunaId): boolean => colunas.includes(id);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <p className="text-sm font-medium text-text-1">
          Subtarefas{" "}
          <span className="font-normal text-text-2">
            ({feitas}/{total})
          </span>
        </p>
        {total > 0 ? (
          <div
            className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-3"
            role="progressbar"
            aria-valuenow={percentual}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progresso das subtarefas"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${percentual}%` }}
            />
          </div>
        ) : null}
      </div>

      {total > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-text-2">
                <th className="w-9 px-2 py-1.5 text-left font-normal" />
                <th className="px-1.5 py-1.5 text-left font-normal">Nome</th>
                {SUBTAREFA_COLUNAS.filter((c) => mostra(c.id)).map((c) => (
                  <th
                    key={c.id}
                    className="whitespace-nowrap px-1.5 py-1.5 text-left font-normal"
                  >
                    {c.label}
                  </th>
                ))}
                <th className="relative w-10 px-1 py-1.5 text-right font-normal">
                  <div ref={seletorRef} className="inline-block">
                    <button
                      type="button"
                      onClick={() => setSeletorAberto((v) => !v)}
                      aria-label="Escolher colunas"
                      aria-expanded={seletorAberto}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border text-text-2 hover:bg-surface-2 hover:text-foreground"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                    </button>
                    {seletorAberto ? (
                      <div
                        role="dialog"
                        aria-label="Colunas da tabela"
                        className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-border bg-surface-1 p-1.5 text-left shadow-lg"
                      >
                        <div className="flex items-center justify-between px-2 py-1 text-xs text-text-2">
                          <span>Você selecionou {colunas.length}</span>
                          <button
                            type="button"
                            className="hover:text-foreground"
                            onClick={() =>
                              guardarColunas([...SUBTAREFA_COLUNAS_PADRAO])
                            }
                          >
                            Padrão
                          </button>
                        </div>
                        {SUBTAREFA_COLUNAS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              guardarColunas(alternarColuna(colunas, c.id))
                            }
                            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-sm font-normal text-text-1 hover:bg-surface-2"
                          >
                            {c.label}
                            {mostra(c.id) ? (
                              <Check className="h-3.5 w-3.5" aria-hidden />
                            ) : null}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {subtarefas.map((c) => (
                <tr
                  key={c.id}
                  className="border-b border-border last:border-b-0 hover:bg-surface-1"
                >
                  <td className="px-2 py-1">
                    <button
                      type="button"
                      onClick={() => void alternarFeita(c)}
                      aria-label={
                        feita(c) ? "Reabrir subtarefa" : "Concluir subtarefa"
                      }
                      className="text-text-2 hover:text-foreground"
                    >
                      {feita(c) ? (
                        <CircleCheck className="h-4 w-4 text-success" />
                      ) : (
                        <Circle className="h-4 w-4" />
                      )}
                    </button>
                  </td>
                  <td className="px-1.5 py-1">
                    <button
                      type="button"
                      onClick={() => onOpen(c)}
                      title="Abrir subtarefa"
                      className={cn(
                        "w-full truncate rounded-md px-1.5 py-1 text-left text-sm hover:bg-surface-2",
                        feita(c) ? "text-text-2 line-through" : "text-text-1",
                      )}
                    >
                      {c.titulo}
                    </button>
                  </td>
                  {mostra("responsavel") ? (
                    <td className="px-1.5 py-1">
                      <select
                        value={c.responsavel_id ?? ""}
                        aria-label={`Responsável por ${c.titulo}`}
                        onChange={(event) =>
                          void aplicar(
                            updateCard({
                              cardId: c.id,
                              responsavelId: event.target.value || null,
                            }),
                          )
                        }
                        className={CAMPO}
                      >
                        <option value="">Sem responsável</option>
                        {team.map((p) => (
                          <option key={p.userId} value={p.userId}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  ) : null}
                  {mostra("vencimento") ? (
                    <td className="px-1.5 py-1">
                      <input
                        type="date"
                        value={c.prazo ?? ""}
                        aria-label={`Vencimento de ${c.titulo}`}
                        onChange={(event) =>
                          void aplicar(
                            updateCard({
                              cardId: c.id,
                              prazo: event.target.value || null,
                            }),
                          )
                        }
                        className={CAMPO}
                      />
                    </td>
                  ) : null}
                  {mostra("prioridade") ? (
                    <td className="px-1.5 py-1">
                      <select
                        value={c.prioridade}
                        aria-label={`Prioridade de ${c.titulo}`}
                        onChange={(event) =>
                          void aplicar(
                            updateCard({
                              cardId: c.id,
                              prioridade: event.target.value as Prioridade,
                            }),
                          )
                        }
                        className={CAMPO}
                      >
                        {(Object.keys(PRIORIDADE_LABELS) as Prioridade[]).map(
                          (p) => (
                            <option key={p} value={p}>
                              {PRIORIDADE_LABELS[p]}
                            </option>
                          ),
                        )}
                      </select>
                    </td>
                  ) : null}
                  {mostra("data_inicial") ? (
                    <td className="px-1.5 py-1">
                      <input
                        type="date"
                        value={c.data_inicial ?? ""}
                        aria-label={`Data inicial de ${c.titulo}`}
                        onChange={(event) =>
                          void aplicar(
                            updateCard({
                              cardId: c.id,
                              dataInicial: event.target.value || null,
                            }),
                          )
                        }
                        className={CAMPO}
                      />
                    </td>
                  ) : null}
                  {mostra("data_criada") ? (
                    <td className="whitespace-nowrap px-1.5 py-1 text-text-2">
                      {dataCurta(c.created_at) || "—"}
                    </td>
                  ) : null}
                  {mostra("data_concluida") ? (
                    <td className="whitespace-nowrap px-1.5 py-1 text-text-2">
                      {dataCurta(c.concluida_em) || "—"}
                    </td>
                  ) : null}
                  <td className="px-1 py-1 text-right">
                    <button
                      type="button"
                      onClick={() => void aplicar(deleteCard(c.id))}
                      aria-label={`Remover ${c.titulo}`}
                    >
                      <X className="h-3.5 w-3.5 text-text-2 hover:text-error" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {criando ? (
        <div className="space-y-2 rounded-lg border border-border bg-surface-1 p-3">
          <Input
            autoFocus
            value={nome}
            placeholder="Nome da subtarefa"
            className="h-8 text-sm"
            onChange={(event) => setNome(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void criar();
              if (event.key === "Escape") setCriando(false);
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={prazo}
              aria-label="Vencimento"
              onChange={(event) => setPrazo(event.target.value)}
              className="h-8 rounded-md border border-border bg-background px-2 text-sm"
            />
            <select
              value={prioridade}
              aria-label="Prioridade"
              onChange={(event) =>
                setPrioridade(event.target.value as Prioridade | "")
              }
              className="h-8 rounded-md border border-border bg-background px-2 text-sm"
            >
              <option value="">Prioridade padrão</option>
              {(Object.keys(PRIORIDADE_LABELS) as Prioridade[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORIDADE_LABELS[p]}
                </option>
              ))}
            </select>
            <div className="ml-auto flex gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCriando(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={ocupado || !nome.trim()}
                onClick={() => void criar()}
              >
                Salvar
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setCriando(true)}
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Adicionar subtarefa
        </Button>
      )}
    </div>
  );
}
