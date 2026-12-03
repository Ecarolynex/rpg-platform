import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Character } from "../../types/character";
import {
  makeAuthoritativeResourcesFixture,
  makeCampaignCharacter,
} from "../../test/fixtures/rewards";
import CharacterSheet from "./CharacterSheet";

const api = vi.hoisted(() => ({
  atualizarPersonagem: vi.fn(),
  enviarRetrato: vi.fn(),
  getCatalogoGlobalClasses: vi.fn(),
  getCharacterAccess: vi.fn(),
  getCharacterById: vi.fn(),
  listarConteudosClasseCampanha: vi.fn(),
  getCampaignClassBonuses: vi.fn(),
  getInventory: vi.fn(),
  reconciliarLimitesRecursosPersonagem: vi.fn(),
  getCharacterResourceMaximums: vi.fn(),
}));

vi.mock("../../services/api", () => api);

// A ficha só recebe/renderiza o inventário; o comportamento fica nos testes do componente.
vi.mock("../../components/inventory/InventoryItems", () => ({
  default: () => <div data-testid="inventory-items-boundary" />,
}));

const characterId = "7a7b7f47-b8a4-41d3-92fe-1083c17410b1";
const bonusZero = {
  forca: 0,
  destreza: 0,
  constituicao: 0,
  inteligencia: 0,
  carisma: 0,
};

function makeCharacter(): Character {
  return makeCampaignCharacter({
    id: characterId,
    xp: undefined,
    nome: "Bram Ferroz",
    nivel: 1,
    hp: { atual: 10, max: 10, temp: 4 },
    mp: { atual: 10, max: 10 },
    skills: [
      { id: "acrobacia", nome: "Acrobacia", atributo: "destreza", treinada: false, bonus: 0 },
    ],
    carteira: { pc: 0, pp: 0, pe: 0, po: 0, pl: 0 },
  });
}

