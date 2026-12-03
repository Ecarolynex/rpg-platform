import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import {
  adicionarConteudoClasseCampanha,
  creditarExperienciaCampanha,
  creditarOuroCampanha,
  entregarItemCampanha,
  listarPersonagensDaCampanha,
  listarMinhasCampanhas,
  listarRecompensasCampanha,
  excluirCampanha,
  getCampaignAccess,
  getRacasCampanha,
  salvarBonusClassesCampanha,
  salvarRacasCampanha,
} from "../../services/api";
import {
  makeCampaignAccessFixture,
  makeCampaignCharacter,
  makeCampaignFixture,
  makeCatalogItemFixture,
  makeRewardHistoryFixture,
  rewardFixtureIds,
} from "../../test/fixtures/rewards";
import Campaign from "./Campaign";

vi.mock("../../services/api", () => ({
  creditarOuroCampanha: vi.fn().mockResolvedValue(1),
  creditarExperienciaCampanha: vi.fn().mockResolvedValue(1),
  entregarItemCampanha: vi.fn().mockResolvedValue(1),
  listarCatalogoItens: vi.fn().mockResolvedValue([]),
  listarRecompensasCampanha: vi.fn().mockResolvedValue([]),
  adicionarConteudoClasseCampanha: vi.fn().mockImplementation(async (campaignId, conteudo) => ({
    ...conteudo,
    id: "content-1",
    campanha_id: campaignId,
    created_by: "master-1",
  })),
  excluirCampanha: vi.fn().mockResolvedValue(undefined),
  getCatalogoGlobalClasses: vi.fn().mockResolvedValue([{
    id: "guerreiro",
    nome: "Guerreiro",
    aliases: [],
    atributoBonus: { forca: 2, destreza: 0, constituicao: 0, inteligencia: 0, carisma: 0 },
    hpBonus: 10,
    mpBonus: 0,
    pericias: [],
    habilidades: [],
  }]),
  getCatalogoGlobalRacas: vi.fn().mockResolvedValue([{
    id: "humano",
    nome: "Humano",
    aliases: [],
    descricao: "",
    atributoBonus: { forca: 1, destreza: 1, constituicao: 1, inteligencia: 1, carisma: 1 },
    hpBonus: 0,
    mpBonus: 0,
    tracos: [],
  }]),
  getRacasCampanha: vi.fn().mockResolvedValue({ overrides: {}, exclusivas: [] }),
  getCampaignAccess: vi.fn().mockResolvedValue({ isMaster: true, startingGold: 0 }),
  getCampaignResourceMaximums: vi.fn().mockResolvedValue([]),
  getCharacters: vi.fn().mockResolvedValue([]),
  getEquippedAttributeBonusesByCharacter: vi.fn().mockResolvedValue({}),
  salvarBonusClassesCampanha: vi.fn().mockImplementation(async (_id, bonuses) => bonuses),
  salvarRacasCampanha: vi.fn().mockImplementation(async (_id, config) => config),
  listarMinhasCampanhas: vi.fn().mockResolvedValue([{
    id: "campaign-1",
    nome: "Aventura de Teste",
    descricao: "Uma aventura de teste.",
    sistema: "Elementum",
    imagem_url: null,
    moeda_principal: "Ouro",
    ouro_inicial: 0,
    bonus_classes: null,
    status: "ATIVA",
    codigo_convite: "ABC123",
    created_by: "master-1",
    created_at: "2026-09-30T00:00:00.000Z",
  }]),
  listarConteudosClasseCampanha: vi.fn().mockResolvedValue([]),
  listarPersonagensDaCampanha: vi.fn().mockResolvedValue([]),
  removerConteudoClasseCampanha: vi.fn(),
  vincularPersonagem: vi.fn(),
}));

