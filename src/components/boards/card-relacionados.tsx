"use client";

import { Link2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  listarVinculos,
  removerVinculo,
  vincularCards,
} from "@/app/actions/boards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  VinculoDoCard,
  VinculoPedido,
  VinculosResposta,
} from "@/lib/boards/vinculos";
import { dataCurta } from "@/lib/boards/subtarefas";
import { PRIORIDADE_LABELS, type Prioridade } from "@/types/boards";
import { cn } from "@/lib/utils";

const PEDIDOS: { value: VinculoPedido; label: string }[] = [
  { value: "bloqueada_por", label: "Esta depende de…" },
  { value: "bloqueia", label: "Esta bloqueia…" },
  { value: "relacionada", label: "Relacionada com…" },
];

function Grupo({
  titulo,
  itens,
  onRemover,
}: {
  titulo: string;
  itens: VinculoDoCard[];
  onRemover: (linkId: string) => void;
}): JSX.Element | null {
  if (itens.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-text-2">
        {titulo} <span className="font-normal">{itens.length}</span>
      </p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[26rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-text-2">
              <th className="px-2.5 py-1.5 text-left font-normal">Nome</th>
              <th className="px-2 py-1.5 text-left font-normal">Status</th>
              <th className="whitespace-nowrap px-2 py-1.5 text-left font-normal">
                Data de vencimento
              </th>
              <th className="px-2 py-1.5 text-left font-normal">Prioridade</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {itens.map((item) => (
              <tr
                key={item.linkId}
                className="border-b border-border last:border-b-0 hover:bg-surface-1"
              >
                <td
                  className={cn(
                    "max-w-[14rem] truncate px-2.5 py-1.5",
                    item.concluido && "text-text-2 line-through",
                  )}
                >
                  {item.titulo}
                </td>
                <td className="whitespace-nowrap px-2 py-1.5 text-text-2">
                  {item.colunaLabel || "—"}
                </td>
                <td className="whitespace-nowrap px-2 py-1.5 text-text-2">
                  {dataCurta(item.prazo) || "—"}
                </td>
                <td className="px-2 py-1.5 text-text-2">
                  {item.prioridade
                    ? (PRIORIDADE_LABELS[item.prioridade as Prioridade] ??
                      item.prioridade)
                    : "—"}
                </td>
                <td className="px-1 py-1.5 text-right">
                  <button
                    type="button"
                    onClick={() => onRemover(item.linkId)}
                    aria-label={`Remover vínculo com ${item.titulo}`}
                  >
                    <X className="h-3.5 w-3.5 text-text-2 hover:text-error" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Dependências e itens relacionados da atividade. Uma atividade bloqueada não
 * é concluída enquanto o que a bloqueia estiver aberto.
 */
export function CardRelacionados({
  cardId,
  candidatos,
  onChanged,
}: {
  cardId: string;
  candidatos: { id: string; titulo: string }[];
  onChanged: () => void;
}): JSX.Element | null {
  const [dados, setDados] = useState<VinculosResposta | null>(null);
  const [indisponivel, setIndisponivel] = useState<string | null>(null);
  const [vinculando, setVinculando] = useState(false);
  const [pedido, setPedido] = useState<VinculoPedido>("bloqueada_por");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const resultado = await listarVinculos(cardId);
    if (!resultado.success) {
      setIndisponivel(resultado.error);
      return;
    }
    setIndisponivel(null);
    setDados(resultado.data);
  }, [cardId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  if (indisponivel) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-text-1">
          Dependências e itens relacionados
        </p>
        <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-xs text-text-2">
          Ainda não disponível neste banco: falta aplicar a migration 0057
          (card_links). Detalhe: {indisponivel}
        </p>
      </div>
    );
  }

  const jaLigados = new Set<string>(
    dados
      ? [...dados.bloqueadoPor, ...dados.bloqueia, ...dados.relacionados].map(
          (item) => item.cardId,
        )
      : [],
  );
  const termo = busca.trim().toLowerCase();
  const resultados = candidatos
    .filter((c) => c.id !== cardId && !jaLigados.has(c.id))
    .filter((c) => (termo ? c.titulo.toLowerCase().includes(termo) : true))
    .slice(0, 6);

  async function ligar(outroCardId: string): Promise<void> {
    setOcupado(true);
    const resultado = await vincularCards({ cardId, outroCardId, pedido });
    setOcupado(false);
    if (!resultado.success) {
      toast.error(resultado.error);
      return;
    }
    setBusca("");
    setVinculando(false);
    await carregar();
    onChanged();
  }

  async function remover(linkId: string): Promise<void> {
    const resultado = await removerVinculo(linkId);
    if (!resultado.success) {
      toast.error(resultado.error);
      return;
    }
    await carregar();
    onChanged();
  }

  const vazio =
    !dados ||
    dados.bloqueadoPor.length +
      dados.bloqueia.length +
      dados.relacionados.length ===
      0;

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-text-1">
        Dependências e itens relacionados
      </p>

      {dados && dados.bloqueadoresAbertos > 0 ? (
        <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-sm">
          Esta atividade espera {dados.bloqueadoresAbertos}{" "}
          {dados.bloqueadoresAbertos === 1 ? "atividade" : "atividades"} antes
          de poder ser concluída.
        </p>
      ) : null}

      {dados ? (
        <>
          <Grupo
            titulo="Esta atividade depende de"
            itens={dados.bloqueadoPor}
            onRemover={(id) => void remover(id)}
          />
          <Grupo
            titulo="Esta atividade bloqueia"
            itens={dados.bloqueia}
            onRemover={(id) => void remover(id)}
          />
          <Grupo
            titulo="Relacionadas"
            itens={dados.relacionados}
            onRemover={(id) => void remover(id)}
          />
        </>
      ) : null}

      {vazio && !vinculando ? (
        <p className="text-xs text-text-2">
          Nenhuma atividade ligada. Vincule o que vem antes, o que depende desta
          ou o que tem relação.
        </p>
      ) : null}

      {vinculando ? (
        <div className="space-y-2 rounded-lg border border-border bg-surface-1 p-3">
          <select
            value={pedido}
            onChange={(event) => setPedido(event.target.value as VinculoPedido)}
            aria-label="Tipo de vínculo"
            className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          >
            {PEDIDOS.map((opcao) => (
              <option key={opcao.value} value={opcao.value}>
                {opcao.label}
              </option>
            ))}
          </select>
          <Input
            autoFocus
            placeholder="Pesquisar atividade…"
            className="h-8 text-sm"
            value={busca}
            onChange={(event) => setBusca(event.target.value)}
          />
          {resultados.length === 0 ? (
            <p className="text-xs text-text-2">Nenhuma atividade encontrada.</p>
          ) : (
            <ul className="space-y-1">
              {resultados.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => void ligar(c.id)}
                    className="w-full truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2 disabled:opacity-60"
                  >
                    {c.titulo}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setVinculando(false);
              setBusca("");
            }}
          >
            Cancelar
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setVinculando(true)}
        >
          <Link2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Vincular uma atividade
        </Button>
      )}
    </div>
  );
}
