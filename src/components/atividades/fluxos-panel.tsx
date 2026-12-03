"use client";

import {
  Bot,
  CircleCheck,
  Clock,
  GitBranch,
  GitMerge,
  History,
  Play,
  Plus,
  Search,
  Trash2,
  Workflow,
  Zap,
  ChevronLeft,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  decidirAprovacao,
  excluirFluxo,
  executarFluxoAgora,
  gerarWebhookDoFluxo,
  getBoardById,
  listarExecucoes,
  listarFluxos,
  listCardAssignees,
  salvarFluxo,
  type ExecucaoResumo,
  type FluxoResumo,
} from "@/app/actions/boards";
import { AjudaTooltip } from "@/components/ui/ajuda-tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DIAS_DA_SEMANA } from "@/lib/fluxos/agenda";
import {
  ACIONADOR_ID,
  ALTURA_DO_NO,
  adicionarEtapa,
  atualizarPasso,
  desenharFluxo,
  LARGURA_DO_NO,
  ligacoesDoFluxo,
  novoFluxo,
  removerEtapa,
  type Ramo,
} from "@/lib/fluxos/edicao";
import {
  validarFluxo,
  type CampoDaCondicao,
  type Fluxo,
  type GatilhoDoFluxo,
  type No,
  type OperadorDaCondicao,
  type Passo,
} from "@/lib/fluxos/engine";
import { ACOES, type Acao, type Prioridade } from "@/lib/boards/regras";
import {
  BLUEPRINTS,
  colunaPorRotulo,
  type CategoriaDoBlueprint,
} from "@/lib/fluxos/blueprints";
import { PRIORIDADE_LABELS, type Board } from "@/types/boards";
import { cn, formatDate } from "@/lib/utils";

type Pessoa = { userId: string; name: string };

const CAMPO =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm";

const COR_DA_CATEGORIA: Record<CategoriaDoBlueprint, string> = {
  "Primeiros passos": "from-emerald-500/20 via-emerald-500/5 to-transparent",
  "Plano de Ação": "from-sky-500/20 via-sky-500/5 to-transparent",
  "Atendimento ao cliente": "from-amber-500/20 via-amber-500/5 to-transparent",
  Reuniões: "from-violet-500/20 via-violet-500/5 to-transparent",
  Governança: "from-rose-500/20 via-rose-500/5 to-transparent",
};

const CATALOGO: {
  tipo: "agente" | "aprovacao" | "acao" | "condicao" | "mesclagem" | "aguardar";
  titulo: string;
  dica: string;
  icone: typeof Bot;
}[] = [
  {
    tipo: "agente",
    titulo: "Agente",
    dica: "Usa IA com as instruções que você der",
    icone: Bot,
  },
  {
    tipo: "aprovacao",
    titulo: "Aprovação",
    dica: "Alguém aprova ou reprova",
    icone: CircleCheck,
  },
  {
    tipo: "acao",
    titulo: "Ação na tarefa",
    dica: "Muda prioridade, responsável, coluna…",
    icone: Zap,
  },
  {
    tipo: "condicao",
    titulo: "Condição",
    dica: "Escolhe um caminho",
    icone: GitBranch,
  },
  {
    tipo: "mesclagem",
    titulo: "Mesclagem",
    dica: "Une caminhos",
    icone: GitMerge,
  },
  {
    tipo: "aguardar",
    titulo: "Aguardar",
    dica: "Espera horas ou dias e continua",
    icone: Clock,
  },
];

const EM_BREVE = [{ titulo: "Execução de fluxo de trabalho", icone: Workflow }];

function passoPadrao(tipo: (typeof CATALOGO)[number]["tipo"]): Passo {
  switch (tipo) {
    case "agente":
      return { tipo, instrucoes: "" };
    case "aprovacao":
      return { tipo, userId: "", mensagem: "Pode seguir?" };
    case "acao":
      return { tipo, acao: { tipo: "comentar", texto: "" } };
    case "condicao":
      return { tipo, campo: "prioridade", operador: "igual", valor: "" };
    case "mesclagem":
      return { tipo };
    case "aguardar":
      return { tipo, quantidade: 1, unidade: "dias" };
  }
}

function resumoDoGatilho(g: GatilhoDoFluxo): string {
  switch (g.tipo) {
    case "manual":
      return "Manual";
    case "card_criado":
      return "Quando uma tarefa é criada";
    case "card_movido":
      return "Quando uma tarefa entra numa coluna";
    case "webhook":
      return "Quando outro sistema chamar o webhook";
    case "agendado":
      return g.frequencia === "diaria"
        ? "Todo dia (8h de Brasília)"
        : `Toda ${DIAS_DA_SEMANA[g.diaSemana] ?? "semana"} (8h de Brasília)`;
  }
}

function tituloDoNo(no: No): { titulo: string; resumo: string } {
  const p = no.passo;
  switch (p.tipo) {
    case "acionador":
      return { titulo: "Acionador", resumo: resumoDoGatilho(p.gatilho) };
    case "agente":
      return { titulo: "Agente", resumo: p.instrucoes.trim().slice(0, 60) };
    case "aprovacao":
      return { titulo: "Aprovação", resumo: p.mensagem.slice(0, 60) };
    case "acao":
      return {
        titulo: "Ação na tarefa",
        resumo: ACOES.find((a) => a.tipo === p.acao.tipo)?.label ?? "",
      };
    case "condicao":
      return {
        titulo: "Condição",
        resumo: `${p.campo} ${p.operador} ${p.valor}`.trim(),
      };
    case "mesclagem":
      return { titulo: "Mesclagem", resumo: "Une os caminhos" };
    case "aguardar":
      return {
        titulo: "Aguardar",
        resumo: `${p.quantidade} ${p.unidade === "dias" ? (p.quantidade === 1 ? "dia" : "dias") : p.quantidade === 1 ? "hora" : "horas"}`,
      };
  }
}