function renderCampaign() {
  return render(
    <MemoryRouter initialEntries={["/campanha/campaign-1"]}>
      <Routes>
        <Route path="/campanha/:id" element={<Campaign />} />
        <Route path="/campanhas" element={<p>Lista de campanhas</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

// As seções da página são expansíveis: abre a seção (se estiver fechada)
// antes de procurar os controles que moram dentro dela.
async function abrirSecao(secaoId: string) {
  const alternador = await waitFor(() => {
    const el = document.querySelector<HTMLButtonElement>(
      `button[aria-expanded][aria-controls="${secaoId}-corpo"]`,
    );
    if (!el) throw new Error(`Seção ${secaoId} ainda não foi renderizada.`);
    return el;
  });
  if (alternador.getAttribute("aria-expanded") === "false") {
    fireEvent.click(alternador);
  }
  await waitFor(() => expect(alternador).toHaveAttribute("aria-expanded", "true"));
}

describe("exclusão da campanha", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCampaignAccess).mockResolvedValue(makeCampaignAccessFixture());
    vi.mocked(listarMinhasCampanhas).mockResolvedValue([makeCampaignFixture()]);
    vi.mocked(listarPersonagensDaCampanha).mockResolvedValue([]);
  });

  describe("conteúdos personalizados da campanha", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getCampaignAccess).mockResolvedValue(makeCampaignAccessFixture());
    });

    it("permite ao Mestre adicionar habilidades exclusivas a uma classe da campanha", async () => {
      renderCampaign();
      await abrirSecao("secao-classes");

      fireEvent.change(await screen.findByLabelText("Nome"), {
        target: { value: "Passo das sombras" },
      });
      fireEvent.change(screen.getByLabelText("Descrição"), {
        target: { value: "Move-se sem ser percebido." },
      });
      fireEvent.change(screen.getByLabelText("Nível de desbloqueio"), {
        target: { value: "4" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Adicionar à campanha" }));

      await waitFor(() => {
        expect(adicionarConteudoClasseCampanha).toHaveBeenCalledWith(
          "campaign-1",
          expect.objectContaining({
            classe_id: "guerreiro",
            tipo: "HABILIDADE",
            nome: "Passo das sombras",
            nivel: 4,
          }),
        );
      });
      expect(await screen.findByRole("heading", { name: "Passo das sombras" })).toBeInTheDocument();
    });
  });

  describe("bônus de classe da campanha", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(getCampaignAccess).mockResolvedValue(makeCampaignAccessFixture());
      vi.mocked(salvarBonusClassesCampanha).mockImplementation(async (_id, bonuses) => bonuses);
    });

    it("integra a disponibilidade de raças na seção existente de regras da campanha", async () => {
      renderCampaign();
      await abrirSecao("secao-regras");

      const humanRow = await screen.findByRole("row", { name: /Humano/ });
      fireEvent.click(within(humanRow).getByRole("button", { name: "Bloquear" }));
      fireEvent.click(screen.getByRole("button", { name: "Salvar raças" }));

      await waitFor(() => {
        expect(salvarRacasCampanha).toHaveBeenCalledWith(
          "campaign-1",
          expect.objectContaining({
            overrides: { humano: { bloqueada: true } },
            exclusivas: [],
          }),
        );
      });
      expect(await screen.findByRole("status")).toHaveTextContent("Raças da campanha salvas.");
    });

    it("não habilita a gravação de raças quando a configuração do backend não pode ser lida", async () => {
      vi.mocked(getRacasCampanha).mockRejectedValueOnce(
        new Error("A configuração de raças não está disponível."),
      );
      renderCampaign();
      await abrirSecao("secao-regras");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "A configuração de raças não está disponível.",
      );
      expect(screen.getByRole("button", { name: "Salvar raças" })).toBeDisabled();
      expect(salvarRacasCampanha).not.toHaveBeenCalled();
    });

    it("permite ao mestre configurar os cinco atributos do sistema", async () => {
      renderCampaign();
      await abrirSecao("secao-regras");

      const forcaGuerreiro = await screen.findByRole("spinbutton", {
        name: "Guerreiro - Força",
      });
      expect(screen.getAllByRole("spinbutton", { name: /^Guerreiro - / })).toHaveLength(7);

      fireEvent.change(forcaGuerreiro, { target: { value: "4" } });
      fireEvent.click(screen.getByRole("button", { name: "Salvar bônus" }));

      await waitFor(() => {
        expect(salvarBonusClassesCampanha).toHaveBeenCalledWith(
          "campaign-1",
          expect.objectContaining({
            Guerreiro: expect.objectContaining({
              atributoBonus: expect.objectContaining({ forca: 4 }),
            }),
          }),
        );
      });
      expect(await screen.findByRole("status")).toHaveTextContent(
        "Bônus de classe salvos para esta campanha.",
      );
    });

    it("não mostra a configuração para jogadores", async () => {
      vi.mocked(getCampaignAccess).mockResolvedValueOnce(makeCampaignAccessFixture({ isMaster: false }));
      renderCampaign();

      expect(await screen.findByRole("heading", { name: "Meu personagem nesta aventura" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Bônus de classe desta campanha" })).not.toBeInTheDocument();
    });
  });

  it("distribui ouro ao personagem selecionado com a fixture de campanha", async () => {
    vi.mocked(listarPersonagensDaCampanha).mockResolvedValueOnce([makeCampaignCharacter()]);
    renderCampaign();
    await abrirSecao("secao-entregas");

    fireEvent.change(await screen.findByLabelText("Tipo de recompensa"), { target: { value: "OURO" } });
    fireEvent.change(screen.getByLabelText("Quantidade"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("Destinatário"), {
      target: { value: rewardFixtureIds.character },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entregar Recompensa" }));

    await waitFor(() => {
      expect(creditarOuroCampanha).toHaveBeenCalledWith(
        rewardFixtureIds.campaign,
        50,
        rewardFixtureIds.character,
        expect.any(String),
      );
    });
    expect(await screen.findByText("Concluído! 50 PO foram entregues para Lira.")).toBeInTheDocument();
  });

  it("aplica XP ao personagem selecionado e confirma a operação", async () => {
    vi.mocked(listarPersonagensDaCampanha).mockResolvedValueOnce([makeCampaignCharacter()]);
    renderCampaign();
    await abrirSecao("secao-entregas");

    fireEvent.change(await screen.findByLabelText("Tipo de recompensa"), { target: { value: "XP" } });
    fireEvent.change(screen.getByLabelText("Quantidade"), { target: { value: "150" } });
    fireEvent.change(screen.getByLabelText("Destinatário"), { target: { value: "character-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Entregar Recompensa" }));

    await waitFor(() => {
      expect(creditarExperienciaCampanha).toHaveBeenCalledWith(
        "campaign-1", 150, "character-1", expect.any(String),
      );
    });
    expect(await screen.findByText("Concluído! 150 XP foram entregues para Lira.")).toBeInTheDocument();
  });

  it("entrega um item ao personagem ou ao grupo selecionado", async () => {
    vi.mocked(listarPersonagensDaCampanha).mockResolvedValueOnce([makeCampaignCharacter()]);
    const { listarCatalogoItens } = await import("../../services/api");
    vi.mocked(listarCatalogoItens).mockResolvedValueOnce([
      makeCatalogItemFixture({ nome: "Poção" }),
    ]);
    renderCampaign();
    await abrirSecao("secao-entregas");

    fireEvent.change(await screen.findByLabelText("Tipo de recompensa"), { target: { value: "ITEM" } });
    fireEvent.change(screen.getByLabelText("Quantidade"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "potion-1" } });
    fireEvent.change(screen.getByLabelText("Destinatário"), { target: { value: "character-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Entregar Recompensa" }));

    await waitFor(() => {
      expect(entregarItemCampanha).toHaveBeenCalledWith(
        "campaign-1", "potion-1", 2, "character-1", expect.any(String),
      );
    });
    expect(await screen.findByText("Concluído! 2 Poção foram entregues para Lira.")).toBeInTheDocument();
  });

  it("gera uma nova chave de recompensa quando muda o item e preserva a chave em retries idênticos", async () => {
    vi.mocked(listarPersonagensDaCampanha).mockResolvedValueOnce([makeCampaignCharacter()]);
    const { listarCatalogoItens } = await import("../../services/api");
    vi.mocked(listarCatalogoItens).mockResolvedValueOnce([
      makeCatalogItemFixture({ itemId: "item-a", nome: "Poção rubra" }),
      makeCatalogItemFixture({ itemId: "item-b", nome: "Poção azul" }),
    ]);
    vi.mocked(entregarItemCampanha)
      .mockRejectedValueOnce(new Error("Falha temporária"))
      .mockRejectedValueOnce(new Error("Falha temporária"))
      .mockRejectedValueOnce(new Error("Falha temporária"))
      .mockResolvedValueOnce(1);

    renderCampaign();
    await abrirSecao("secao-entregas");
    fireEvent.change(await screen.findByLabelText("Tipo de recompensa"), {
      target: { value: "ITEM" },
    });
    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "item-a" } });
    const form = screen.getByRole("button", { name: "Entregar Recompensa" }).closest("form");
    expect(form).not.toBeNull();

    fireEvent.submit(form!);
    await screen.findByText("Falha temporária");
    const firstRequestId = vi.mocked(entregarItemCampanha).mock.calls[0][4];

    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "item-b" } });
    fireEvent.submit(form!);
    await waitFor(() => expect(entregarItemCampanha).toHaveBeenCalledTimes(2));
    await screen.findByText("Falha temporária");
    const secondRequestId = vi.mocked(entregarItemCampanha).mock.calls[1][4];
    expect(secondRequestId).not.toBe(firstRequestId);

    fireEvent.change(screen.getByLabelText("Item"), { target: { value: "item-a" } });
    fireEvent.submit(form!);
    await waitFor(() => expect(entregarItemCampanha).toHaveBeenCalledTimes(3));
    const retriedFirstItemId = vi.mocked(entregarItemCampanha).mock.calls[2][4];
    expect(retriedFirstItemId).toBe(firstRequestId);
    await screen.findByText("Falha temporária");

    fireEvent.submit(form!);
    await waitFor(() => expect(entregarItemCampanha).toHaveBeenCalledTimes(4));
    expect(vi.mocked(entregarItemCampanha).mock.calls[3][4]).toBe(firstRequestId);
    expect(await screen.findByText("Concluído! 50 Poção rubra foram entregues para 1 personagens do grupo.")).toBeInTheDocument();
  });

  it("renderiza o histórico da campanha a partir da fixture de recompensa", async () => {
    vi.mocked(listarPersonagensDaCampanha).mockResolvedValueOnce([makeCampaignCharacter()]);
    vi.mocked(listarRecompensasCampanha).mockResolvedValueOnce([
      makeRewardHistoryFixture({ quantidade: 25 }),
    ]);
    renderCampaign();
    await abrirSecao("secao-entregas");

    const history = await screen.findByRole("region", { name: "Histórico de recompensas" });
    expect(history).toHaveTextContent("25 PO");
    expect(history).toHaveTextContent("para Lira");
  });

  it("confirma a cópia do convite apenas após sucesso e oferece cópia manual na falha", async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const writeText = vi.fn().mockRejectedValue(new Error("Bloqueada pelo navegador"));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    try {
      renderCampaign();
      fireEvent.click(await screen.findByRole("button", { name: "Copiar" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não foi possível copiar o convite. Selecione o código para copiá-lo manualmente.",
      );
      expect(screen.getAllByText("ABC123")).toHaveLength(2);
      expect(screen.queryByText("Convite copiado!")).not.toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith("ABC123");
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, "clipboard", originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, "clipboard");
      }
    }
  });

  it("confirma que o código foi copiado quando a Clipboard API resolve", async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    try {
      renderCampaign();
      fireEvent.click(await screen.findByRole("button", { name: "Copiar" }));

      expect(await screen.findByText("Convite copiado!")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Copiado!" })).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith("ABC123");
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, "clipboard", originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, "clipboard");
      }
    }
  });

  it("não declara sucesso se a Clipboard API estiver indisponível", async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Reflect.deleteProperty(navigator, "clipboard");

    try {
      renderCampaign();
      fireEvent.click(await screen.findByRole("button", { name: "Copiar" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("copiá-lo manualmente");
      expect(screen.getAllByText("ABC123")).toHaveLength(2);
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, "clipboard", originalClipboard);
      }
    }
  });

  it("pede confirmação antes de chamar a exclusão", async () => {
    renderCampaign();
    await abrirSecao("secao-perigo");

    const dangerZone = await screen.findByRole("region", { name: "Zona de perigo" });
    expect(dangerZone).toHaveTextContent("A exclusão remove a campanha e não pode ser desfeita.");
    fireEvent.click(within(dangerZone).getByRole("button", { name: "Excluir campanha" }));

    expect(screen.getByRole("alertdialog")).toHaveTextContent("Excluir “Aventura de Teste”?");
    expect(screen.getByRole("button", { name: "Confirmar exclusão" })).toBeInTheDocument();
    expect(excluirCampanha).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(excluirCampanha).not.toHaveBeenCalled();
  });

  it("exclui a campanha e retorna à lista após confirmação", async () => {
    renderCampaign();
    await abrirSecao("secao-perigo");

    fireEvent.click(await screen.findByRole("button", { name: "Excluir campanha" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar exclusão" }));

    await waitFor(() => {
      expect(excluirCampanha).toHaveBeenCalledWith("campaign-1");
    });
    expect(await screen.findByText("Lista de campanhas")).toBeInTheDocument();
  });

  it("permite ao Mestre bloquear e liberar classes para novos personagens", async () => {
    vi.mocked(salvarBonusClassesCampanha).mockImplementation(async (_id, bonuses) => bonuses);
    renderCampaign();
    await abrirSecao("secao-classes");

    const blockBtn = await screen.findByRole("button", { name: "Bloquear na Criação" });
    expect(blockBtn).toBeInTheDocument();
    fireEvent.click(blockBtn);

    await waitFor(() => {
      expect(salvarBonusClassesCampanha).toHaveBeenCalledWith(
        "campaign-1",
        expect.objectContaining({
          Guerreiro: expect.objectContaining({ bloqueada: true }),
        }),
      );
    });

    expect(await screen.findByRole("button", { name: "Liberar na Criação" })).toBeInTheDocument();
  });

  it("não mostra a opção para jogadores", async () => {
    vi.mocked(getCampaignAccess).mockResolvedValueOnce(makeCampaignAccessFixture({ isMaster: false }));
    renderCampaign();

    expect(await screen.findByRole("heading", { name: "Meu personagem nesta aventura" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir campanha" })).not.toBeInTheDocument();
  });
});