"use client";

import { ArrowRight, Plus, Trash2, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  alternarRegra,
  criarRegra,
  excluirRegra,
  listarRegras,
} from "@/app/actions/boards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ACOES,
  descreverRegra,
  GATILHOS,
  type Acao,
  type Gatilho,
  type Prioridade,
  type Regra,
} from "@/lib/boards/regras";
import { PRIORIDADE_LABELS, type BoardColumn } from "@/types/boards";

type Pessoa = { userId: string; fullName: string | null; email: string };

const CAMPO =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm";

function rascunhoDaAcao(tipo: Acao["tipo"], primeiraColuna: string): Acao {
  switch (tipo) {
    case "priorizar_com_ia":
      return { tipo };
    case "definir_prioridade":
      return { tipo, prioridade: "alta" };
    case "definir_responsavel":
      return { tipo, userId: "" };
    case "notificar":
      return { tipo, userId: "" };
    case "mover_para_coluna":
      return { tipo, colunaId: primeiraColuna };
    case "comentar":
      return { tipo, texto: "" };
    case "criar_tarefas":
      return { tipo, texto: "", comoSubtarefas: false };
  }
}

/**
 * Construtor de automações: "Acionar" (quando acontece) → "Ação" (o que faz),
 * como no ClickUp. As regras valem para o quadro inteiro.
 */
