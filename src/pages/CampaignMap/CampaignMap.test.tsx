import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CampaignMap from "./CampaignMap";
import { supabase } from "../../services/supabase";
import { getCampaignAccess } from "../../services/api";

vi.mock("../../services/api", () => ({
  getCampaignAccess: vi.fn().mockResolvedValue({ isMaster: true }),
  enviarRetrato: vi.fn().mockResolvedValue("https://fake.url/avatar.png"),
  atualizarPersonagem: vi.fn().mockResolvedValue({}),
}));

vi.mock("../../services/bestiario", () => ({
  listarBestiario: vi.fn().mockResolvedValue([]),
}));

const mockCampanha = {
  id: "camp-123",
  nome: "Aventuras em Aldória",
  created_by: "user-mestre",
};

const mockMapas = [
  {
    id: "mapa-1",
    campanha_id: "camp-123",
    nome: "Vila de Valéria",
    descricao: null,
    imagem_path: "camp-123/mapa1.png",
    ativo: true,
  },
  {
    id: "mapa-2",
    campanha_id: "camp-123",
    nome: "Masmorra Profunda",
    descricao: null,
    imagem_path: "camp-123/mapa2.png",
    ativo: true,
  },
  {
    id: "mapa-3",
    campanha_id: "camp-123",
    nome: "Pico Congelado",
    descricao: null,
    imagem_path: "camp-123/mapa3.png",
    ativo: true,
  },
  {
    id: "mapa-4",
    campanha_id: "camp-123",
    nome: "Pântano Negro",
    descricao: null,
    imagem_path: "camp-123/mapa4.png",
    ativo: true,
  },
  {
    id: "mapa-5",
    campanha_id: "camp-123",
    nome: "Torre Arcana",
    descricao: null,
    imagem_path: "camp-123/mapa5.png",
    ativo: true,
  },
];

const mockMarcadores = [
  {
    id: "mark-1",
    mapa_id: "mapa-1",
    campanha_id: "camp-123",
    personagem_id: "char-1",
    criatura_id: null,
    criado_por: "user-1",
    tipo: "personagem",
    nome: "Galandor",
    pos_x: 20,
    pos_y: 30,
    visivel: true,
    descricao: null,
  },
];

let persistedMarkers = mockMarcadores.map((marker) => ({ ...marker }));
let currentUserId = "user-mestre";
let failNextMarkerUpdate = false;
let markerChangeHandler: ((payload: unknown) => void) | null = null;
let broadcastHandlers: Record<string, (payload: { payload: unknown }) => void> = {};
let mockBroadcastChannel: {
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
} | null = null;
let mockRealtimeChannel: {
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
} | null = null;

const mockPersonagens = [
  {
    id: "char-1",
    nome: "Galandor",
    campanha_id: "camp-123",
    user_id: "user-1",
    dados: {
      portraitUrl: "https://fake.url/galandor.png",
    },
  },
];

