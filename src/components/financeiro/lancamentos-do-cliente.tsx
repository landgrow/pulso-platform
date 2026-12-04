"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, FileUp, Loader2, Plus, Trash2 } from "lucide-react";
import {
  confirmarImportacao,
  criarLancamentoDoCliente,
  desfazerImportacao,
  excluirLancamentoDoCliente,
  previaImportacao,
  quitarLancamentoDoCliente,
  type Previa,
} from "@/app/actions/financeiro-cliente";
import type {
  LoteImportado,
  RegistroDoCliente,
} from "@/lib/financeiro-cliente/carregar";
import {
  lerValor,
  MAX_LINHAS,
  type Celula,
  type Tipo,
} from "@/lib/financeiro-cliente/importar";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";

const SITUACAO = {
  novo: "Novo",
  repetido: "Já existe",
  parecido: "Possível repetido",
} as const;

const CAMPO =
  "h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm";

function dataBr(iso: string): string {
  return iso.slice(0, 10).split("-").reverse().join("/");
}

/** Primeira aba do Excel ou o CSV, como linhas e colunas. */
async function lerArquivo(arquivo: File): Promise<Celula[][]> {
  const XLSX = await import("xlsx");
  const bytes = await arquivo.arrayBuffer();
  let livro;
  if (/\.(csv|txt)$/i.test(arquivo.name)) {
    let texto: string;
    try {
      texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      // CSV salvo pelo Excel em português costuma vir em Windows-1252.
      texto = new TextDecoder("windows-1252").decode(bytes);
    }
    // raw: mantém o texto, senão 05/11 vira 11 de maio.
    livro = XLSX.read(texto, { type: "string", raw: true });
  } else {
    livro = XLSX.read(bytes, { type: "array" });
  }
  const aba = livro.Sheets[livro.SheetNames[0] ?? ""];
  if (!aba) return [];
  return XLSX.utils
    .sheet_to_json<Celula[]>(aba, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
    })
    .map((linha) =>
      linha
        .slice(0, 40)
        .map((c) => (typeof c === "string" ? c.slice(0, 500) : c)),
    );
}