export function RegrasAutomacao({
  boardId,
  columns,
  team,
}: {
  boardId: string;
  columns: BoardColumn[];
  team: Pessoa[];
}): JSX.Element {
  const primeiraColuna = columns[0]?.id ?? "";
  const [regras, setRegras] = useState<Regra[]>([]);
  const [indisponivel, setIndisponivel] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [gatilho, setGatilho] = useState<Gatilho>({ tipo: "card_criado" });
  const [acoes, setAcoes] = useState<Acao[]>([{ tipo: "priorizar_com_ia" }]);

  const carregar = useCallback(async () => {
    if (!boardId) return;
    const resultado = await listarRegras(boardId);
    if (!resultado.success) {
      setIndisponivel(resultado.error);
      return;
    }
    setIndisponivel(null);
    setRegras(resultado.data);
  }, [boardId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  const rotuloColuna = (id: string): string =>
    columns.find((c) => c.id === id)?.label ?? "uma coluna";
  const rotuloPessoa = (id: string): string => {
    const p = team.find((t) => t.userId === id);
    return p?.fullName ?? p?.email ?? "alguém";
  };

  function trocarGatilho(tipo: Gatilho["tipo"]): void {
    if (tipo === "card_movido") {
      setGatilho({ tipo, colunaId: primeiraColuna });
    } else if (tipo === "prioridade_alterada") {
      setGatilho({ tipo });
    } else {
      setGatilho({ tipo } as Gatilho);
    }
  }

  async function salvar(): Promise<void> {
    const resultado = await criarRegra({
      boardId,
      nome: nome.trim() || "Automação",
      gatilho,
      acoes,
    });
    if (!resultado.success) {
      toast.error(resultado.error);
      return;
    }
    setCriando(false);
    setNome("");
    setGatilho({ tipo: "card_criado" });
    setAcoes([{ tipo: "priorizar_com_ia" }]);
    await carregar();
  }

  if (indisponivel) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium">Automações por gatilho e ação</p>
        <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-xs text-text-2">
          Ainda não disponível neste banco: falta aplicar a migration 0058
          (board_regras). Detalhe: {indisponivel}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Zap className="h-4 w-4 text-text-2" aria-hidden />
        <p className="text-sm font-medium">Automações por gatilho e ação</p>
      </div>

      {regras.length === 0 && !criando ? (
        <p className="text-xs text-text-2">
          Nenhuma automação ainda. Crie uma regra como &quot;quando uma tarefa
          for criada, priorizar com IA&quot;.
        </p>
      ) : null}

      <ul className="space-y-1.5">
        {regras.map((regra) => (
          <li
            key={regra.id}
            className="flex items-center gap-3 rounded-lg border border-border bg-surface-1 px-3 py-2 text-sm"
          >
            <input
              type="checkbox"
              checked={regra.ativo}
              aria-label={`Ativar ${regra.nome}`}
              onChange={() =>
                void alternarRegra(regra.id, !regra.ativo).then((r) => {
                  if (!r.success) toast.error(r.error);
                  else void carregar();
                })
              }
              className="h-4 w-4 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{regra.nome}</p>
              <p className="truncate text-xs text-text-2">
                {descreverRegra(regra, rotuloColuna, rotuloPessoa)}
              </p>
            </div>
            <button
              type="button"
              aria-label={`Excluir ${regra.nome}`}
              onClick={() =>
                void excluirRegra(regra.id).then((r) => {
                  if (!r.success) toast.error(r.error);
                  else void carregar();
                })
              }
            >
              <Trash2 className="h-4 w-4 text-text-2 hover:text-error" />
            </button>
          </li>
        ))}
      </ul>

      {criando ? (
        <div className="space-y-3 rounded-lg border border-border bg-surface-1 p-3">
          <Input
            value={nome}
            placeholder="Nome da automação"
            className="h-9 text-sm"
            onChange={(event) => setNome(event.target.value)}
          />
          <div className="grid items-start gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-xs font-medium text-text-2">Acionar</p>
              <select
                className={CAMPO}
                value={gatilho.tipo}
                aria-label="Gatilho"
                onChange={(event) =>
                  trocarGatilho(event.target.value as Gatilho["tipo"])
                }
              >
                {GATILHOS.map((g) => (
                  <option key={g.tipo} value={g.tipo}>
                    {g.label}
                  </option>
                ))}
              </select>
              {gatilho.tipo === "card_movido" ? (
                <select
                  className={CAMPO}
                  value={gatilho.colunaId}
                  aria-label="Coluna"
                  onChange={(event) =>
                    setGatilho({
                      tipo: "card_movido",
                      colunaId: event.target.value,
                    })
                  }
                >
                  {columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              ) : null}
              {gatilho.tipo === "prioridade_alterada" ? (
                <select
                  className={CAMPO}
                  value={gatilho.para ?? ""}
                  aria-label="Prioridade nova"
                  onChange={(event) =>
                    setGatilho(
                      event.target.value
                        ? {
                            tipo: "prioridade_alterada",
                            para: event.target.value as Prioridade,
                          }
                        : { tipo: "prioridade_alterada" },
                    )
                  }
                >
                  <option value="">Qualquer prioridade</option>
                  {(Object.keys(PRIORIDADE_LABELS) as Prioridade[]).map((p) => (
                    <option key={p} value={p}>
                      {PRIORIDADE_LABELS[p]}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            <ArrowRight
              className="mx-auto mt-8 hidden h-5 w-5 text-text-2 sm:block"
              aria-hidden
            />

            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-xs font-medium text-text-2">Ação</p>
              {acoes.map((acao, indice) => (
                <div key={indice} className="space-y-1.5">
                  <div className="flex gap-1.5">
                    <select
                      className={CAMPO}
                      value={acao.tipo}
                      aria-label="Ação"
                      onChange={(event) =>
                        setAcoes((atual) =>
                          atual.map((a, i) =>
                            i === indice
                              ? rascunhoDaAcao(
                                  event.target.value as Acao["tipo"],
                                  primeiraColuna,
                                )
                              : a,
                          ),
                        )
                      }
                    >
                      {ACOES.map((a) => (
                        <option key={a.tipo} value={a.tipo}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                    {acoes.length > 1 ? (
                      <button
                        type="button"
                        aria-label="Remover ação"
                        onClick={() =>
                          setAcoes((atual) =>
                            atual.filter((_, i) => i !== indice),
                          )
                        }
                      >
                        <Trash2 className="h-4 w-4 text-text-2 hover:text-error" />
                      </button>
                    ) : null}
                  </div>
                  {acao.tipo === "priorizar_com_ia" ? (
                    <p className="text-xs text-text-2">
                      A IA lê o título e o detalhe da tarefa e define a
                      prioridade. Sem chave de modelo, nada muda.
                    </p>
                  ) : null}
                  {acao.tipo === "definir_prioridade" ? (
                    <select
                      className={CAMPO}
                      value={acao.prioridade}
                      aria-label="Prioridade"
                      onChange={(event) =>
                        setAcoes((atual) =>
                          atual.map((a, i) =>
                            i === indice
                              ? {
                                  tipo: "definir_prioridade",
                                  prioridade: event.target.value as Prioridade,
                                }
                              : a,
                          ),
                        )
                      }
                    >
                      {(Object.keys(PRIORIDADE_LABELS) as Prioridade[]).map(
                        (p) => (
                          <option key={p} value={p}>
                            {PRIORIDADE_LABELS[p]}
                          </option>
                        ),
                      )}
                    </select>
                  ) : null}
                  {acao.tipo === "definir_responsavel" ||
                  acao.tipo === "notificar" ? (
                    <select
                      className={CAMPO}
                      value={acao.userId}
                      aria-label="Pessoa"
                      onChange={(event) =>
                        setAcoes((atual) =>
                          atual.map((a, i) =>
                            i === indice
                              ? { tipo: acao.tipo, userId: event.target.value }
                              : a,
                          ),
                        )
                      }
                    >
                      <option value="">Escolha uma pessoa</option>
                      {team.map((t) => (
                        <option key={t.userId} value={t.userId}>
                          {t.fullName ?? t.email}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {acao.tipo === "mover_para_coluna" ? (
                    <select
                      className={CAMPO}
                      value={acao.colunaId}
                      aria-label="Coluna de destino"
                      onChange={(event) =>
                        setAcoes((atual) =>
                          atual.map((a, i) =>
                            i === indice
                              ? {
                                  tipo: "mover_para_coluna",
                                  colunaId: event.target.value,
                                }
                              : a,
                          ),
                        )
                      }
                    >
                      {columns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {acao.tipo === "criar_tarefas" ? (
                    <div className="space-y-1.5">
                      <textarea
                        rows={4}
                        value={acao.texto}
                        placeholder={
                          "Enviar proposta | Cândido | 10/12/2026\nMarcar reunião | Nayara"
                        }
                        aria-label="Lista de tarefas"
                        onChange={(event) =>
                          setAcoes((atual) =>
                            atual.map((a, i) =>
                              i === indice && a.tipo === "criar_tarefas"
                                ? { ...a, texto: event.target.value }
                                : a,
                            ),
                          )
                        }
                        className="w-full resize-none rounded-md border border-border bg-background px-2.5 py-2 text-sm"
                      />
                      <label className="flex items-center gap-1.5 text-xs text-text-2">
                        <input
                          type="checkbox"
                          checked={acao.comoSubtarefas}
                          onChange={(event) =>
                            setAcoes((atual) =>
                              atual.map((a, i) =>
                                i === indice && a.tipo === "criar_tarefas"
                                  ? {
                                      ...a,
                                      comoSubtarefas: event.target.checked,
                                    }
                                  : a,
                              ),
                            )
                          }
                        />
                        Criar como subtarefas da tarefa que disparou
                      </label>
                      <p className="text-xs text-text-2">
                        Uma tarefa por linha: ação | responsável | prazo.
                      </p>
                    </div>
                  ) : null}
                  {acao.tipo === "comentar" ? (
                    <Input
                      value={acao.texto}
                      placeholder="Texto do comentário"
                      className="h-9 text-sm"
                      onChange={(event) =>
                        setAcoes((atual) =>
                          atual.map((a, i) =>
                            i === indice
                              ? { tipo: "comentar", texto: event.target.value }
                              : a,
                          ),
                        )
                      }
                    />
                  ) : null}
                </div>
              ))}
              {acoes.length < 5 ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs text-text-2 hover:text-foreground"
                  onClick={() =>
                    setAcoes((atual) => [
                      ...atual,
                      { tipo: "priorizar_com_ia" },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  Adicionar ação
                </button>
              ) : null}
            </div>
          </div>
          <p className="rounded-md bg-surface-2 px-3 py-2 text-xs text-text-2">
            {descreverRegra({ gatilho, acoes }, rotuloColuna, rotuloPessoa)}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCriando(false)}
            >
              Cancelar
            </Button>
            <Button type="button" size="sm" onClick={() => void salvar()}>
              Salvar automação
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setCriando(true)}
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Nova automação
        </Button>
      )}
    </div>
  );
}