describe("CampaignMap - Múltiplos Mapas e Marcadores", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    persistedMarkers = mockMarcadores.map((marker) => ({ ...marker }));
    currentUserId = "user-mestre";
    failNextMarkerUpdate = false;
    markerChangeHandler = null;
    broadcastHandlers = {};
    mockBroadcastChannel = null;
    mockRealtimeChannel = null;
    vi.mocked(getCampaignAccess).mockResolvedValue({ isMaster: true, startingGold: 0 });

    vi.spyOn(supabase.auth, "getUser").mockImplementation(async () => ({
      data: { user: { id: currentUserId, email: "mestre@teste.com" } } as any,
      error: null,
    }));

    // O canal Realtime agora busca a sessão antes de assinar
    vi.spyOn(supabase.auth, "getSession").mockResolvedValue({
      data: { session: null },
      error: null,
    } as any);

    vi.spyOn(supabase.storage, "from").mockReturnValue({
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: "https://fake.storage/map.png" },
        error: null,
      }),
      upload: vi.fn().mockResolvedValue({ error: null }),
      remove: vi.fn().mockResolvedValue({ error: null }),
    } as any);

    vi.spyOn(supabase, "channel").mockImplementation((topic: string) => {
      const channel = {
        on: vi.fn(
          (
            event: string,
            filter: { table?: string; event?: string },
            callback: (payload: any) => void,
          ) => {
            if (event === "postgres_changes" && filter.table === "mapa_marcadores") {
              markerChangeHandler = callback;
            }
            if (event === "broadcast" && filter.event) {
              broadcastHandlers[filter.event] = callback;
            }
            return channel;
          },
        ),
        subscribe: vi.fn().mockReturnThis(),
        send: vi.fn().mockResolvedValue("ok"),
      };
      if (topic.startsWith("mapa-campanha-sync-")) {
        mockBroadcastChannel = channel;
      } else {
        mockRealtimeChannel = channel;
      }
      return channel as any;
    });

    vi.spyOn(supabase, "removeChannel").mockResolvedValue("ok" as any);

    vi.spyOn(supabase, "from").mockImplementation((table: string) => {
      if (table === "campanhas") {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve({ data: mockCampanha, error: null }),
            }),
          }),
        } as any;
      }
      if (table === "personagens") {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: mockPersonagens, error: null }),
            }),
          }),
        } as any;
      }
      if (table === "mapas") {
        return {
          select: () => {
            const query: any = {
              eq: () => query,
              order: () => query,
              then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
                Promise.resolve({ data: mockMapas, error: null }).then(resolve, reject),
            };
            return query;
          },
        } as any;
      }
      if (table === "mapa_marcadores") {
        return {
          select: () => {
            let mapaId = "";
            let somenteVisiveis = false;
            const query: any = {
              eq: (column: string, value: string | boolean) => {
                if (column === "mapa_id" && typeof value === "string") mapaId = value;
                if (column === "visivel") somenteVisiveis = value === true;
                return query;
              },
              order: () => query,
              then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
                Promise.resolve({
                  data: persistedMarkers.filter(
                    (marker) =>
                      marker.mapa_id === mapaId && (!somenteVisiveis || marker.visivel),
                  ),
                  error: null,
                }).then(resolve, reject),
            };
            return query;
          },
          update: (values: Partial<(typeof mockMarcadores)[number]>) => ({
            eq: (_column: string, markerId: string) => ({
              select: () => ({
                maybeSingle: async () => {
                  if (failNextMarkerUpdate) {
                    failNextMarkerUpdate = false;
                    return { data: null, error: new Error("Falha de conexão") };
                  }
                  const marker = persistedMarkers.find((item) => item.id === markerId);
                  if (!marker) return { data: null, error: null };
                  Object.assign(marker, values);
                  return { data: { id: markerId }, error: null };
                },
              }),
            }),
          }),
        } as any;
      }
      return {
        select: () => ({
          eq: () => Promise.resolve({ data: [], error: null }),
        }),
      } as any;
    });
  });

  function renderizar() {
    return render(
      <MemoryRouter initialEntries={["/campanha/camp-123/mapa"]}>
        <Routes>
          <Route path="/campanha/:id/mapa" element={<CampaignMap />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  async function prepararArraste(marcador: HTMLElement) {
    const mapa = document.querySelector(".campaign-map") as HTMLDivElement;
    vi.spyOn(mapa, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1000,
      bottom: 500,
      width: 1000,
      height: 500,
      toJSON: () => ({}),
    });
    Object.defineProperty(marcador, "setPointerCapture", { value: vi.fn() });
    fireEvent.pointerDown(marcador, { pointerId: 1, clientX: 200, clientY: 150 });
    fireEvent.pointerMove(marcador, { pointerId: 1, clientX: 400, clientY: 200 });
  }

  it("renderiza as abas de múltiplos mapas e os nomes configurados", async () => {
    renderizar();

    await waitFor(() => {
      expect(screen.getByText("🗺️ Vila de Valéria")).toBeInTheDocument();
      expect(screen.getByText("🗺️ Masmorra Profunda")).toBeInTheDocument();
    });
  });

  it("permite alternar entre mapas pelas abas", async () => {
    renderizar();

    await waitFor(() => {
      expect(screen.getByText("🗺️ Vila de Valéria")).toBeInTheDocument();
    });

    const abaMasmorra = screen.getByText("🗺️ Masmorra Profunda");
    fireEvent.click(abaMasmorra);

    await waitFor(() => {
      expect(abaMasmorra.getAttribute("aria-selected")).toBe("true");
    });
  });

  it("permite ativar a visualização de dois mapas lado a lado (split view)", async () => {
    renderizar();

    await waitFor(() => {
      expect(screen.getByText(/Visualizar 2 Mapas Lado a Lado/i)).toBeInTheDocument();
    });

    const botaoSplit = screen.getByText(/Visualizar 2 Mapas Lado a Lado/i);
    fireEvent.click(botaoSplit);

    await waitFor(() => {
      expect(screen.getByText(/Visualização Única/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Segundo mapa:/i)).toBeInTheDocument();
    });
  });

  it("permite ativar a visualização de três mapas simultâneos", async () => {
    renderizar();

    await waitFor(() => {
      expect(screen.getByText(/Visualizar 3 Mapas Simultâneos/i)).toBeInTheDocument();
    });

    const botaoSplit3 = screen.getByText(/Visualizar 3 Mapas Simultâneos/i);
    fireEvent.click(botaoSplit3);

    await waitFor(() => {
      expect(screen.getByLabelText(/Segundo mapa:/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Terceiro mapa:/i)).toBeInTheDocument();
    });
  });

  it("permite ativar a visualização de 5 mapas simultâneos na tela", async () => {
    renderizar();

    await waitFor(() => {
      expect(screen.getByText(/Visualizar 5 Mapas/i)).toBeInTheDocument();
    });

    const botaoSplit5 = screen.getByText(/Visualizar 5 Mapas/i);
    fireEvent.click(botaoSplit5);

    await waitFor(() => {
      expect(screen.getByLabelText(/Segundo mapa:/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Terceiro mapa:/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Quarto mapa:/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Quinto mapa:/i)).toBeInTheDocument();
    });
  });

  it("permite abrir o bloco de notas/descrição e ajustar o zoom da imagem", async () => {
    renderizar();

    await waitFor(() => {
      expect(screen.getAllByText(/Descrição & Anotações/i)[0]).toBeInTheDocument();
    });

    // Clica para abrir o bloco de notas do mapa
    const btnNotas = screen.getAllByText(/Descrição & Anotações/i)[0];
    fireEvent.click(btnNotas);

    await waitFor(() => {
      expect(screen.getByText(/Anotações & Detalhes de "Vila de Valéria"/i)).toBeInTheDocument();
    });

    // Clica no botão de zoom + da imagem
    const botoesAumentar = screen.getAllByTitle(/Aumentar imagem do mapa/i);
    fireEvent.click(botoesAumentar[0]);

    await waitFor(() => {
      expect(screen.getByText("115%")).toBeInTheDocument();
    });
  });

  it("exibe avatar circular com foto para jogadores nos marcadores e na lista", async () => {
    renderizar();

    await waitFor(() => {
      // Marcador no mapa
      const marcador = screen.getByTitle("Galandor");
      expect(marcador).toBeInTheDocument();
      // O marcador deve conter imagem com a URL do portrait
      const imgToken = marcador.querySelector("img");
      expect(imgToken).toHaveAttribute("src", "https://fake.url/galandor.png");
    });
  });

  it("sincroniza alterações externas durante o arraste sem duplicar marcadores", async () => {
    persistedMarkers.push({
      ...mockMarcadores[0],
      id: "mark-2",
      nome: "Guardião",
      pos_x: 50,
      pos_y: 40,
    });
    renderizar();

    const galandor = await screen.findByTitle("Galandor");
    const guardiao = await screen.findByTitle("Guardião");
    // O canal Realtime é criado de forma assíncrona: espera o handler ser registrado
    await waitFor(() => expect(markerChangeHandler).not.toBeNull());
    await prepararArraste(galandor);

    const markerRemoto = { ...persistedMarkers[1], pos_x: 70, pos_y: 60 };
    persistedMarkers[1] = markerRemoto;
    await act(async () => {
      markerChangeHandler?.({ eventType: "UPDATE", new: markerRemoto, old: persistedMarkers[1] });
    });

    await waitFor(() => {
      expect(guardiao).toHaveStyle({ left: "70%", top: "60%" });
      expect(galandor).toHaveStyle({ left: "40%", top: "40%" });
    });

    await act(async () => {
      markerChangeHandler?.({ eventType: "UPDATE", new: markerRemoto, old: markerRemoto });
    });
    expect(screen.getAllByTitle("Guardião")).toHaveLength(1);
    expect(mockRealtimeChannel?.subscribe).toHaveBeenCalled();

    fireEvent.pointerUp(galandor, { pointerId: 1, clientX: 400, clientY: 200 });
    await waitFor(() => {
      expect(persistedMarkers[0]).toMatchObject({ pos_x: 40, pos_y: 40 });
    });
  });

  it("persiste movimento autorizado do jogador e mantém a posição após remontagem", async () => {
    currentUserId = "user-1";
    vi.mocked(getCampaignAccess).mockResolvedValue({ isMaster: false, startingGold: 0 });
    const view = renderizar();

    const marcador = await screen.findByTitle("Galandor");
    expect(marcador).toHaveClass("movable");
    await prepararArraste(marcador);
    fireEvent.pointerUp(marcador, { pointerId: 1, clientX: 400, clientY: 200 });

    await waitFor(() => {
      expect(persistedMarkers[0]).toMatchObject({ pos_x: 40, pos_y: 40 });
    });
    view.unmount();
    renderizar();

    await waitFor(() => {
      expect(screen.getByTitle("Galandor")).toHaveStyle({ left: "40%", top: "40%" });
    });
  });

  it("reverte a posição otimista e mostra erro quando a gravação falha", async () => {
    failNextMarkerUpdate = true;
    renderizar();
    const marcador = await screen.findByTitle("Galandor");
    await prepararArraste(marcador);
    fireEvent.pointerUp(marcador, { pointerId: 1, clientX: 400, clientY: 200 });

    await waitFor(() => {
      expect(marcador).toHaveStyle({ left: "20%", top: "30%" });
      expect(screen.getByText("Falha de conexão")).toBeInTheDocument();
    });
    expect(persistedMarkers[0]).toMatchObject({ pos_x: 20, pos_y: 30 });
  });

  it("remove a assinatura Realtime ao desmontar a página", async () => {
    const view = renderizar();
    await screen.findByTitle("Galandor");
    // Garante que o canal assíncrono já foi criado antes de desmontar
    await waitFor(() => expect(mockRealtimeChannel?.subscribe).toHaveBeenCalled());
    view.unmount();

    expect(supabase.removeChannel).toHaveBeenCalled();
  });

  it("informa quando o canal Realtime não consegue conectar", async () => {
    renderizar();
    await screen.findByTitle("Galandor");
    await waitFor(() => expect(mockRealtimeChannel?.subscribe).toHaveBeenCalled());

    const statusHandler = mockRealtimeChannel?.subscribe.mock.calls[0]?.[0] as
      | ((status: string) => void)
      | undefined;
    expect(statusHandler).toBeDefined();
    act(() => statusHandler?.("CHANNEL_ERROR"));

    expect(
      await screen.findByText(/publicação Realtime do Supabase/i),
    ).toBeInTheDocument();

    act(() => statusHandler?.("SUBSCRIBED"));
    await waitFor(() => {
      expect(screen.queryByText(/publicação Realtime do Supabase/i)).not.toBeInTheDocument();
    });
  });

  it("envia e aplica movimento de marcador imediatamente via Broadcast sem recarregar a página", async () => {
    renderizar();

    const galandor = await screen.findByTitle("Galandor");
    await waitFor(() => expect(broadcastHandlers["marker-moved"]).toBeDefined());

    // Simula outro jogador movendo o marcador remotamente via Broadcast
    act(() => {
      broadcastHandlers["marker-moved"]?.({
        payload: { mapaId: "mapa-1", markerId: "mark-1", pos_x: 65, pos_y: 75 },
      });
    });

    await waitFor(() => {
      expect(galandor).toHaveStyle({ left: "65%", top: "75%" });
    });

    // Ao arrastar localmente, envia Broadcast para os demais jogadores
    await prepararArraste(galandor);
    fireEvent.pointerUp(galandor, { pointerId: 1, clientX: 400, clientY: 200 });

    await waitFor(() => {
      expect(mockBroadcastChannel?.send).toHaveBeenCalledWith({
        type: "broadcast",
        event: "marker-moved",
        payload: { mapaId: "mapa-1", markerId: "mark-1", pos_x: 40, pos_y: 40 },
      });
    });
  });
});