function renderSheet() {
  return render(
    <MemoryRouter initialEntries={[`/personagem/${characterId}`]}>
      <Routes>
        <Route path="/personagem/:id" element={<CharacterSheet />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("CharacterSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getCharacterById.mockResolvedValue(makeCharacter());
    api.getCharacterAccess.mockResolvedValue({ canEdit: true, isMaster: false });
    api.getCatalogoGlobalClasses.mockResolvedValue([]);
    api.listarConteudosClasseCampanha.mockResolvedValue([]);
    api.getCampaignClassBonuses.mockResolvedValue({});
    api.getInventory.mockResolvedValue([]);
    const resourceResponse = makeAuthoritativeResourcesFixture({
      dados_version: 1,
      hp_atual: 10,
      mp_atual: 10,
      hp_max: 20,
      mp_max: 18,
    });
    api.reconciliarLimitesRecursosPersonagem.mockResolvedValue(resourceResponse);
    api.getCharacterResourceMaximums.mockResolvedValue(resourceResponse);
    api.atualizarPersonagem.mockImplementation(async (_id, character) => character);
  });

  it("carrega os dados essenciais da ficha e a aba Inventário", async () => {
    const { container } = renderSheet();

    expect(await screen.findByRole("heading", { name: "Bram Ferroz" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Vitalidade" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Atributos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Perícias" })).toBeInTheDocument();
    expect(container.querySelectorAll(".ep-attr")).toHaveLength(5);
    expect(screen.getByRole("tab", { name: "Inventário" })).toBeInTheDocument();
  });

  it("permite navegar entre abas pelo teclado", async () => {
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    const inventoryTab = screen.getByRole("tab", { name: "Inventário" });
    fireEvent.keyDown(inventoryTab, { key: "ArrowRight" });

    expect(screen.getByRole("tab", { name: "Magias" })).toHaveAttribute("aria-selected", "true");
  });

  it("limita o valor atual de vida ao máximo configurado", async () => {
    const { container } = renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });
    await screen.findByText("Não encontramos os detalhes desta classe no catálogo.");

    const vitalInputs = container.querySelectorAll<HTMLInputElement>(".cs-vital-input");
    expect(vitalInputs).toHaveLength(4);

    vi.useFakeTimers();
    try {
      fireEvent.change(vitalInputs[0], { target: { value: "250" } });
      expect(vitalInputs[0]).toHaveValue(10);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("usa os máximos salvos no snapshot e não reconcilia a ficha com o catálogo atual", async () => {
    const character = makeCharacter();
    character.hp = { atual: 30, max: 30 };
    character.mp = { atual: 8, max: 8 };
    character.ruleSnapshot = {
      version: 1,
      racaId: "humano",
      classeId: "guerreiro",
      attributeBonuses: {
        raca: { ...bonusZero, forca: 1 },
        classe: { ...bonusZero, forca: 2 },
      },
      resources: {
        hp: { raca: 10, classe: 20, max: 30 },
        mp: { raca: 5, classe: 3, max: 8 },
      },
    };
    api.getCharacterAccess.mockResolvedValue({ canEdit: true, isMaster: true });
    api.getCharacterById.mockResolvedValue(character);

    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    expect(screen.getByRole("spinbutton", { name: "Vida máximo" })).toHaveValue(30);
    expect(screen.getByRole("spinbutton", { name: "Mana máximo" })).toHaveValue(8);
    expect(api.reconciliarLimitesRecursosPersonagem).not.toHaveBeenCalled();
    expect(api.getCharacterResourceMaximums).not.toHaveBeenCalled();
  });

  it("consulta os recursos antigos sem gravar uma reconciliação automática", async () => {
    api.getCharacterAccess.mockResolvedValue({ canEdit: true, isMaster: true });
    api.getCharacterResourceMaximums.mockResolvedValue(makeAuthoritativeResourcesFixture({
      dados_version: 1,
      hp_atual: 10,
      mp_atual: 10,
      hp_max: 10,
      mp_max: 10,
    }));

    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });
    await waitFor(() => expect(api.getCharacterResourceMaximums).toHaveBeenCalledWith(characterId));

    expect(api.reconciliarLimitesRecursosPersonagem).not.toHaveBeenCalled();
    expect(screen.getByRole("spinbutton", { name: "Vida máximo" })).toHaveValue(10);
    expect(screen.getByRole("spinbutton", { name: "Mana máximo" })).toHaveValue(10);
  });

  it("permite alterar o valor de uma perícia", async () => {
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    const skillInput = screen.getByRole("textbox", { name: "Valor de Acrobacia" });
    vi.useFakeTimers();
    try {
      fireEvent.change(skillInput, { target: { value: "2" } });
      expect(skillInput).toHaveValue("2");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("apresenta os bônus da classe na aba Classe", async () => {
    api.getCatalogoGlobalClasses.mockResolvedValueOnce([{
      id: "guerreiro",
      nome: "Guerreiro",
      aliases: [],
      usaMagia: false,
      atributoBonus: { ...bonusZero, forca: 5 },
      hpBonus: 10,
      mpBonus: 0,
      pericias: [],
      habilidades: [],
      magias: [],
    }]);

    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    expect(await screen.findByText("+5 Força")).toBeInTheDocument();
    expect(screen.getByText("+10 Vida")).toBeInTheDocument();
    expect(screen.getByText("Classe +5")).toBeInTheDocument();
  });

  it("exibe habilidades cadastradas no catálogo da classe", async () => {
    api.getCatalogoGlobalClasses.mockResolvedValueOnce([{
      id: "guerreiro",
      nome: "Guerreiro",
      aliases: [],
      usaMagia: false,
      atributoBonus: bonusZero,
      hpBonus: 0,
      mpBonus: 0,
      pericias: [],
      habilidades: [
        { id: "golpe", nome: "Golpe preciso", descricao: "Acerta o ponto fraco.", nivel: 1 },
      ],
      magias: [],
    }]);

    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    expect(await screen.findByText("Golpe preciso")).toBeInTheDocument();
    expect(screen.getByText("Acerta o ponto fraco.")).toBeInTheDocument();
  });

  it("salva automaticamente uma nota alterada na aba Notas", async () => {
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });
    fireEvent.click(screen.getByRole("tab", { name: "Notas" }));

    fireEvent.change(screen.getByRole("textbox", { name: "Notas" }), {
      target: { value: "A chave da torre está com a curandeira." },
    });

    await waitFor(() => {
      expect(api.atualizarPersonagem).toHaveBeenCalledWith(
        characterId,
        expect.objectContaining({ notas: "A chave da torre está com a curandeira." }),
      );
    }, { timeout: 2000 });
  });

  it("interrompe o autosave após uma falha e não repete snapshots obsoletos", async () => {
    api.atualizarPersonagem.mockRejectedValue(new Error("A ficha foi alterada por outra operação."));
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });
    fireEvent.click(screen.getByRole("tab", { name: "Notas" }));

    vi.useFakeTimers();
    try {
      fireEvent.change(screen.getByRole("textbox", { name: "Notas" }), {
        target: { value: "Alteração local" },
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
        await Promise.resolve();
      });
      expect(api.atualizarPersonagem).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Recarregar (descartar alterações pendentes)" })).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1800);
      });
      expect(api.atualizarPersonagem).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("permite retry explícito após falha transitória sem descartar o snapshot", async () => {
    api.atualizarPersonagem
      .mockRejectedValueOnce(new Error("Falha temporária de rede"))
      .mockImplementationOnce(async (_id, character) => ({ ...character, dataVersion: 2 }));
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });
    fireEvent.click(screen.getByRole("tab", { name: "Notas" }));

    vi.useFakeTimers();
    try {
      fireEvent.change(screen.getByRole("textbox", { name: "Notas" }), {
        target: { value: "Nota preservada durante retry" },
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
        await Promise.resolve();
      });

      expect(api.atualizarPersonagem).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Tentar salvar novamente" })).toBeEnabled();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Tentar salvar novamente" }));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(api.atualizarPersonagem).toHaveBeenCalledTimes(2);
      expect(api.atualizarPersonagem).toHaveBeenLastCalledWith(
        characterId,
        expect.objectContaining({ notas: "Nota preservada durante retry" }),
      );
      expect(screen.getByText("Alterações salvas com sucesso.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Tentar salvar novamente" })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("não oferece retry do mesmo snapshot após conflito de versão", async () => {
    api.atualizarPersonagem.mockRejectedValue(
      new Error("A ficha foi alterada por outra operação. Recarregue antes de salvar."),
    );
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });
    fireEvent.click(screen.getByRole("tab", { name: "Notas" }));

    vi.useFakeTimers();
    try {
      fireEvent.change(screen.getByRole("textbox", { name: "Notas" }), {
        target: { value: "Snapshot conflitante" },
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
        await Promise.resolve();
      });
      expect(api.atualizarPersonagem).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Recarregar (descartar alterações pendentes)" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Tentar salvar novamente" })).not.toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1800);
      });
      expect(api.atualizarPersonagem).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("não permite editar a ficha sem permissão", async () => {
    api.getCharacterAccess.mockResolvedValue({ canEdit: false, isMaster: false });
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    expect(screen.queryByRole("button", { name: "Editar ficha completa" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Notas" }));
    expect(screen.queryByRole("textbox", { name: "Notas" })).not.toBeInTheDocument();
    expect(screen.getByText("Nenhuma anotação ainda.")).toBeInTheDocument();
  });

  it("permite ao Mestre alterar manualmente a Vida máxima e a Mana máxima, persistindo a alteração", async () => {
    api.getCharacterAccess.mockResolvedValue({ canEdit: true, isMaster: true });
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    const maxHpInput = screen.getByRole("spinbutton", { name: "Vida máximo" });
    const maxMpInput = screen.getByRole("spinbutton", { name: "Mana máximo" });
    expect(maxHpInput).toBeInTheDocument();
    expect(maxMpInput).toBeInTheDocument();

    vi.useFakeTimers();
    try {
      fireEvent.change(maxHpInput, { target: { value: "250" } });
      fireEvent.change(maxMpInput, { target: { value: "180" } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });
      expect(api.atualizarPersonagem).toHaveBeenCalledWith(
        characterId,
        expect.objectContaining({
          hp: expect.objectContaining({ max: 250 }),
          mp: expect.objectContaining({ max: 180 }),
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("permite ao jogador alterar os valores atuais de Vida e Mana sem alterar os limites máximos", async () => {
    api.getCharacterAccess.mockResolvedValue({ canEdit: true, isMaster: false });
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    // Jogador não tem campo para alterar Vida Máxima
    expect(screen.queryByRole("spinbutton", { name: "Vida máximo" })).not.toBeInTheDocument();

    // Jogador altera Vida Atual (ex.: dano recebido)
    const atualHpInput = screen.getByRole("spinbutton", { name: "Vida atual" });
    vi.useFakeTimers();
    try {
      fireEvent.change(atualHpInput, { target: { value: "5" } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });
      expect(api.atualizarPersonagem).toHaveBeenCalledWith(
        characterId,
        expect.objectContaining({
          hp: expect.objectContaining({ atual: 5, max: 10 }),
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("a alteração de nível pelo jogador não sobrescreve os limites manuais de Vida e Mana", async () => {
    api.getCharacterAccess.mockResolvedValue({ canEdit: true, isMaster: false });
    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    const btnAumentarNivel = screen.getByRole("button", { name: "Aumentar nível" });
    vi.useFakeTimers();
    try {
      fireEvent.click(btnAumentarNivel);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });
      expect(api.atualizarPersonagem).toHaveBeenCalledWith(
        characterId,
        expect.objectContaining({
          nivel: 2,
          hp: expect.objectContaining({ max: 10 }),
          mp: expect.objectContaining({ max: 10 }),
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("permite editar Vida máxima e Mana máxima na edição completa da ficha", async () => {
    api.getCharacterAccess.mockResolvedValue({ canEdit: true, isMaster: false });
    api.atualizarPersonagem.mockImplementation(async (_id: string, char: Character) => char);

    renderSheet();
    await screen.findByRole("heading", { name: "Bram Ferroz" });

    fireEvent.click(screen.getByRole("button", { name: "Editar ficha completa" }));
    await screen.findByRole("heading", { name: "Editar ficha completa" });

    const maxHpField = screen.getByLabelText("Vida máxima");
    const maxMpField = screen.getByLabelText("Mana máxima");

    fireEvent.change(maxHpField, { target: { value: "320" } });
    fireEvent.change(maxMpField, { target: { value: "210" } });

    fireEvent.click(screen.getByRole("button", { name: "Salvar ficha" }));
    await waitFor(() => expect(api.atualizarPersonagem).toHaveBeenCalledWith(
      characterId,
      expect.objectContaining({
        hp: expect.objectContaining({ max: 320 }),
        mp: expect.objectContaining({ max: 210 }),
      }),
    ));
  });
});
