import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  canManageGlobalRaceCatalog,
  canManageGlobalClassCatalog,
  getCatalogoGlobalRacas,
  getCatalogoGlobalClasses,
  salvarCatalogoGlobalRacas,
  salvarCatalogoGlobalClasses,
} from "../../services/api";
import ClassCatalog from "./ClassCatalog";

vi.mock("../../services/api", () => ({
  canManageGlobalRaceCatalog: vi.fn(),
  canManageGlobalClassCatalog: vi.fn(),
  getCatalogoGlobalRacas: vi.fn(),
  getCatalogoGlobalClasses: vi.fn(),
  salvarCatalogoGlobalRacas: vi.fn(),
  salvarCatalogoGlobalClasses: vi.fn(),
}));

const warrior = {
  id: "guerreiro",
  nome: "Guerreiro",
  aliases: [],
  atributoBonus: {
    forca: 2,
    destreza: 0,
    constituicao: 0,
    inteligencia: 0,
    carisma: 0,
  },
  hpBonus: 10,
  mpBonus: 0,
  pericias: [],
  habilidades: [],
  usaMagia: false,
  magias: [],
};

const human = {
  id: "humano",
  nome: "Humano",
  aliases: [],
  descricao: "Versátil.",
  atributoBonus: {
    forca: 1,
    destreza: 1,
    constituicao: 1,
    inteligencia: 1,
    carisma: 1,
  },
  hpBonus: 0,
  mpBonus: 0,
  tracos: [],
};

describe("catálogo global de classes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCatalogoGlobalClasses).mockResolvedValue([warrior]);
    vi.mocked(canManageGlobalClassCatalog).mockResolvedValue(true);
    vi.mocked(salvarCatalogoGlobalClasses).mockImplementation(async (catalogo) => catalogo);
    vi.mocked(getCatalogoGlobalRacas).mockResolvedValue([human]);
    vi.mocked(canManageGlobalRaceCatalog).mockResolvedValue(true);
    vi.mocked(salvarCatalogoGlobalRacas).mockImplementation(async (catalogo) => catalogo);
  });

  it("edita bônus e adiciona habilidades com nível de desbloqueio", async () => {
    render(<ClassCatalog />);

    fireEvent.change(await screen.findByRole("spinbutton", { name: "Guerreiro - Força" }), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Nova habilidade" }), {
      target: { value: "Golpe preciso" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Nível de desbloqueio" }), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Descrição da nova habilidade" }), {
      target: { value: "Atinge um ponto vulnerável." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar habilidade" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar catálogo" }));

    await waitFor(() => {
      expect(salvarCatalogoGlobalClasses).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            nome: "Guerreiro",
            atributoBonus: expect.objectContaining({ forca: 4 }),
            habilidades: [
              expect.objectContaining({
                nome: "Golpe preciso",
                nivel: 3,
                descricao: "Atinge um ponto vulnerável.",
              }),
            ],
          }),
        ]),
      );
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Catálogo compartilhado atualizado.",
    );
  });

  it("exibe o catálogo em modo somente leitura sem a claim administrativa", async () => {
    vi.mocked(canManageGlobalClassCatalog).mockResolvedValue(false);

    render(<ClassCatalog />);

    expect(await screen.findByText("Catálogo somente leitura.")).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Guerreiro - Força" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Salvar catálogo" })).toBeDisabled();
    expect(screen.queryByRole("textbox", { name: "Nova classe" })).not.toBeInTheDocument();
  });

  it("preserva os rascunhos de classes e raças ao alternar as abas internas", async () => {
    render(<ClassCatalog />);

    const strength = await screen.findByRole("spinbutton", { name: "Guerreiro - Força" });
    fireEvent.change(strength, { target: { value: "4" } });

    fireEvent.click(screen.getByRole("tab", { name: "Raças" }));
    fireEvent.change(await screen.findByRole("spinbutton", { name: "Humano - Força" }), {
      target: { value: "3" },
    });

    fireEvent.click(screen.getByRole("tab", { name: "Classes e habilidades" }));
    expect(screen.getByRole("spinbutton", { name: "Guerreiro - Força" })).toHaveValue(4);
    fireEvent.click(screen.getByRole("tab", { name: "Raças" }));
    expect(screen.getByRole("spinbutton", { name: "Humano - Força" })).toHaveValue(3);
  });
});