function iconeDoNo(no: No): typeof Bot {
  switch (no.passo.tipo) {
    case "acionador":
      return Play;
    case "agente":
      return Bot;
    case "aprovacao":
      return CircleCheck;
    case "acao":
      return Zap;
    case "condicao":
      return GitBranch;
    case "mesclagem":
      return GitMerge;
    case "aguardar":
      return Clock;
  }
}

/**
 * Fluxos de trabalho: acionador e etapas ligadas (IA, aprovação, ação na
 * tarefa, condição, mesclagem), como no ClickUp. Cada fluxo vale para um quadro.
 */
export function FluxosPanel({
  boards,
}: {
  boards: { id: string; name: string }[];
}): JSX.Element {
  const [boardId, setBoardId] = useState(boards[0]?.id ?? "");
  const [board, setBoard] = useState<Board | null>(null);
  const [team, setTeam] = useState<Pessoa[]>([]);
  const [fluxos, setFluxos] = useState<FluxoResumo[]>([]);
  const [indisponivel, setIndisponivel] = useState<string | null>(null);
  const [aberto, setAberto] = useState<{
    id?: string;
    nome: string;
    ativo: boolean;
    definicao: Fluxo;
    webhookToken?: string | null;
  } | null>(null);

  const carregar = useCallback(async () => {
    if (!boardId) return;
    const [b, f] = await Promise.all([
      getBoardById(boardId),
      listarFluxos(boardId),
    ]);
    if (b.success) {
      setBoard(b.data);
      const t = await listCardAssignees(b.data.org_id);
      if (t.success)
        setTeam(t.data.map((p) => ({ userId: p.userId, name: p.name })));
    }
    if (f.success) {
      setIndisponivel(null);
      setFluxos(f.data);
    } else {
      setIndisponivel(f.error);
    }
  }, [boardId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  if (aberto && board) {
    return (
      <FluxoEditor
        key={aberto.id ?? "novo"}
        boardId={boardId}
        board={board}
        team={team}
        inicial={aberto}
        onVoltar={() => {
          setAberto(null);
          void carregar();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Workflow className="h-5 w-5 text-text-2" aria-hidden />
        <h2 className="text-lg font-semibold">Fluxos de trabalho</h2>
        <AjudaTooltip titulo="O que é um fluxo de trabalho?">
          <span className="block">
            É um <strong>processo com várias etapas ligadas</strong>. Uma IA
            pode ler e escrever, uma pessoa aprova antes de seguir, e uma
            condição escolhe o caminho (sim ou não). Cada rodada fica registrada
            em Execuções.
          </span>
          <span className="block">
            <strong>Exemplo:</strong> tarefa criada → a IA resume → se a
            prioridade for alta, o gestor aprova → só então avisa o time.
          </span>
          <span className="block text-text-2">
            Para uma regra simples e sempre igual (ex.: ao entrar em Concluído,
            notificar alguém), use <strong>Automações</strong>.
          </span>
        </AjudaTooltip>
        {boards.length > 1 ? (
          <select
            value={boardId}
            onChange={(event) => setBoardId(event.target.value)}
            aria-label="Quadro"
            className="ml-2 h-8 rounded-md border border-border bg-background px-2 text-sm"
          >
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        ) : null}
        <Button
          type="button"
          size="sm"
          className="ml-auto"
          onClick={() =>
            setAberto({
              nome: "Fluxo de trabalho sem título",
              ativo: false,
              definicao: novoFluxo(),
            })
          }
          disabled={!board}
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Novo fluxo
        </Button>
      </div>

      {board ? (
        <section aria-label="Blueprints" className="space-y-2">
          <p className="text-sm font-medium">Comece por um blueprint</p>
          <ul className="flex gap-3 overflow-x-auto pb-2">
            {BLUEPRINTS.map((b) => (
              <li
                key={b.id}
                className={cn(
                  "flex w-64 shrink-0 flex-col justify-between rounded-xl border border-border bg-gradient-to-br p-4",
                  COR_DA_CATEGORIA[b.categoria],
                )}
              >
                <div className="space-y-1.5">
                  <p className="text-xs text-text-2">{b.categoria}</p>
                  <p className="text-sm font-semibold leading-snug">
                    {b.titulo}
                  </p>
                  <p className="text-xs leading-relaxed text-text-2">
                    {b.descricao}
                  </p>
                  <p className="text-[11px] text-text-3">
                    Completar: {b.completar}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full"
                  onClick={() => {
                    const pronto = b.montar(colunaPorRotulo(board.columns));
                    setAberto({
                      nome: pronto.nome,
                      ativo: false,
                      definicao: pronto.definicao,
                    });
                  }}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                  Usar blueprint
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {indisponivel ? (
        <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-xs text-text-2">
          Ainda não disponível neste banco: falta aplicar a migration 0059
          (fluxos_trabalho). Detalhe: {indisponivel}
        </p>
      ) : fluxos.length === 0 ? (
        <p className="text-sm text-text-2">
          Nenhum fluxo ainda. Crie um para encadear IA, aprovação e ações nas
          tarefas, por exemplo: &quot;tarefa criada → IA resume → alguém aprova
          → muda a prioridade&quot;.
        </p>
      ) : (
        <ul className="space-y-2">
          {fluxos.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-3 rounded-lg border border-border bg-surface-1 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{f.nome}</p>
                <p className="text-xs text-text-2">
                  {f.definicao.nos.length - 1} etapa(s)
                  {f.problemas > 0 ? ` · ${f.problemas} para configurar` : ""}
                </p>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-text-2">
                <input
                  type="checkbox"
                  checked={f.ativo}
                  onChange={() =>
                    void salvarFluxo({
                      boardId,
                      id: f.id,
                      nome: f.nome,
                      ativo: !f.ativo,
                      definicao: f.definicao,
                    }).then((r) => {
                      if (!r.success) toast.error(r.error);
                      else void carregar();
                    })
                  }
                />
                Ativo
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setAberto({
                    id: f.id,
                    nome: f.nome,
                    ativo: f.ativo,
                    definicao: f.definicao,
                    webhookToken: f.webhookToken,
                  })
                }
              >
                Abrir
              </Button>
              <button
                type="button"
                aria-label={`Excluir ${f.nome}`}
                onClick={() => {
                  if (
                    !window.confirm(
                      `Excluir o fluxo "${f.nome}" e o histórico dele?`,
                    )
                  )
                    return;
                  void excluirFluxo(f.id).then((r) => {
                    if (!r.success) toast.error(r.error);
                    else void carregar();
                  });
                }}
              >
                <Trash2 className="h-4 w-4 text-text-2 hover:text-error" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Editor ─────────────────────────────────────────────────────────────────

function FluxoEditor({
  boardId,
  board,
  team,
  inicial,
  onVoltar,
}: {
  boardId: string;
  board: Board;
  team: Pessoa[];
  inicial: {
    id?: string;
    nome: string;
    ativo: boolean;
    definicao: Fluxo;
    webhookToken?: string | null;
  };
  onVoltar: () => void;
}): JSX.Element {
  const [id, setId] = useState(inicial.id);
  const [webhookToken, setWebhookToken] = useState<string | null>(
    inicial.webhookToken ?? null,
  );
  const [nome, setNome] = useState(inicial.nome);
  const [ativo, setAtivo] = useState(inicial.ativo);
  const [fluxo, setFluxo] = useState<Fluxo>(inicial.definicao);
  const [selecionado, setSelecionado] = useState<string>(ACIONADOR_ID);
  const [ramo, setRamo] = useState<Ramo>("sim");
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState<"editor" | "execucoes">("editor");
  const [salvando, setSalvando] = useState(false);
  const [rodando, setRodando] = useState(false);
  const [problemasAbertos, setProblemasAbertos] = useState(false);

  const problemas = useMemo(() => validarFluxo(fluxo), [fluxo]);
  const desenho = useMemo(() => desenharFluxo(fluxo), [fluxo]);
  const ligacoes = useMemo(() => ligacoesDoFluxo(fluxo), [fluxo]);
  const no = fluxo.nos.find((n) => n.id === selecionado) ?? fluxo.nos[0]!;
  const problemasDo = (noId: string): string | null =>
    problemas.find((p) => p.noId === noId)?.mensagem ?? null;
  const acionador = fluxo.nos.find((n) => n.passo.tipo === "acionador");
  const gatilho =
    acionador?.passo.tipo === "acionador" ? acionador.passo.gatilho : null;

  async function salvar(proximoAtivo = ativo): Promise<string | null> {
    setSalvando(true);
    const resultado = await salvarFluxo({
      boardId,
      ...(id ? { id } : {}),
      nome,
      ativo: proximoAtivo,
      definicao: fluxo,
    });
    setSalvando(false);
    if (!resultado.success) {
      toast.error(resultado.error);
      return null;
    }
    setId(resultado.data.id);
    setAtivo(proximoAtivo);
    toast.success("Fluxo salvo.");
    return resultado.data.id;
  }

  function adicionar(tipo: (typeof CATALOGO)[number]["tipo"]): void {
    const origem = fluxo.nos.find((n) => n.id === selecionado) ?? fluxo.nos[0]!;
    const noRamo: Ramo = origem.passo.tipo === "condicao" ? ramo : "proximos";
    const r = adicionarEtapa(fluxo, origem.id, passoPadrao(tipo), noRamo);
    setFluxo(r.fluxo);
    setSelecionado(r.id);
  }

  function mudarPasso(passo: Passo): void {
    setFluxo((atual) => atualizarPasso(atual, no.id, passo));
  }

  const termo = busca.trim().toLowerCase();
  const catalogo = CATALOGO.filter(
    (c) => !termo || `${c.titulo} ${c.dica}`.toLowerCase().includes(termo),
  );

  return (
    <div className="flex min-h-[34rem] flex-col rounded-lg border border-border bg-background">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <button type="button" onClick={onVoltar} aria-label="Voltar aos fluxos">
          <ChevronLeft className="h-5 w-5 text-text-2 hover:text-foreground" />
        </button>
        <Input
          value={nome}
          onChange={(event) => setNome(event.target.value)}
          aria-label="Nome do fluxo"
          className="h-8 w-72 border-0 bg-transparent px-1 text-base font-semibold shadow-none focus-visible:ring-1"
        />
        <div className="relative">
          <button
            type="button"
            onClick={() => setProblemasAbertos((v) => !v)}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-medium",
              problemas.length > 0
                ? "bg-error/15 text-error"
                : "bg-success/15 text-success",
            )}
          >
            {problemas.length > 0
              ? `${problemas.length} para configurar`
              : "Pronto para ativar"}
          </button>
          {problemasAbertos && problemas.length > 0 ? (
            <ul className="absolute left-0 top-full z-30 mt-1 w-72 rounded-lg border border-border bg-surface-1 p-1.5 shadow-lg">
              {problemas.map((p, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2"
                    onClick={() => {
                      if (p.noId) setSelecionado(p.noId);
                      setProblemasAbertos(false);
                    }}
                  >
                    {p.mensagem}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              setVista(vista === "editor" ? "execucoes" : "editor")
            }
            disabled={!id}
          >
            <History className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            {vista === "editor" ? "Execuções" : "Editor"}
          </Button>
          <label className="flex items-center gap-1.5 text-xs text-text-2">
            <input
              type="checkbox"
              checked={ativo}
              disabled={salvando}
              onChange={(event) => void salvar(event.target.checked)}
            />
            Ativo
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={salvando}
            onClick={() => void salvar()}
          >
            Salvar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={problemas.length > 0 || rodando}
            onClick={() => setRodando(true)}
          >
            <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Executar fluxo de trabalho
          </Button>
        </div>
      </div>

      {vista === "execucoes" && id ? (
        <Execucoes fluxoId={id} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[16rem_1fr_19rem]">
          <aside className="space-y-3 overflow-y-auto border-r border-border p-3">
            <p className="text-sm font-medium">Adicionar uma etapa</p>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-text-2"
                aria-hidden
              />
              <Input
                value={busca}
                onChange={(event) => setBusca(event.target.value)}
                placeholder="Pesquisar etapas"
                className="h-9 pl-8 text-sm"
              />
            </div>
            {no.passo.tipo === "condicao" ? (
              <div className="flex gap-1 text-xs">
                <span className="py-1 text-text-2">No caminho:</span>
                {(["sim", "nao"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRamo(r)}
                    className={cn(
                      "rounded-full border px-2.5 py-1",
                      ramo === r
                        ? "border-primary bg-primary/10"
                        : "border-border",
                    )}
                  >
                    {r === "sim" ? "Sim" : "Não"}
                  </button>
                ))}
              </div>
            ) : null}
            <p className="text-xs uppercase tracking-wide text-text-3">
              Etapas
            </p>
            <ul className="space-y-1.5">
              {catalogo.map((c) => (
                <li key={c.tipo}>
                  <button
                    type="button"
                    onClick={() => adicionar(c.tipo)}
                    className="flex w-full items-center gap-2.5 rounded-lg border border-border bg-surface-1 px-3 py-2 text-left hover:bg-surface-2"
                  >
                    <c.icone
                      className="h-4 w-4 shrink-0 text-primary"
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {c.titulo}
                      </span>
                      <span className="block truncate text-xs text-text-2">
                        {c.dica}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
              {EM_BREVE.map((c) => (
                <li
                  key={c.titulo}
                  className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2 opacity-50"
                >
                  <c.icone className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="text-sm">{c.titulo}</span>
                  <span className="ml-auto rounded bg-surface-3 px-1.5 py-0.5 text-[10px]">
                    Em breve
                  </span>
                </li>
              ))}
            </ul>
          </aside>

          <div className="overflow-auto p-6">
            <div
              className="relative mx-auto"
              style={{ width: desenho.largura, height: desenho.altura }}
            >
              <svg
                className="pointer-events-none absolute inset-0"
                width={desenho.largura}
                height={desenho.altura}
                aria-hidden
              >
                {ligacoes.map((l) => {
                  const a = desenho.posicoes[l.de];
                  const b = desenho.posicoes[l.para];
                  if (!a || !b) return null;
                  const x1 = a.x + LARGURA_DO_NO / 2;
                  const y1 = a.y + ALTURA_DO_NO;
                  const x2 = b.x + LARGURA_DO_NO / 2;
                  const y2 = b.y;
                  const meio = (y1 + y2) / 2;
                  return (
                    <g key={`${l.de}-${l.para}-${l.rotulo ?? "p"}`}>
                      <path
                        d={`M ${x1} ${y1} C ${x1} ${meio}, ${x2} ${meio}, ${x2} ${y2}`}
                        fill="none"
                        stroke="currentColor"
                        className="text-border"
                        strokeWidth={1.5}
                      />
                      {l.rotulo ? (
                        <text
                          x={(x1 + x2) / 2}
                          y={meio - 4}
                          textAnchor="middle"
                          className="fill-current text-[11px] text-text-2"
                        >
                          {l.rotulo === "sim" ? "Sim" : "Não"}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </svg>
              {fluxo.nos.map((n) => {
                const pos = desenho.posicoes[n.id];
                if (!pos) return null;
                const { titulo, resumo } = tituloDoNo(n);
                const Icone = iconeDoNo(n);
                const pendente = problemasDo(n.id);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelecionado(n.id)}
                    style={{
                      left: pos.x,
                      top: pos.y,
                      width: LARGURA_DO_NO,
                      height: ALTURA_DO_NO,
                    }}
                    className={cn(
                      "absolute flex items-start gap-3 rounded-xl border bg-surface-1 px-3.5 py-3 text-left transition-colors",
                      selecionado === n.id
                        ? "border-primary bg-primary/10"
                        : "border-border hover:bg-surface-2",
                    )}
                  >
                    <Icone
                      className="mt-0.5 h-5 w-5 shrink-0 text-primary"
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">
                        {titulo}
                      </span>
                      <span className="block truncate text-xs text-text-2">
                        {resumo || "—"}
                      </span>
                      {pendente ? (
                        <span className="block truncate text-xs text-warning">
                          {pendente}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <aside className="space-y-4 overflow-y-auto border-l border-border p-4">
            <ConfigDaEtapa
              no={no}
              board={board}
              team={team}
              fluxoId={id}
              webhookToken={webhookToken}
              onWebhookToken={setWebhookToken}
              onMudar={mudarPasso}
              onRemover={() => {
                setFluxo((atual) => removerEtapa(atual, no.id));
                setSelecionado(ACIONADOR_ID);
              }}
            />
          </aside>
        </div>
      )}

      {rodando ? (
        <ExecutarAgora
          boardId={boardId}
          board={board}
          gatilho={gatilho}
          salvarAntes={async () => id ?? (await salvar())}
          onFechar={() => setRodando(false)}
          onRodou={() => {
            setRodando(false);
            setVista("execucoes");
          }}
        />
      ) : null}
    </div>
  );
}

// ─── Configuração da etapa selecionada ──────────────────────────────────────

function ConfigDaEtapa({
  no,
  board,
  team,
  fluxoId,
  webhookToken,
  onWebhookToken,
  onMudar,
  onRemover,
}: {
  no: No;
  board: Board;
  team: Pessoa[];
  fluxoId: string | undefined;
  webhookToken: string | null;
  onWebhookToken: (token: string) => void;
  onMudar: (passo: Passo) => void;
  onRemover: () => void;
}): JSX.Element {
  const p = no.passo;
  const colunas = [...board.columns].sort((a, b) => a.position - b.position);

  if (p.tipo === "acionador") {
    const g = p.gatilho;
    const trocar = (tipo: GatilhoDoFluxo["tipo"]): void => {
      if (tipo === "manual")
        onMudar({ tipo: "acionador", gatilho: { tipo, perguntas: [] } });
      else if (tipo === "card_movido")
        onMudar({
          tipo: "acionador",
          gatilho: { tipo, colunaId: colunas[0]?.id ?? "" },
        });
      else if (tipo === "agendado")
        onMudar({
          tipo: "acionador",
          gatilho: { tipo, frequencia: "diaria", diaSemana: 1 },
        });
      else if (tipo === "webhook")
        onMudar({ tipo: "acionador", gatilho: { tipo } });
      else onMudar({ tipo: "acionador", gatilho: { tipo: "card_criado" } });
    };
    return (
      <div className="space-y-3">
        <h3 className="text-base font-semibold">Acionador</h3>
        <label className="block space-y-1 text-sm">
          <span className="text-text-2">Quando o fluxo roda</span>
          <select
            className={CAMPO}
            value={g.tipo}
            onChange={(e) => trocar(e.target.value as GatilhoDoFluxo["tipo"])}
          >
            <option value="manual">Manual (você clica em Executar)</option>
            <option value="card_criado">Quando uma tarefa é criada</option>
            <option value="card_movido">
              Quando uma tarefa entra numa coluna
            </option>
            {/* Escondido para fluxos novos: integrações com sistemas do cliente
                ficam na aba Integrações. Fluxos que já usam webhook continuam. */}
            {g.tipo === "webhook" ? (
              <option value="webhook">
                Webhook (outro sistema chama uma URL)
              </option>
            ) : null}
            <option value="agendado">Agendado (todo dia ou toda semana)</option>
          </select>
        </label>
        {g.tipo === "webhook" ? (
          <WebhookConfig
            fluxoId={fluxoId}
            token={webhookToken}
            onToken={onWebhookToken}
          />
        ) : null}
        {g.tipo === "agendado" ? (
          <div className="space-y-2">
            <select
              className={CAMPO}
              value={g.frequencia}
              aria-label="Frequência"
              onChange={(e) =>
                onMudar({
                  tipo: "acionador",
                  gatilho: {
                    ...g,
                    frequencia: e.target.value as "diaria" | "semanal",
                  },
                })
              }
            >
              <option value="diaria">Todo dia</option>
              <option value="semanal">Toda semana</option>
            </select>
            {g.frequencia === "semanal" ? (
              <select
                className={CAMPO}
                value={g.diaSemana}
                aria-label="Dia da semana"
                onChange={(e) =>
                  onMudar({
                    tipo: "acionador",
                    gatilho: { ...g, diaSemana: Number(e.target.value) },
                  })
                }
              >
                {DIAS_DA_SEMANA.map((dia, i) => (
                  <option key={dia} value={i}>
                    {dia}
                  </option>
                ))}
              </select>
            ) : null}
            <p className="text-xs text-text-2">
              O servidor confere os fluxos agendados uma vez por dia, às 8h de
              Brasília. O fluxo agendado roda sem tarefa: as etapas que mexem
              numa tarefa não valem aqui.
            </p>
          </div>
        ) : null}
        {g.tipo === "card_movido" ? (
          <select
            className={CAMPO}
            value={g.colunaId}
            aria-label="Coluna"
            onChange={(e) =>
              onMudar({
                tipo: "acionador",
                gatilho: { tipo: "card_movido", colunaId: e.target.value },
              })
            }
          >
            {colunas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        ) : null}
        {g.tipo === "manual" ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Perguntas no início</p>
            {g.perguntas.length === 0 ? (
              <p className="text-xs text-text-2">
                Nenhuma pergunta. Use {"{{entrada.nome}}"} nas etapas para usar
                a resposta.
              </p>
            ) : null}
            {g.perguntas.map((q, i) => (
              <div key={q.id} className="flex gap-1.5">
                <Input
                  value={q.rotulo}
                  placeholder="Pergunta"
                  className="h-9 text-sm"
                  onChange={(e) =>
                    onMudar({
                      tipo: "acionador",
                      gatilho: {
                        tipo: "manual",
                        perguntas: g.perguntas.map((x, j) =>
                          j === i ? { ...x, rotulo: e.target.value } : x,
                        ),
                      },
                    })
                  }
                />
                <button
                  type="button"
                  aria-label="Remover pergunta"
                  onClick={() =>
                    onMudar({
                      tipo: "acionador",
                      gatilho: {
                        tipo: "manual",
                        perguntas: g.perguntas.filter((_, j) => j !== i),
                      },
                    })
                  }
                >
                  <Trash2 className="h-4 w-4 text-text-2 hover:text-error" />
                </button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                onMudar({
                  tipo: "acionador",
                  gatilho: {
                    tipo: "manual",
                    perguntas: [
                      ...g.perguntas,
                      { id: `pergunta${g.perguntas.length + 1}`, rotulo: "" },
                    ],
                  },
                })
              }
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Adicionar pergunta
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  const base = (titulo: string, corpo: JSX.Element): JSX.Element => (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold">{titulo}</h3>
        <button type="button" onClick={onRemover} aria-label="Remover etapa">
          <Trash2 className="h-4 w-4 text-text-2 hover:text-error" />
        </button>
      </div>
      {corpo}
    </div>
  );

  if (p.tipo === "agente") {
    return base(
      "Agente",
      <>
        <label className="block space-y-1 text-sm">
          <span className="text-text-2">Instruções para a IA</span>
          <textarea
            rows={7}
            value={p.instrucoes}
            placeholder="Ex.: Resuma a tarefa {{tarefa.titulo}} em 3 linhas e diga o próximo passo."
            onChange={(e) =>
              onMudar({ tipo: "agente", instrucoes: e.target.value })
            }
            className="w-full resize-none rounded-md border border-border bg-background px-2.5 py-2 text-sm"
          />
        </label>
        <p className="text-xs text-text-2">
          Variáveis: {"{{tarefa.titulo}}"}, {"{{tarefa.prioridade}}"},{" "}
          {"{{tarefa.status}}"}, {"{{tarefa.prazo}}"},{" "}
          {"{{tarefa.responsavel}}"}, {"{{tarefa.observacoes}}"},{" "}
          {"{{entrada.pergunta1}}"}. A resposta da IA fica em {"{{agente}}"}{" "}
          para as próximas etapas.
        </p>
      </>,
    );
  }

  if (p.tipo === "aprovacao") {
    return base(
      "Aprovação",
      <>
        <label className="block space-y-1 text-sm">
          <span className="text-text-2">Quem aprova</span>
          <select
            className={CAMPO}
            value={p.userId}
            onChange={(e) => onMudar({ ...p, userId: e.target.value })}
          >
            <option value="">Escolha uma pessoa</option>
            {team.map((t) => (
              <option key={t.userId} value={t.userId}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-text-2">Mensagem</span>
          <Input
            value={p.mensagem}
            className="h-9 text-sm"
            onChange={(e) => onMudar({ ...p, mensagem: e.target.value })}
          />
        </label>
        <p className="text-xs text-text-2">
          O fluxo para aqui e a pessoa recebe um aviso no sino. Aprovando, ele
          continua; reprovando, ele termina.
        </p>
      </>,
    );
  }

  if (p.tipo === "condicao") {
    return base(
      "Condição",
      <>
        <div className="grid grid-cols-1 gap-2">
          <select
            className={CAMPO}
            value={p.campo}
            aria-label="Campo"
            onChange={(e) =>
              onMudar({ ...p, campo: e.target.value as CampoDaCondicao })
            }
          >
            <option value="prioridade">Prioridade da tarefa</option>
            <option value="status">Status da tarefa</option>
            <option value="titulo">Título da tarefa</option>
            <option value="agente">Resposta da IA</option>
          </select>
          <select
            className={CAMPO}
            value={p.operador}
            aria-label="Operador"
            onChange={(e) =>
              onMudar({ ...p, operador: e.target.value as OperadorDaCondicao })
            }
          >
            <option value="igual">é igual a</option>
            <option value="diferente">é diferente de</option>
            <option value="contem">contém</option>
          </select>
          <Input
            value={p.valor}
            placeholder={
              p.campo === "prioridade" ? "alta, media ou baixa" : "Valor"
            }
            className="h-9 text-sm"
            onChange={(e) => onMudar({ ...p, valor: e.target.value })}
          />
        </div>
        <p className="text-xs text-text-2">
          Depois de criar a condição, escolha &quot;Sim&quot; ou &quot;Não&quot;
          na lista de etapas e adicione o que acontece em cada caminho.
        </p>
      </>,
    );
  }

  if (p.tipo === "acao") {
    const acao = p.acao;
    const trocarTipo = (tipo: Acao["tipo"]): void => {
      const novo: Acao =
        tipo === "priorizar_com_ia"
          ? { tipo }
          : tipo === "definir_prioridade"
            ? { tipo, prioridade: "alta" }
            : tipo === "definir_responsavel" || tipo === "notificar"
              ? { tipo, userId: "" }
              : tipo === "mover_para_coluna"
                ? { tipo, colunaId: colunas[0]?.id ?? "" }
                : tipo === "criar_tarefas"
                  ? { tipo, texto: "{{agente}}", comoSubtarefas: false }
                  : { tipo: "comentar", texto: "" };
      onMudar({ tipo: "acao", acao: novo });
    };
    return base(
      "Ação na tarefa",
      <>
        <select
          className={CAMPO}
          value={acao.tipo}
          aria-label="Ação"
          onChange={(e) => trocarTipo(e.target.value as Acao["tipo"])}
        >
          {ACOES.map((a) => (
            <option key={a.tipo} value={a.tipo}>
              {a.label}
            </option>
          ))}
        </select>
        {acao.tipo === "definir_prioridade" ? (
          <select
            className={CAMPO}
            value={acao.prioridade}
            onChange={(e) =>
              onMudar({
                tipo: "acao",
                acao: {
                  tipo: "definir_prioridade",
                  prioridade: e.target.value as Prioridade,
                },
              })
            }
          >
            {(Object.keys(PRIORIDADE_LABELS) as Prioridade[]).map((x) => (
              <option key={x} value={x}>
                {PRIORIDADE_LABELS[x]}
              </option>
            ))}
          </select>
        ) : null}
        {acao.tipo === "definir_responsavel" || acao.tipo === "notificar" ? (
          <select
            className={CAMPO}
            value={acao.userId}
            onChange={(e) =>
              onMudar({
                tipo: "acao",
                acao: { tipo: acao.tipo, userId: e.target.value },
              })
            }
          >
            <option value="">Escolha uma pessoa</option>
            {team.map((t) => (
              <option key={t.userId} value={t.userId}>
                {t.name}
              </option>
            ))}
          </select>
        ) : null}
        {acao.tipo === "mover_para_coluna" ? (
          <select
            className={CAMPO}
            value={acao.colunaId}
            onChange={(e) =>
              onMudar({
                tipo: "acao",
                acao: { tipo: "mover_para_coluna", colunaId: e.target.value },
              })
            }
          >
            {colunas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        ) : null}
        {acao.tipo === "criar_tarefas" ? (
          <div className="space-y-2">
            <textarea
              rows={5}
              value={acao.texto}
              placeholder="{{agente}}"
              aria-label="Lista de tarefas"
              onChange={(e) =>
                onMudar({
                  tipo: "acao",
                  acao: { ...acao, texto: e.target.value },
                })
              }
              className="w-full resize-none rounded-md border border-border bg-background px-2.5 py-2 text-sm"
            />
            <label className="flex items-center gap-1.5 text-xs text-text-2">
              <input
                type="checkbox"
                checked={acao.comoSubtarefas}
                onChange={(e) =>
                  onMudar({
                    tipo: "acao",
                    acao: { ...acao, comoSubtarefas: e.target.checked },
                  })
                }
              />
              Criar como subtarefas da tarefa do fluxo
            </label>
            <p className="text-xs text-text-2">
              O texto vira uma tarefa por linha, no formato: ação | responsável
              | prazo. O responsável é achado pelo nome na equipe, e o prazo
              vale em AAAA-MM-DD ou DD/MM/AAAA. &quot;a definir&quot; deixa em
              branco. Use {"{{agente}}"} para pegar a lista que a IA montou.
            </p>
          </div>
        ) : null}
        {acao.tipo === "comentar" ? (
          <textarea
            rows={4}
            value={acao.texto}
            placeholder="Texto do comentário. Pode usar {{agente}}."
            onChange={(e) =>
              onMudar({
                tipo: "acao",
                acao: { tipo: "comentar", texto: e.target.value },
              })
            }
            className="w-full resize-none rounded-md border border-border bg-background px-2.5 py-2 text-sm"
          />
        ) : null}
        <p className="text-xs text-text-2">
          {acao.tipo === "criar_tarefas"
            ? "Cria tarefas novas na primeira coluna aberta do quadro."
            : "Esta etapa age sobre a tarefa que disparou o fluxo."}
        </p>
      </>,
    );
  }

  if (p.tipo === "aguardar") {
    return base(
      "Aguardar",
      <>
        <div className="flex gap-2">
          <Input
            type="number"
            min={1}
            max={365}
            value={p.quantidade}
            aria-label="Quanto tempo"
            className="h-9 w-24 text-sm"
            onChange={(e) =>
              onMudar({ ...p, quantidade: Number(e.target.value) })
            }
          />
          <select
            className={CAMPO}
            value={p.unidade}
            aria-label="Unidade"
            onChange={(e) =>
              onMudar({ ...p, unidade: e.target.value as "horas" | "dias" })
            }
          >
            <option value="horas">hora(s)</option>
            <option value="dias">dia(s)</option>
          </select>
        </div>
        <p className="text-xs text-text-2">
          O fluxo para aqui e continua quando o tempo passar. O servidor confere
          as esperas uma vez por dia (8h de Brasília), então o retorno acontece
          na primeira conferência depois do prazo.
        </p>
      </>,
    );
  }

  return base(
    "Mesclagem",
    <p className="text-sm text-text-2">
      Une caminhos paralelos: o que vem depois roda uma vez só.
    </p>,
  );
}

// ─── Webhook ────────────────────────────────────────────────────────────────

function WebhookConfig({
  fluxoId,
  token,
  onToken,
}: {
  fluxoId: string | undefined;
  token: string | null;
  onToken: (token: string) => void;
}): JSX.Element {
  const [gerando, setGerando] = useState(false);
  const url = token
    ? `${window.location.origin}/api/fluxos/webhook/${token}`
    : "";

  async function gerar(): Promise<void> {
    if (!fluxoId) {
      toast.error("Salve o fluxo antes de gerar o webhook.");
      return;
    }
    if (
      token &&
      !window.confirm("Gerar uma URL nova? A atual deixa de funcionar.")
    )
      return;
    setGerando(true);
    const r = await gerarWebhookDoFluxo(fluxoId);
    setGerando(false);
    if (!r.success) toast.error(r.error);
    else onToken(r.data.token);
  }

  return (
    <div className="space-y-2">
      {token ? (
        <>
          <div className="flex gap-1.5">
            <Input
              value={url}
              readOnly
              aria-label="URL do webhook"
              className="h-9 text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(url);
                toast.success("URL copiada.");
              }}
            >
              Copiar
            </Button>
          </div>
          <p className="text-xs text-text-2">
            Envie um POST com JSON. Cada campo vira {"{{entrada.campo}}"}; o
            campo &quot;cardId&quot; liga a uma tarefa. O fluxo precisa estar
            ativo. Trate a URL como senha.
          </p>
        </>
      ) : (
        <p className="text-xs text-text-2">
          {fluxoId
            ? "Gere a URL para receber chamadas de outro sistema."
            : "Salve o fluxo para gerar a URL."}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={gerando || !fluxoId}
        onClick={() => void gerar()}
      >
        {token ? "Gerar nova URL" : "Gerar URL do webhook"}
      </Button>
    </div>
  );
}

// ─── Executar agora ─────────────────────────────────────────────────────────

function ExecutarAgora({
  boardId,
  board,
  gatilho,
  salvarAntes,
  onFechar,
  onRodou,
}: {
  boardId: string;
  board: Board;
  gatilho: GatilhoDoFluxo | null;
  salvarAntes: () => Promise<string | null>;
  onFechar: () => void;
  onRodou: () => void;
}): JSX.Element {
  const perguntas = gatilho?.tipo === "manual" ? gatilho.perguntas : [];
  const [respostas, setRespostas] = useState<Record<string, string>>({});
  const [cardId, setCardId] = useState("");
  const [rodando, setRodando] = useState(false);
  void boardId;

  async function rodar(): Promise<void> {
    setRodando(true);
    const fluxoId = await salvarAntes();
    if (!fluxoId) {
      setRodando(false);
      return;
    }
    const r = await executarFluxoAgora({
      fluxoId,
      cardId: cardId || null,
      respostas,
    });
    setRodando(false);
    if (!r.success) {
      toast.error(r.error);
      return;
    }
    toast.success(
      r.data.status === "aguardando_aprovacao"
        ? "Fluxo parou esperando uma aprovação."
        : r.data.status === "erro"
          ? "O fluxo parou com erro. Veja em Execuções."
          : "Fluxo executado.",
    );
    onRodou();
  }

  return (
    <div className="border-t border-border bg-surface-1 p-4">
      <div className="mx-auto max-w-xl space-y-3">
        <p className="text-sm font-medium">Executar fluxo de trabalho</p>
        <label className="block space-y-1 text-sm">
          <span className="text-text-2">
            Tarefa (as etapas que mexem na tarefa precisam dela)
          </span>
          <select
            className={CAMPO}
            value={cardId}
            onChange={(e) => setCardId(e.target.value)}
          >
            <option value="">Sem tarefa</option>
            {board.cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.titulo}
              </option>
            ))}
          </select>
        </label>
        {perguntas.map((q) => (
          <label key={q.id} className="block space-y-1 text-sm">
            <span className="text-text-2">{q.rotulo || q.id}</span>
            <Input
              value={respostas[q.id] ?? ""}
              className="h-9 text-sm"
              onChange={(e) =>
                setRespostas((r) => ({ ...r, [q.id]: e.target.value }))
              }
            />
          </label>
        ))}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={rodando}
            onClick={() => void rodar()}
          >
            {rodando ? "Executando…" : "Executar"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Execuções ──────────────────────────────────────────────────────────────

const ROTULO_STATUS: Record<string, string> = {
  concluida: "Concluída",
  aguardando_aprovacao: "Aguardando aprovação",
  aguardando_tempo: "Aguardando o prazo",
  erro: "Erro",
};

function Execucoes({ fluxoId }: { fluxoId: string }): JSX.Element {
  const [lista, setLista] = useState<ExecucaoResumo[] | null>(null);

  const carregar = useCallback(async () => {
    const r = await listarExecucoes(fluxoId);
    if (r.success) setLista(r.data);
    else toast.error(r.error);
  }, [fluxoId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  if (!lista) return <p className="p-6 text-sm text-text-2">Carregando…</p>;
  if (lista.length === 0) {
    return (
      <p className="p-6 text-sm text-text-2">
        Este fluxo ainda não foi executado.
      </p>
    );
  }

  return (
    <ul className="space-y-2 p-4">
      {lista.map((e) => (
        <li
          key={e.id}
          className="space-y-2 rounded-lg border border-border bg-surface-1 p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs font-medium",
                e.status === "concluida" && "bg-success/15 text-success",
                e.status === "erro" && "bg-error/15 text-error",
                (e.status === "aguardando_aprovacao" ||
                  e.status === "aguardando_tempo") &&
                  "bg-warning/15 text-warning",
              )}
            >
              {ROTULO_STATUS[e.status] ?? e.status}
            </span>
            <span className="text-xs text-text-2">
              {formatDate(e.iniciadaEm, {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </span>
            {e.cardTitulo ? (
              <span className="truncate text-xs text-text-2">
                · {e.cardTitulo}
              </span>
            ) : null}
            {e.status === "aguardando_tempo" && e.retomarEm ? (
              <span className="text-xs text-text-2">
                · volta depois de{" "}
                {formatDate(e.retomarEm, {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </span>
            ) : null}
            {e.status === "aguardando_aprovacao" ? (
              <span className="ml-auto flex gap-1.5">
                <span className="self-center text-xs text-text-2">
                  {e.aprovadorNome ? `Aprova: ${e.aprovadorNome}` : ""}
                </span>
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    void decidirAprovacao(e.id, true).then((r) => {
                      if (!r.success) toast.error(r.error);
                      else void carregar();
                    })
                  }
                >
                  Aprovar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void decidirAprovacao(e.id, false).then((r) => {
                      if (!r.success) toast.error(r.error);
                      else void carregar();
                    })
                  }
                >
                  Reprovar
                </Button>
              </span>
            ) : null}
          </div>
          <ol className="space-y-0.5 text-xs text-text-2">
            {e.etapas.map((p, i) => (
              <li key={i}>
                {p.resultado === "ok"
                  ? "✓"
                  : p.resultado === "erro"
                    ? "✕"
                    : p.resultado === "aguardando"
                      ? "…"
                      : "–"}{" "}
                {p.tipo}
                {p.detalhe ? ` · ${p.detalhe}` : ""}
              </li>
            ))}
          </ol>
          {e.erro ? <p className="text-xs text-error">{e.erro}</p> : null}
        </li>
      ))}
    </ul>
  );
}