export function LancamentosDoCliente({
  slug,
  hoje,
  podeEditar,
  integrado = false,
  registros,
  total,
  lotes,
}: {
  slug: string;
  hoje: string;
  podeEditar: boolean;
  /** Empresa integrada: sem envio de arquivo nem lançamento manual. */
  integrado?: boolean;
  registros: RegistroDoCliente[];
  total: number;
  lotes: LoteImportado[];
}): JSX.Element {
  const router = useRouter();
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [linhas, setLinhas] = useState<Celula[][] | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [novoAberto, setNovoAberto] = useState(false);
  const [confirmNode, confirm] = useConfirm();

  async function executar(acao: () => Promise<void>): Promise<void> {
    setOcupado(true);
    try {
      await acao();
    } catch {
      toast.error("Não consegui concluir. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function conferirArquivo(
    matriz: Celula[][],
    tipoPadrao?: Tipo,
  ): Promise<void> {
    const r = await previaImportacao(slug, {
      linhas: matriz,
      tipoPadrao,
    });
    if (!r.success) {
      toast.error(r.error);
      return;
    }
    setLinhas(matriz);
    setPrevia(r.data);
    setMarcadas(
      new Set(
        r.data.itens.filter((i) => i.situacao === "novo").map((i) => i.linha),
      ),
    );
  }

  function escolherArquivo(arquivo: File | undefined): void {
    if (!arquivo) return;
    if (arquivoRef.current) arquivoRef.current.value = "";
    void executar(async () => {
      const matriz = await lerArquivo(arquivo);
      // O envio ao servidor tem teto de 1 MB.
      if (
        matriz.length > MAX_LINHAS + 20 ||
        JSON.stringify(matriz).length > 900_000
      ) {
        toast.error(`Divida o arquivo: até ${MAX_LINHAS} linhas por vez.`);
        return;
      }
      await conferirArquivo(matriz);
    });
  }

  function gravar(): void {
    if (!previa) return;
    void executar(async () => {
      const r = await confirmarImportacao(slug, {
        itens: previa.itens.map(({ situacao, ...item }) => ({
          ...item,
          visto: situacao,
          incluir: marcadas.has(item.linha),
        })),
      });
      if (!r.success) {
        toast.error(r.error);
        return;
      }
      toast.success(
        r.data.pulados > 0
          ? `${r.data.gravados} gravado(s); ${r.data.pulados} já estava(m) na plataforma.`
          : `${r.data.gravados} lançamento(s) gravado(s).`,
      );
      setPrevia(null);
      router.refresh();
    });
  }

  function salvarNovo(form: HTMLFormElement): void {
    const dados = new FormData(form);
    const valor = lerValor(String(dados.get("valor") ?? ""));
    if (valor === null || valor <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    void executar(async () => {
      const r = await criarLancamentoDoCliente(slug, {
        data: dados.get("data"),
        tipo: dados.get("tipo"),
        status: dados.get("status"),
        descricao: dados.get("descricao"),
        centro: dados.get("centro"),
        valor,
      });
      if (!r.success) {
        toast.error(r.error);
        return;
      }
      toast.success("Lançamento gravado.");
      setNovoAberto(false);
      router.refresh();
    });
  }

  function quitar(id: string): void {
    void executar(async () => {
      const r = await quitarLancamentoDoCliente(slug, id);
      if (!r.success) toast.error(r.error);
      else router.refresh();
    });
  }

  async function excluir(registro: RegistroDoCliente): Promise<void> {
    const ok = await confirm({
      title: "Excluir este lançamento?",
      description: `${registro.descricao}, ${formatCurrency(registro.valor)}. Não dá para desfazer.`,
      confirmLabel: "Excluir",
    });
    if (!ok) return;
    await executar(async () => {
      const r = await excluirLancamentoDoCliente(slug, registro.id);
      if (!r.success) toast.error(r.error);
      else router.refresh();
    });
  }

  async function desfazer(lote: LoteImportado): Promise<void> {
    const ok = await confirm({
      title: "Desfazer esta importação?",
      description: `Apaga os ${lote.quantidade} lançamentos que ela trouxe. Não dá para desfazer.`,
      confirmLabel: "Apagar lançamentos",
    });
    if (!ok) return;
    await executar(async () => {
      const r = await desfazerImportacao(slug, lote.lote);
      if (!r.success) {
        toast.error(r.error);
        return;
      }
      toast.success(`${r.data.removidos} lançamento(s) apagado(s).`);
      router.refresh();
    });
  }

  return (
    <section className="space-y-3">
      {confirmNode}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-2">
          Lançamentos
        </h2>
        {podeEditar && !integrado ? (
          <div className="flex gap-2">
            <input
              ref={arquivoRef}
              type="file"
              accept=".csv,.txt,.xlsx,.xls"
              className="hidden"
              onChange={(e) => escolherArquivo(e.target.files?.[0])}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={ocupado}
              onClick={() => arquivoRef.current?.click()}
            >
              {ocupado ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileUp className="h-4 w-4" />
              )}
              Enviar arquivo do mês
            </Button>
            <Button type="button" size="sm" onClick={() => setNovoAberto(true)}>
              <Plus className="h-4 w-4" />
              Novo lançamento
            </Button>
          </div>
        ) : null}
      </div>

      {registros.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface-1 p-4 text-sm text-text-2">
          Nenhum lançamento ainda. O arquivo precisa das colunas data, valor e
          descrição; a coluna centro de custo é opcional.
        </p>
      ) : (
        <div className="max-h-80 overflow-auto rounded-lg border border-border bg-surface-1">
          <table className="w-full text-sm">
            <tbody>
              {registros.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 text-text-2">
                    {dataBr(r.data)}
                  </td>
                  <td className="px-3 py-2 text-text-1">{r.descricao}</td>
                  <td className="px-3 py-2 text-xs text-text-2">{r.centro}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-text-2">
                    {r.status === "previsto"
                      ? r.tipo === "entrada"
                        ? "A receber"
                        : "A pagar"
                      : r.status === "realizado"
                        ? r.tipo === "entrada"
                          ? "Recebido"
                          : "Pago"
                        : "Cancelado"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {r.tipo === "saida" ? "− " : ""}
                    {formatCurrency(r.valor)}
                  </td>
                  <td className="w-20 whitespace-nowrap px-2 py-1 text-right">
                    {podeEditar && !r.integrado ? (
                      <>
                        {r.status === "previsto" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={ocupado}
                            aria-label={`Marcar como ${r.tipo === "entrada" ? "recebido" : "pago"}: ${r.descricao}`}
                            title={
                              r.tipo === "entrada"
                                ? "Marcar recebido"
                                : "Marcar pago"
                            }
                            onClick={() => quitar(r.id)}
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={ocupado}
                          aria-label={`Excluir: ${r.descricao}`}
                          title="Excluir"
                          onClick={() => void excluir(r)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > registros.length ? (
        <p className="text-xs text-text-3">
          Mostrando os {registros.length} mais recentes de {total}. Os
          indicadores acima contam todos.
        </p>
      ) : null}

      {podeEditar && lotes.length > 0 ? (
        <ul className="space-y-1 text-xs text-text-2">
          {lotes.map((l) => (
            <li key={l.lote} className="flex items-center gap-2">
              <span>
                Importação de {dataBr(l.quando)}: {l.quantidade} lançamento(s)
              </span>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void desfazer(l)}
                className="font-medium text-primary hover:underline"
              >
                Desfazer
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <Dialog
        open={previa !== null}
        onOpenChange={(aberto) => !aberto && setPrevia(null)}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Conferir antes de gravar</DialogTitle>
            <DialogDescription>
              Repetidos vêm desmarcados. Marque só o que for um lançamento a
              mais de verdade.
            </DialogDescription>
          </DialogHeader>
          {previa ? (
            <div className="space-y-3">
              {previa.precisaTipo && linhas ? (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-2 p-3 text-sm">
                  <span>
                    Há linhas sem indicar receita ou despesa. Elas são:
                  </span>
                  {(["saida", "entrada"] as const).map((tipo) => (
                    <Button
                      key={tipo}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={ocupado}
                      onClick={() =>
                        void executar(() => conferirArquivo(linhas, tipo))
                      }
                    >
                      {tipo === "saida" ? "Despesas" : "Receitas"}
                    </Button>
                  ))}
                </div>
              ) : null}
              <ul className="max-h-72 overflow-y-auto text-xs">
                {previa.itens.map((i) => (
                  <li key={i.linha} className="border-b border-border/60">
                    <label className="flex items-center gap-2 py-1.5">
                      <input
                        type="checkbox"
                        checked={marcadas.has(i.linha)}
                        onChange={() =>
                          setMarcadas((atual) => {
                            const novo = new Set(atual);
                            if (!novo.delete(i.linha)) novo.add(i.linha);
                            return novo;
                          })
                        }
                      />
                      <span className="text-text-2">{dataBr(i.data)}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {i.descricao}
                      </span>
                      {i.situacao !== "novo" ? (
                        <span className="rounded-full border border-border px-2 py-0.5">
                          {SITUACAO[i.situacao]}
                        </span>
                      ) : null}
                      {i.centro ? (
                        <span className="max-w-32 truncate text-text-3">
                          {i.centro}
                        </span>
                      ) : null}
                      <span className="text-text-2">
                        {i.tipo === "saida" ? "Despesa" : "Receita"}
                        {i.status === "previsto" ? " prevista" : ""}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatCurrency(i.valor)}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {previa.ignoradas.length > 0 ? (
                <p className="text-xs text-text-3">
                  {previa.ignoradas.length} linha(s) fora:{" "}
                  {previa.ignoradas
                    .slice(0, 5)
                    .map((x) => `linha ${x.linha} (${x.motivo})`)
                    .join(", ")}
                  {previa.ignoradas.length > 5 ? "…" : ""}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPrevia(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={ocupado || marcadas.size === 0}
                  onClick={gravar}
                >
                  {ocupado ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  Gravar {marcadas.size}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={novoAberto} onOpenChange={setNovoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Novo lançamento</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              salvarNovo(e.currentTarget);
            }}
          >
            <label className="block space-y-1">
              <span>Descrição</span>
              <Input name="descricao" required maxLength={200} />
            </label>
            <label className="block space-y-1">
              <span>Centro de custo (opcional)</span>
              <Input name="centro" maxLength={60} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span>Tipo</span>
                <select name="tipo" className={CAMPO} defaultValue="saida">
                  <option value="saida">Despesa</option>
                  <option value="entrada">Receita</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span>Situação</span>
                <select name="status" className={CAMPO} defaultValue="previsto">
                  <option value="previsto">A pagar ou receber</option>
                  <option value="realizado">Já pago ou recebido</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span>Valor (R$)</span>
                <Input name="valor" required inputMode="decimal" />
              </label>
              <label className="block space-y-1">
                <span>Vencimento</span>
                <Input name="data" type="date" required defaultValue={hoje} />
              </label>
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={ocupado}>
                Gravar
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
