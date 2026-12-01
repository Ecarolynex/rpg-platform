import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Credits from "./Credits";

describe("Credits", () => {
  it("exibe Ygor em destaque inicialmente e alterna entre todos os heróis na plataforma", () => {
    render(<Credits />);

    expect(screen.getByRole("heading", { level: 2, name: "Ygor" })).toBeInTheDocument();
    expect(screen.getByText("Grão-Mestre • Mago")).toBeInTheDocument();
    expect(screen.getByText("Guardião deste universo.")).toBeInTheDocument();

    const nextButton = screen.getByRole("button", { name: "Próximo personagem" });
    const prevButton = screen.getByRole("button", { name: "Personagem anterior" });

    fireEvent.click(nextButton);
    expect(screen.getByRole("heading", { level: 2, name: "Geann" })).toBeInTheDocument();
    expect(screen.getByText("Desenvolvedor")).toBeInTheDocument();

    fireEvent.click(nextButton);
    expect(screen.getByRole("heading", { level: 2, name: "Yasmin" })).toBeInTheDocument();
    expect(screen.getByText("Desenvolvedora")).toBeInTheDocument();

    fireEvent.click(nextButton);
    expect(screen.getByRole("heading", { level: 2, name: "Bryan" })).toBeInTheDocument();
    expect(screen.getByText("Desenvolvedor")).toBeInTheDocument();

    fireEvent.click(nextButton);
    expect(screen.getByRole("heading", { level: 2, name: "Ygor" })).toBeInTheDocument();

    fireEvent.click(prevButton);
    expect(screen.getByRole("heading", { level: 2, name: "Bryan" })).toBeInTheDocument();
  });

  it("permite selecionar um personagem diretamente pelos seletores e exibe o rodapé de autoria", () => {
    render(<Credits />);

    fireEvent.click(screen.getByRole("tab", { name: "Selecionar Yasmin" }));
    expect(screen.getByRole("heading", { level: 2, name: "Yasmin" })).toBeInTheDocument();

    expect(screen.getByText("RPG PLATFORM")).toBeInTheDocument();
    expect(screen.getByText("by Ellen Carolyne")).toBeInTheDocument();
  });
});
