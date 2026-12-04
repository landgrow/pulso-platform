// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MindMapCanvas } from "@/components/mindmaps/mind-map-canvas";

const save = vi.fn(async () => ({
  success: true,
  data: { id: "m1" },
}));
const rename = vi.fn().mockResolvedValue({
  success: true,
  data: { id: "m1" },
});
const sid = vi.fn().mockResolvedValue({
  success: true,
  data: { resposta: "Falta um ramo de riscos." },
});
const node = (id: string, children: unknown[] = []) => ({
  id,
  text: id,
  color: "#000",
  children,
});

vi.mock("@/app/actions/mindmaps", () => ({
  listMindMaps: async () => ({
    success: true,
    data: [{ id: "m1", name: "Mapa", updated_at: "" }],
  }),
  getMindMap: async () => ({
    success: true,
    data: { tree: node("raiz", [node("galho")]), layout: "radial" },
  }),
  createMindMap: vi.fn(),
  deleteMindMap: vi.fn(),
  saveMindMapTree: () => save(),
  renameMindMap: (raw: unknown) => rename(raw),
  perguntarSidSobreMapa: (raw: unknown) => sid(raw),
}));
vi.mock("@/app/actions/mindmap-ai", () => ({
  generateMindMapFromText: vi.fn(),
}));
vi.mock("@/hooks/use-query-params", () => ({
  useQueryParams: () => ({ get: () => null, update: () => {} }),
}));

describe("MindMapCanvas", () => {
  it("exclui pelo teclado, desfaz e refaz", async () => {
    // jsdom não tem matchMedia (usado pelo painel lateral).
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    render(<MindMapCanvas orgId="org" />);
    const branch = await screen.findByText("galho");
    // jsdom não tem PointerEvent: o MouseEvent leva o `button`.
    fireEvent(
      branch,
      new MouseEvent("pointerdown", { bubbles: true, button: 0 }),
    );
    fireEvent.keyDown(document.body, { key: "Delete" });
    await waitFor(() => expect(screen.queryByText("galho")).toBeNull());

    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(await screen.findByText("galho")).toBeTruthy();

    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    await waitFor(() => expect(screen.queryByText("galho")).toBeNull());
    expect(save).toHaveBeenCalledTimes(3);
  });

  it("abre o SID ao lado e pergunta sobre o mapa aberto", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    render(<MindMapCanvas orgId="org" />);
    fireEvent.click(await screen.findByRole("button", { name: "SID" }));
    const sugestao = "O que está faltando nesta estrutura?";
    fireEvent.click(screen.getByRole("button", { name: sugestao }));
    expect(await screen.findByText("Falta um ramo de riscos.")).toBeTruthy();
    expect(sid).toHaveBeenCalledWith({
      mindMapId: "m1",
      pergunta: sugestao,
      historico: [],
    });
  });

  it("renomeia o mapa pela lista", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    render(<MindMapCanvas orgId="org" />);
    fireEvent.click(await screen.findByLabelText("Renomear Mapa"));
    const input = screen.getByDisplayValue("Mapa");
    fireEvent.change(input, { target: { value: "Plano 2027" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("Plano 2027")).toBeTruthy();
    expect(rename).toHaveBeenCalledWith({
      mindMapId: "m1",
      name: "Plano 2027",
    });
  });
});
