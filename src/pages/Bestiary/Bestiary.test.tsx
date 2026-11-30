import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Bestiary from "./Bestiary";

const getCampaignAccess = vi.fn();
const listarBestiario = vi.fn();
const listarMinhasCampanhas = vi.fn();
const listarCatalogoBestiario = vi.fn();
const reutilizarCriaturaNaCampanha = vi.fn();

vi.mock("../../services/api", () => ({
  getCampaignAccess: (...args: unknown[]) => getCampaignAccess(...args),
  listarMinhasCampanhas: (...args: unknown[]) => listarMinhasCampanhas(...args),
}));

vi.mock("../../services/bestiario", async () => {
  const actual = await vi.importActual<typeof import("../../services/bestiario")>(
    "../../services/bestiario",
  );
  return {
    ...actual,
    listarBestiario: (...args: unknown[]) => listarBestiario(...args),
    listarCatalogoBestiario: (...args: unknown[]) => listarCatalogoBestiario(...args),
    reutilizarCriaturaNaCampanha: (...args: unknown[]) => reutilizarCriaturaNaCampanha(...args),
    salvarCriatura: vi.fn(),
    alternarVisibilidadeCriatura: vi.fn(),
    excluirCriatura: vi.fn(),
    enviarImagemCriatura: vi.fn(),
    removerImagemCriatura: vi.fn(),
  };
});

const criatura = {
  id: "c1",
  campanha_id: "camp1",
  nome: "Lobo Sombrio",
  tipo: "inimigo",
  categoria_tipo: "02_Feras_e_Animais",
  faixa_nd: "02_Nivel_Medio",
  bioma: "02_Florestas_e_Pantanos",
  localizacao_faccao: null,
  nivel_ameaca: "3",
  vida: 40,
  descricao: "Caça nas clareiras.",
  ataques: "Mordida",
  fraquezas: "Fogo",
  imagem_url: null,
  visivel: true,
  criado_em: "2026-10-11",
};

const npcExemplo = {
  id: "npc1",
  campanha_id: "camp1",
  nome: "Ferreiro Borgin",
  tipo: "npc",
  categoria_tipo: "01_Humanoides",
  faixa_nd: "01_Nivel_Baixo",
  bioma: "01_Urbano_e_Subterraneo",
  localizacao_faccao: "Cidade Capital",
  nivel_ameaca: "ND 01",
  vida: 24,
  descricao: "Forja armas raras.",
  ataques: "Martelo de guerra",
  fraquezas: null,
  imagem_url: null,
  visivel: true,
  criado_em: "2026-10-12",
};

function abrir() {
  return render(
    <MemoryRouter initialEntries={["/campanha/camp1/bestiario"]}>
      <Routes>
        <Route path="/campanha/:id/bestiario" element={<Bestiary />} />
      </Routes>
    </MemoryRouter>,
  );
}

function abrirGeral() {
  return render(
    <MemoryRouter initialEntries={["/bestiario"]}>
      <Routes>
        <Route path="/bestiario" element={<Bestiary />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Bestiário", () => {
  beforeEach(() => vi.clearAllMocks());

  it("mostra o formulário de cadastro, com o campo de imagem, apenas ao Mestre", async () => {
    getCampaignAccess.mockResolvedValue({ isMaster: true, startingGold: 0 });
    listarBestiario.mockResolvedValue([criatura]);
    abrir();
    expect(await screen.findByText("Lobo Sombrio")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ Nova criatura" }));
    expect(screen.getByRole("button", { name: "Cadastrar criatura" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Imagem/)).toBeInTheDocument();
  });

  it("jogador vê as criaturas reveladas sem controles de edição", async () => {
    getCampaignAccess.mockResolvedValue({ isMaster: false, startingGold: 0 });
    listarBestiario.mockResolvedValue([criatura]);
    abrir();
    expect(await screen.findByText("Lobo Sombrio")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "+ Nova criatura" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Cadastrar criatura" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Excluir" })).toBeNull();
      expect(screen.queryByLabelText(/^Imagem/)).toBeNull();
    });
  });

  it("permite abrir pelo menu geral e seleciona a primeira campanha do usuário", async () => {
    listarMinhasCampanhas.mockResolvedValue([
      { id: "camp1", nome: "Crônicas de Arton", status: "ATIVA" },
      { id: "camp2", nome: "Tormenta 20", status: "ATIVA" },
    ]);
    getCampaignAccess.mockResolvedValue({ isMaster: false, startingGold: 0 });
    listarBestiario.mockResolvedValue([criatura]);

    abrirGeral();

    expect(await screen.findByText("Lobo Sombrio")).toBeInTheDocument();
    expect(screen.getByLabelText("Selecionar campanha")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Crônicas de Arton" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Tormenta 20" })).toBeInTheDocument();
  });

  it("mostra aviso explicativo quando o usuário não possui nenhuma campanha", async () => {
    listarMinhasCampanhas.mockResolvedValue([]);

    abrirGeral();

    expect(await screen.findByText("Nenhuma campanha vinculada")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver minhas campanhas" })).toBeInTheDocument();
  });

  it("alterna entre os modos de organização (Tipo, Nível ND, Bioma e NPCs por Local/Facção)", async () => {
    getCampaignAccess.mockResolvedValue({ isMaster: true, startingGold: 0 });
    listarBestiario.mockResolvedValue([criatura, npcExemplo]);

    abrir();

    expect(await screen.findByRole("heading", { name: "02 · Feras e Animais" })).toBeInTheDocument();
    expect(screen.getByText("[Cidade Capital]")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "2. Por Nível (ND)" }));
    expect(screen.getByRole("heading", { name: "02 · Nível Médio (ND 3 a 6)" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "3. Por Bioma" }));
    expect(screen.getByRole("heading", { name: "02 · Florestas e Pântanos" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "NPCs por Local/Facção" }));
    expect(screen.getByRole("heading", { name: "Cidade Capital" })).toBeInTheDocument();
    expect(screen.queryByText("Lobo Sombrio")).toBeNull();
  });

  it("permite ao Mestre reutilizar criaturas e NPCs de outras campanhas", async () => {
    getCampaignAccess.mockResolvedValue({ isMaster: true, startingGold: 0 });
    listarBestiario.mockResolvedValue([criatura]);
    listarCatalogoBestiario.mockResolvedValue([
      criatura,
      {
        ...npcExemplo,
        id: "npc-outra",
        campanha_id: "camp2",
        nome: "Mestre Vex",
        localizacao_faccao: "Guilda dos Ladrões",
      },
    ]);
    reutilizarCriaturaNaCampanha.mockResolvedValue(undefined);

    abrir();
    expect(await screen.findByText("Lobo Sombrio")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reutilizar de outras campanhas" }));

    expect(await screen.findByText("[Guilda dos Ladrões] Mestre Vex")).toBeInTheDocument();

    const checkbox = screen.getByRole("checkbox", {
      name: /\[Guilda dos Ladrões\] Mestre Vex/i,
    });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Reutilizar selecionadas" }));

    await waitFor(() => {
      expect(reutilizarCriaturaNaCampanha).toHaveBeenCalledWith(
        "camp1",
        expect.objectContaining({
          id: "npc-outra",
          nome: "Mestre Vex",
          localizacao_faccao: "Guilda dos Ladrões",
        }),
        false,
      );
    });
  });
});
