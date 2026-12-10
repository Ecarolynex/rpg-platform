import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, MouseEvent, PointerEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../../services/supabase";
import { getCampaignAccess, enviarRetrato, getCharacterById, atualizarPersonagem } from "../../services/api";
import { listarBestiario } from "../../services/bestiario";
import type { Criatura } from "../../services/bestiario";
import "./CampaignMap.css";

type Campaign = { id: string; nome: string; created_by: string };

export type MapData = {
  id: string;
  campanha_id: string;
  nome: string;
  descricao: string | null;
  imagem_path: string;
  ativo: boolean;
};

export type MarkerType =
  | "boss"
  | "inimigo"
  | "personagem"
  | "local"
  | "tesouro"
  | "portal"
  | "secreto";

export type Marker = {
  id: string;
  mapa_id: string;
  campanha_id: string;
  personagem_id: string | null;
  criatura_id: string | null;
  criado_por: string;
  tipo: MarkerType;
  nome: string;
  pos_x: number;
  pos_y: number;
  visivel: boolean;
  descricao: string | null;
};

export type Character = {
  id: string;
  nome: string;
  campanha_id: string | null;
  user_id: string;
  portraitUrl?: string;
};

// O que o Mestre ou Jogador "segurou" para colocar no mapa com o próximo clique.
type Armado =
  | { kind: "personagem"; personagem: Character }
  | { kind: "criatura"; criatura: Criatura }
  | { kind: "livre" };

type AbaPainel = "jogadores" | "bestiario" | "marcadores" | "gerenciarMapas";

const LIVRE_OPTIONS: { type: MarkerType; label: string }[] = [
  { type: "local", label: "Local" },
  { type: "tesouro", label: "Tesouro" },
  { type: "portal", label: "Portal" },
  { type: "secreto", label: "Segredo" },
];

const TIPO_LABEL: Record<MarkerType, string> = {
  boss: "Chefe",
  inimigo: "Inimigo",
  personagem: "Aventureiro",
  local: "Local",
  tesouro: "Tesouro",
  portal: "Portal",
  secreto: "Segredo",
};

// Ícone de cada tipo de marcador livre (peças de criatura/personagem usam foto ou inicial)
const ICONE_TIPO: Partial<Record<MarkerType, string>> = {
  local: "📍",
  tesouro: "💰",
  portal: "🌀",
  secreto: "❓",
};

const DRAG_THRESHOLD_PX = 4;

function inicial(nome: string) {
  return nome.trim().charAt(0).toUpperCase() || "?";
}

function erroMensagem(error: unknown, padrao: string) {
  return error instanceof Error && error.message ? error.message : padrao;
}

// Foto dentro do aro; sem foto (ou se falhar), mostra o ícone do tipo ou a inicial.
function TokenFace({
  nome,
  imagemUrl,
  icone,
}: {
  nome: string;
  imagemUrl?: string | null;
  icone?: string;
}) {
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    setFalhou(false);
  }, [imagemUrl]);

  if (imagemUrl && !falhou) {
    return (
      <img
        src={imagemUrl}
        alt=""
        draggable={false}
        loading="lazy"
        onError={() => setFalhou(true)}
      />
    );
  }
  return <>{icone ?? inicial(nome)}</>;
}

export default function CampaignMap() {
  const { id: campanhaId } = useParams<{ id: string }>();

  // Refs de arrasto e ponteiro
  const mapRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragRef = useRef<{
    mapaId: string;
    id: string;
    moved: boolean;
    startX: number;
    startY: number;
  } | null>(null);

  const inputNovoMapaRef = useRef<HTMLInputElement>(null);
  const inputAvatarRef = useRef<HTMLInputElement>(null);

  const [userId, setUserId] = useState("");
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [isMaster, setIsMaster] = useState(false);

  // Lista de mapas cadastrados
  const [mapas, setMapas] = useState<MapData[]>([]);
  const mapasRef = useRef(mapas);
  useEffect(() => {
    mapasRef.current = mapas;
  }, [mapas]);
  const [mapaAtivoId, setMapaAtivoId] = useState<string>("");
  const [mapaSecundarioId, setMapaSecundarioId] = useState<string>("");
  const [mapaTerciarioId, setMapaTerciarioId] = useState<string>("");
  const [mapaQuartoId, setMapaQuartoId] = useState<string>("");
  const [mapaQuintoId, setMapaQuintoId] = useState<string>("");
  const [splitView, setSplitView] = useState(false);
  const [splitCount, setSplitCount] = useState<2 | 3 | 4 | 5>(2);

  // Cache de URLs assinadas dos mapas: mapaId -> url
  const [mapUrls, setMapUrls] = useState<Record<string, string>>({});
  const mapUrlsRef = useRef(mapUrls);
  useEffect(() => {
    mapUrlsRef.current = mapUrls;
  }, [mapUrls]);
  const recargaMarcadoresRef = useRef<Record<string, number>>({});
  const broadcastChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const isMasterRef = useRef(isMaster);
  useEffect(() => {
    isMasterRef.current = isMaster;
  }, [isMaster]);
  const [realtimeAtivo, setRealtimeAtivo] = useState(false);

  // Níveis de zoom da imagem de cada mapa: mapaId -> número (0.5 a 3.0, padrão 1)
  const [zoomPorMapa, setZoomPorMapa] = useState<Record<string, number>>({});

  // Bloco de anotações / comentários de cada mapa (salvo localmente e editável pelo mestre)
  const [notasPorMapa, setNotasPorMapa] = useState<Record<string, string>>(() => {
    try {
      const salvo = localStorage.getItem("rpg_map_notes");
      return salvo ? JSON.parse(salvo) : {};
    } catch {
      return {};
    }
  });

  // Controle de exibição do bloco de notas para cada mapa
  const [mapasComNotasAbertas, setMapasComNotasAbertas] = useState<Record<string, boolean>>({});

  // Edição em andamento de descrição/nota no painel
  const [editandoNotaMapaId, setEditandoNotaMapaId] = useState<string | null>(null);
  const [rascunhoNotaMapa, setRascunhoNotaMapa] = useState<string>("");
  const [rascunhoDescricaoMapa, setRascunhoDescricaoMapa] = useState<string>("");

  function salvarNotasMapa(mapaId: string, texto: string) {
    setNotasPorMapa((prev) => {
      const novo = { ...prev, [mapaId]: texto };
      try {
        localStorage.setItem("rpg_map_notes", JSON.stringify(novo));
      } catch {
        // ignora se localStorage não disponível
      }
      return novo;
    });
  }

  function alterarZoomImagemMapa(mapaId: string, delta: number) {
    setZoomPorMapa((prev) => {
      const atual = prev[mapaId] ?? 1;
      const novo = Math.max(0.5, Math.min(3.5, Number((atual + delta).toFixed(2))));
      return { ...prev, [mapaId]: novo };
    });
  }

  function redefinirZoomImagemMapa(mapaId: string) {
    setZoomPorMapa((prev) => ({ ...prev, [mapaId]: 1 }));
  }

  // Escala global e por marcador dos marcadores: padrão 1 (34px), pode ser 0.75x, 1x, 1.25x, 1.5x, 2x
  const [escalaGlobal, setEscalaGlobal] = useState<number>(1);
  const [escalasPorMarcador, setEscalasPorMarcador] = useState<Record<string, number>>(() => {
    try {
      const salvo = localStorage.getItem("rpg_map_marker_scales");
      return salvo ? JSON.parse(salvo) : {};
    } catch {
      return {};
    }
  });

  function alterarTamanhoMarcador(markerId: string, fator: number) {
    setEscalasPorMarcador((prev) => {
      const novo = { ...prev, [markerId]: fator };
      try {
        localStorage.setItem("rpg_map_marker_scales", JSON.stringify(novo));
      } catch {
        // ignora se localStorage não disponível
      }
      return novo;
    });
  }

  // Marcadores de todos os mapas abertos ou conhecidos: mapaId -> Marker[]
  const [marcadoresPorMapa, setMarcadoresPorMapa] = useState<Record<string, Marker[]>>({});

  const [personagens, setPersonagens] = useState<Character[]>([]);
  const [criaturas, setCriaturas] = useState<Criatura[]>([]);

  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");

  const [aba, setAba] = useState<AbaPainel>("jogadores");
  const [armado, setArmado] = useState<Armado | null>(null);
  const [selecionado, setSelecionado] = useState<{ mapaId: string; marker: Marker } | null>(null);

  // Posições temporárias de arraste: `${mapaId}:${markerId}` -> { x, y }
  const [posLocal, setPosLocal] = useState<Record<string, { x: number; y: number }>>({});

  // Criação de marcador livre
  const [livreTipo, setLivreTipo] = useState<MarkerType>("local");
  const [livreNome, setLivreNome] = useState("");
  const [livreDescricao, setLivreDescricao] = useState("");

  // Criação / Upload de novo mapa com nome personalizado
  const [novoMapaNome, setNovoMapaNome] = useState("");
  const [renomeandoMapaId, setRenomeandoMapaId] = useState<string | null>(null);
  const [nomeEmEdicao, setNomeEmEdicao] = useState("");

  // Upload de avatar de personagem
  const [personagemParaFoto, setPersonagemParaFoto] = useState<Character | null>(null);

  const meuPersonagem = useMemo(
    () => personagens.find((p) => p.user_id === userId) ?? null,
    [personagens, userId],
  );

  // Mapas exibidos na tela
  const mapaPrimario = useMemo(
    () => mapas.find((m) => m.id === mapaAtivoId) ?? (mapas[0] || null),
    [mapas, mapaAtivoId],
  );

  const mapaSecundario = useMemo(() => {
    if (!splitView) return null;
    return mapas.find((m) => m.id === mapaSecundarioId && m.id !== mapaPrimario?.id) ?? null;
  }, [mapas, splitView, mapaSecundarioId, mapaPrimario]);

  const mapaTerciario = useMemo(() => {
    if (!splitView || splitCount < 3) return null;
    return (
      mapas.find(
        (m) =>
          m.id === mapaTerciarioId &&
          m.id !== mapaPrimario?.id &&
          m.id !== mapaSecundario?.id,
      ) ?? null
    );
  }, [mapas, splitView, splitCount, mapaTerciarioId, mapaPrimario, mapaSecundario]);

  const mapaQuarto = useMemo(() => {
    if (!splitView || splitCount < 4) return null;
    return (
      mapas.find(
        (m) =>
          m.id === mapaQuartoId &&
          m.id !== mapaPrimario?.id &&
          m.id !== mapaSecundario?.id &&
          m.id !== mapaTerciario?.id,
      ) ?? null
    );
  }, [mapas, splitView, splitCount, mapaQuartoId, mapaPrimario, mapaSecundario, mapaTerciario]);

  const mapaQuinto = useMemo(() => {
    if (!splitView || splitCount < 5) return null;
    return (
      mapas.find(
        (m) =>
          m.id === mapaQuintoId &&
          m.id !== mapaPrimario?.id &&
          m.id !== mapaSecundario?.id &&
          m.id !== mapaTerciario?.id &&
          m.id !== mapaQuarto?.id,
      ) ?? null
    );
  }, [mapas, splitView, splitCount, mapaQuintoId, mapaPrimario, mapaSecundario, mapaTerciario, mapaQuarto]);

  // Acesso rápido à criatura de cada peça
  const criaturaPorId = useMemo(() => {
    const map = new Map<string, Criatura>();
    criaturas.forEach((c) => map.set(c.id, c));
    return map;
  }, [criaturas]);

  // Acesso rápido ao personagem de cada peça
  const personagemPorId = useMemo(() => {
    const map = new Map<string, Character>();
    personagens.forEach((p) => map.set(p.id, p));
    return map;
  }, [personagens]);

  function imagemDoMarcador(marker: Marker): string | null {
    if (marker.criatura_id) {
      return criaturaPorId.get(marker.criatura_id)?.imagem_url ?? null;
    }
    if (marker.personagem_id) {
      return personagemPorId.get(marker.personagem_id)?.portraitUrl ?? null;
    }
    return null;
  }

  function avisar(texto: string) {
    setMensagem(texto);
    setErro("");
  }

  // Obter signed URL para um mapa se ainda não tiver em cache
  const obterSignedUrl = useCallback(async (caminho: string): Promise<string> => {
    const { data: signed, error } = await supabase.storage
      .from("mapas-campanha")
      .createSignedUrl(caminho, 3600);
    if (error) throw error;
    return signed.signedUrl;
  }, []);

  const recarregarMarcadores = useCallback(
    async (mapaId: string, mestre: boolean) => {
      const requestId = (recargaMarcadoresRef.current[mapaId] ?? 0) + 1;
      recargaMarcadoresRef.current[mapaId] = requestId;
      let query = supabase
        .from("mapa_marcadores")
        .select("*")
        .eq("mapa_id", mapaId)
        .order("criado_em", { ascending: true });
      if (!mestre) query = query.eq("visivel", true);
      const { data, error } = await query;
      if (recargaMarcadoresRef.current[mapaId] !== requestId) return;
      if (error) throw error;
      setMarcadoresPorMapa((prev) => ({
        ...prev,
        [mapaId]: (data ?? []) as Marker[],
      }));
    },
    [],
  );

  // Carregar personagens da campanha com dados completos para extrair portraitUrl
  const recarregarPersonagens = useCallback(async (campId: string) => {
    const { data, error } = await supabase
      .from("personagens")
      .select("id, nome, campanha_id, user_id, dados")
      .eq("campanha_id", campId)
      .order("nome", { ascending: true });
    if (error) throw error;

    const lista: Character[] = (data ?? []).map((row: any) => {
      let portraitUrl: string | undefined;
      if (row.dados && typeof row.dados === "object") {
        if (typeof row.dados.portraitUrl === "string" && row.dados.portraitUrl) {
          portraitUrl = row.dados.portraitUrl;
        } else if (typeof row.dados.imagemUrl === "string" && row.dados.imagemUrl) {
          portraitUrl = row.dados.imagemUrl;
        }
      }
      return {
        id: row.id,
        nome: row.nome,
        campanha_id: row.campanha_id,
        user_id: row.user_id,
        portraitUrl,
      };
    });
    setPersonagens(lista);
  }, []);

  /* ---------- Carregamento inicial ---------- */
  useEffect(() => {
    if (!campanhaId) return;

    async function carregar() {
      setLoading(true);
      setErro("");
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error("Usuário não autenticado.");
        setUserId(user.id);

        const { data: campanhaData, error: campanhaError } = await supabase
          .from("campanhas")
          .select("id, nome, created_by")
          .eq("id", campanhaId)
          .single();
        if (campanhaError) throw campanhaError;
        setCampaign(campanhaData);

        const { isMaster: mestre } = await getCampaignAccess(campanhaId!);
        setIsMaster(mestre);

        await recarregarPersonagens(campanhaId!);

        // Criaturas do Bestiário
        setCriaturas(await listarBestiario(campanhaId!).catch(() => []));

        // Todos os mapas da campanha
        let mapasQuery = supabase
          .from("mapas")
          .select("id, campanha_id, nome, descricao, imagem_path, ativo")
          .eq("campanha_id", campanhaId)
          .order("criado_em", { ascending: true });

        // Jogador só vê mapas ativos se mestre mantiver ativo=true
        if (!mestre) {
          mapasQuery = mapasQuery.eq("ativo", true);
        }

        const { data: mapasData, error: mapasError } = await mapasQuery;
        if (mapasError) throw mapasError;

        const mapasCarregados = (mapasData ?? []) as MapData[];
        setMapas(mapasCarregados);

        if (mapasCarregados.length > 0) {
          const primeiro = mapasCarregados[0];
          setMapaAtivoId(primeiro.id);
          if (mapasCarregados.length > 1) {
            setMapaSecundarioId(mapasCarregados[1].id);
          }

          // Carregar marcadores e URLs de todos os mapas
          for (const m of mapasCarregados) {
            void recarregarMarcadores(m.id, mestre).catch((error) => {
              setErro(erroMensagem(error, "Não foi possível carregar os marcadores."));
            });
            void obterSignedUrl(m.imagem_path)
              .then((url) => {
                setMapUrls((prev) => ({ ...prev, [m.id]: url }));
              })
              .catch(() => undefined);
          }
        }
      } catch (error) {
        console.error("Erro ao carregar mapa:", error);
        setErro(erroMensagem(error, "Não foi possível carregar os mapas da campanha."));
      } finally {
        setLoading(false);
      }
    }

    void carregar();
  }, [campanhaId, recarregarMarcadores, recarregarPersonagens, obterSignedUrl]);

  function notificarSincronizacao(event: string, payload: Record<string, unknown>) {
    const canal = broadcastChannelRef.current;
    if (!canal || typeof canal.send !== "function") return;
    void canal
      .send({
        type: "broadcast",
        event,
        payload,
      })
      .catch(() => undefined);
  }

  const recarregarMapas = useCallback(
    async (mestre: boolean) => {
      if (!campanhaId) return;
      let query = supabase
        .from("mapas")
        .select("id, campanha_id, nome, descricao, imagem_path, ativo")
        .eq("campanha_id", campanhaId)
        .order("criado_em", { ascending: true });
      if (!mestre) query = query.eq("ativo", true);
      const { data } = await query;
      if (!data) return;
      const novos = data as MapData[];
      setMapas(novos);
      for (const m of novos) {
        if (!mapUrlsRef.current[m.id]) {
          void obterSignedUrl(m.imagem_path)
            .then((url) => setMapUrls((prev) => ({ ...prev, [m.id]: url })))
            .catch(() => undefined);
        }
      }
    },
    [campanhaId, obterSignedUrl],
  );

  /* ---------- Tempo real: Broadcast instantâneo + postgres_changes ---------- */
  useEffect(() => {
    if (!campanhaId) return;

    let active = true;
    let canalPostgres: ReturnType<typeof supabase.channel> | null = null;
    let canalBroadcast: ReturnType<typeof supabase.channel> | null = null;
    const erroConexaoRealtime =
      "A sincronização em tempo real falhou. Verifique a conexão e se mapa_marcadores está habilitada na publicação Realtime do Supabase.";

    function aplicarMovimentoRemoto(
      mapaId: string,
      markerId: string,
      posX: number,
      posY: number,
    ) {
      let encontrou = false;
      setMarcadoresPorMapa((prev) => {
        const lista = prev[mapaId];
        if (!lista) return prev;
        const idx = lista.findIndex((m) => m.id === markerId);
        if (idx === -1) return prev;
        encontrou = true;
        const atualizada = [...lista];
        atualizada[idx] = { ...atualizada[idx], pos_x: posX, pos_y: posY };
        return { ...prev, [mapaId]: atualizada };
      });
      setSelecionado((prev) =>
        prev && prev.mapaId === mapaId && prev.marker.id === markerId
          ? { ...prev, marker: { ...prev.marker, pos_x: posX, pos_y: posY } }
          : prev,
      );
      if (!encontrou) {
        void recarregarMarcadores(mapaId, isMasterRef.current).catch(() => undefined);
      }
    }

    async function conectar() {
      // Garante que o WebSocket use o token do usuário (e não o anon) antes de assinar
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.access_token) {
          supabase.realtime.setAuth(session.access_token);
        }
      } catch {
        // segue sem forçar o token; o supabase-js tenta aplicar sozinho
      }
      if (!active) return;

      canalBroadcast = supabase
        .channel(`mapa-campanha-sync-${campanhaId}`, {
          config: { broadcast: { self: false } },
        })
        .on("broadcast", { event: "marker-moved" }, ({ payload }) => {
          const data = payload as {
            mapaId?: string;
            markerId?: string;
            pos_x?: number;
            pos_y?: number;
          };
          if (
            data?.mapaId &&
            data?.markerId &&
            typeof data.pos_x === "number" &&
            typeof data.pos_y === "number"
          ) {
            aplicarMovimentoRemoto(data.mapaId, data.markerId, data.pos_x, data.pos_y);
          }
        })
        .on("broadcast", { event: "markers-changed" }, ({ payload }) => {
          const data = payload as { mapaId?: string };
          if (data?.mapaId) {
            void recarregarMarcadores(data.mapaId, isMasterRef.current).catch(() => undefined);
          }
        })
        .on("broadcast", { event: "maps-changed" }, () => {
          void recarregarMapas(isMasterRef.current).catch(() => undefined);
        })
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            setRealtimeAtivo(true);
            setErro((atual) => (atual === erroConexaoRealtime ? "" : atual));
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            setRealtimeAtivo(false);
          }
        });

      broadcastChannelRef.current = canalBroadcast;

      canalPostgres = supabase
        // Nome único: evita reaproveitar um canal antigo quando o efeito recria (isMaster, StrictMode)
        .channel(`mapa-campanha-${campanhaId}-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "mapa_marcadores",
            filter: `campanha_id=eq.${campanhaId}`,
          },
          (payload) => {
            const novo = payload.new as Partial<Marker> | undefined;
            const antigo = payload.old as Partial<Marker> | undefined;
            const mapaId = novo?.mapa_id || antigo?.mapa_id;

            if (
              payload.eventType === "UPDATE" &&
              mapaId &&
              novo?.id &&
              typeof novo.pos_x === "number" &&
              typeof novo.pos_y === "number" &&
              (isMaster || novo.visivel)
            ) {
              aplicarMovimentoRemoto(mapaId, novo.id, novo.pos_x, novo.pos_y);
              return;
            }

            if (mapaId) {
              void recarregarMarcadores(mapaId, isMaster).catch((error) => {
                setErro(erroMensagem(error, "Não foi possível sincronizar os marcadores."));
              });
            } else {
              mapasRef.current.forEach((m) =>
                void recarregarMarcadores(m.id, isMaster).catch((error) => {
                  setErro(erroMensagem(error, "Não foi possível sincronizar os marcadores."));
                }),
              );
            }
            void listarBestiario(campanhaId!).then(setCriaturas).catch(() => undefined);
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "mapas",
            filter: `campanha_id=eq.${campanhaId}`,
          },
          async () => {
            await recarregarMapas(isMaster);
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            setRealtimeAtivo(true);
            setErro((atual) => (atual === erroConexaoRealtime ? "" : atual));
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            setErro(erroConexaoRealtime);
          }
        });
    }

    void conectar();

    const sincronizarAoFocar = () => {
      if (document.visibilityState === "hidden") return;
      mapasRef.current.forEach((m) => {
        void recarregarMarcadores(m.id, isMasterRef.current).catch(() => undefined);
      });
    };
    window.addEventListener("focus", sincronizarAoFocar);
    document.addEventListener("visibilitychange", sincronizarAoFocar);

    return () => {
      active = false;
      setRealtimeAtivo(false);
      window.removeEventListener("focus", sincronizarAoFocar);
      document.removeEventListener("visibilitychange", sincronizarAoFocar);
      if (broadcastChannelRef.current === canalBroadcast) {
        broadcastChannelRef.current = null;
      }
      if (canalBroadcast) void supabase.removeChannel(canalBroadcast);
      if (canalPostgres) void supabase.removeChannel(canalPostgres);
    };
  }, [campanhaId, isMaster, recarregarMapas, recarregarMarcadores]);

  // Fallback de segurança caso o WebSocket esteja desconectado (ex.: rede móvel instável)
  useEffect(() => {
    if (!campanhaId || realtimeAtivo) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      mapasRef.current.forEach((m) => {
        void recarregarMarcadores(m.id, isMasterRef.current).catch(() => undefined);
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [campanhaId, realtimeAtivo, recarregarMarcadores]);

  /* ---------- Utilidades de Posicionamento e Arraste ---------- */
  function posicaoDoPonteiro(mapaId: string, clientX: number, clientY: number) {
    const el = mapRefs.current[mapaId];
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  }

  function podeMover(marker: Marker) {
    if (isMaster) return true;
    return (
      marker.tipo === "personagem" &&
      !!meuPersonagem &&
      marker.personagem_id === meuPersonagem.id
    );
  }

  /* ---------- Upload e Gerenciamento de Mapas ---------- */
  async function handleEnviarNovoMapa(event: ChangeEvent<HTMLInputElement>) {
    const arquivo = event.target.files?.[0];
    event.target.value = "";
    if (!arquivo || !campanhaId || !userId || !isMaster) return;

    if (!/^image\/(png|jpeg|webp)$/.test(arquivo.type)) {
      setErro("Use uma imagem PNG, JPG ou WEBP.");
      return;
    }
    if (arquivo.size > 15 * 1024 * 1024) {
      setErro("A imagem do mapa deve ter no máximo 15 MB.");
      return;
    }

    setSalvando(true);
    setErro("");
    try {
      const extensao = arquivo.name.split(".").pop()?.toLowerCase() || "jpg";
      const caminho = `${campanhaId}/${crypto.randomUUID()}.${extensao}`;

      const { error: uploadError } = await supabase.storage
        .from("mapas-campanha")
        .upload(caminho, arquivo, { cacheControl: "3600", upsert: false });
      if (uploadError) throw uploadError;

      const nomeFinal =
        novoMapaNome.trim() ||
        arquivo.name.replace(/\.[^/.]+$/, "") ||
        `Mapa ${mapas.length + 1}`;

      const { data: novoMapa, error: mapaError } = await supabase
        .from("mapas")
        .insert({
          campanha_id: campanhaId,
          nome: nomeFinal,
          descricao: null,
          imagem_path: caminho,
          ativo: true,
          criado_por: userId,
        })
        .select()
        .single();

      if (mapaError) {
        await supabase.storage.from("mapas-campanha").remove([caminho]);
        throw mapaError;
      }

      const signedUrl = await obterSignedUrl(caminho);
      setMapUrls((prev) => ({ ...prev, [novoMapa.id]: signedUrl }));
      setMapas((prev) => [...prev, novoMapa as MapData]);
      setMapaAtivoId(novoMapa.id);
      setMarcadoresPorMapa((prev) => ({ ...prev, [novoMapa.id]: [] }));
      setNovoMapaNome("");
      notificarSincronizacao("maps-changed", {});
      avisar(`Mapa "${novoMapa.nome}" adicionado com sucesso!`);
    } catch (error) {
      console.error("Erro ao enviar mapa:", error);
      setErro(erroMensagem(error, "Não foi possível enviar o mapa."));
    } finally {
      setSalvando(false);
    }
  }

  async function handleSalvarNomeMapa(mapaId: string) {
    if (!nomeEmEdicao.trim() || !isMaster) {
      setRenomeandoMapaId(null);
      return;
    }
    setSalvando(true);
    try {
      const { error } = await supabase
        .from("mapas")
        .update({ nome: nomeEmEdicao.trim() })
        .eq("id", mapaId);
      if (error) throw error;
      setMapas((prev) =>
        prev.map((m) => (m.id === mapaId ? { ...m, nome: nomeEmEdicao.trim() } : m)),
      );
      notificarSincronizacao("maps-changed", {});
      avisar("Nome do mapa atualizado.");
    } catch (error) {
      setErro(erroMensagem(error, "Erro ao renomear o mapa."));
    } finally {
      setSalvando(false);
      setRenomeandoMapaId(null);
    }
  }

  async function handleAlternarAtivoMapa(mapaId: string, statusAtual: boolean) {
    if (!isMaster) return;
    try {
      const { error } = await supabase
        .from("mapas")
        .update({ ativo: !statusAtual })
        .eq("id", mapaId);
      if (error) throw error;
      setMapas((prev) =>
        prev.map((m) => (m.id === mapaId ? { ...m, ativo: !statusAtual } : m)),
      );
      notificarSincronizacao("maps-changed", {});
      avisar(!statusAtual ? "Mapa visível aos jogadores." : "Mapa oculto dos jogadores.");
    } catch (error) {
      setErro(erroMensagem(error, "Erro ao alterar visibilidade do mapa."));
    }
  }

  async function handleExcluirMapa(mapaId: string, nomeMapa: string) {
    if (!isMaster) return;
    if (
      !window.confirm(
        `Tem certeza que deseja excluir o mapa "${nomeMapa}"? Todos os marcadores vinculados a ele serão removidos.`,
      )
    ) {
      return;
    }

    setSalvando(true);
    try {
      // 1. Deletar marcadores do mapa
      await supabase.from("mapa_marcadores").delete().eq("mapa_id", mapaId);

      // 2. Deletar registro do mapa
      const mapaAlvo = mapas.find((m) => m.id === mapaId);
      const { error } = await supabase.from("mapas").delete().eq("id", mapaId);
      if (error) throw error;

      // 3. Remover imagem do storage (opcional, se falhar não trava)
      if (mapaAlvo?.imagem_path) {
        await supabase.storage.from("mapas-campanha").remove([mapaAlvo.imagem_path]).catch(() => null);
      }

      const restantes = mapas.filter((m) => m.id !== mapaId);
      setMapas(restantes);
      notificarSincronizacao("maps-changed", {});
      if (mapaAtivoId === mapaId) {
        setMapaAtivoId(restantes[0]?.id || "");
      }
      if (mapaSecundarioId === mapaId) {
        setMapaSecundarioId(restantes.find((m) => m.id !== restantes[0]?.id)?.id || "");
      }
      if (mapaTerciarioId === mapaId) {
        setMapaTerciarioId(
          restantes.find(
            (m) => m.id !== restantes[0]?.id && m.id !== mapaSecundarioId,
          )?.id || "",
        );
      }
      if (mapaQuartoId === mapaId) {
        setMapaQuartoId(
          restantes.find(
            (m) =>
              m.id !== restantes[0]?.id &&
              m.id !== mapaSecundarioId &&
              m.id !== mapaTerciarioId,
          )?.id || "",
        );
      }
      if (mapaQuintoId === mapaId) {
        setMapaQuintoId(
          restantes.find(
            (m) =>
              m.id !== restantes[0]?.id &&
              m.id !== mapaSecundarioId &&
              m.id !== mapaTerciarioId &&
              m.id !== mapaQuartoId,
          )?.id || "",
        );
      }
      avisar(`Mapa "${nomeMapa}" excluído.`);
    } catch (error) {
      setErro(erroMensagem(error, "Não foi possível excluir o mapa."));
    } finally {
      setSalvando(false);
    }
  }

  async function handleSalvarDescricaoENotaMapa(mapaId: string) {
    setSalvando(true);
    try {
      const descLimpa = rascunhoDescricaoMapa.trim() || null;
      if (isMaster) {
        const { error } = await supabase
          .from("mapas")
          .update({ descricao: descLimpa })
          .eq("id", mapaId);
        if (error) throw error;
        setMapas((prev) =>
          prev.map((m) => (m.id === mapaId ? { ...m, descricao: descLimpa } : m)),
        );
        notificarSincronizacao("maps-changed", {});
      }
      salvarNotasMapa(mapaId, rascunhoNotaMapa.trim());
      setEditandoNotaMapaId(null);
      avisar("Descrição e anotações do mapa salvas com sucesso!");
    } catch (error) {
      setErro(erroMensagem(error, "Erro ao salvar descrição/anotações do mapa."));
    } finally {
      setSalvando(false);
    }
  }

  /* ---------- Upload / Troca de Avatar do Personagem ---------- */
  async function handleEnviarAvatar(event: ChangeEvent<HTMLInputElement>) {
    const arquivo = event.target.files?.[0];
    event.target.value = "";
    if (!arquivo || !personagemParaFoto) return;

    if (!arquivo.type.startsWith("image/")) {
      setErro("Selecione um arquivo de imagem válido (PNG, JPG, WEBP).");
      return;
    }

    setSalvando(true);
    setErro("");
    try {
      avisar("Enviando foto do avatar...");
      const fotoUrl = await enviarRetrato(arquivo);

      // Obter personagem completo e atualizar retrato
      const charCompleto = await getCharacterById(personagemParaFoto.id);
      if (charCompleto) {
        await atualizarPersonagem(personagemParaFoto.id, {
          ...charCompleto,
          portraitUrl: fotoUrl,
        });
      } else {
        // Fallback direto via dados JSON se não vier via getCharacterById
        const { data: charRow } = await supabase
          .from("personagens")
          .select("dados")
          .eq("id", personagemParaFoto.id)
          .single();
        const dadosAtuais = (charRow?.dados as Record<string, unknown>) || {};
        await supabase
          .from("personagens")
          .update({ dados: { ...dadosAtuais, portraitUrl: fotoUrl } })
          .eq("id", personagemParaFoto.id);
      }

      // Atualizar estado local
      setPersonagens((prev) =>
        prev.map((p) => (p.id === personagemParaFoto.id ? { ...p, portraitUrl: fotoUrl } : p)),
      );

      avisar(`Avatar de ${personagemParaFoto.nome} atualizado com sucesso!`);
      setPersonagemParaFoto(null);
    } catch (error) {
      console.error("Erro ao enviar avatar:", error);
      setErro(erroMensagem(error, "Não foi possível atualizar a foto do personagem."));
    } finally {
      setSalvando(false);
    }
  }

  /* ---------- Inserir e Posicionar Marcadores ---------- */
  async function inserirMarcador(
    mapaId: string,
    campos: Partial<Marker> & { tipo: MarkerType; nome: string },
    x: number,
    y: number,
  ) {
    if (!campanhaId || !userId) return;
    const { error } = await supabase.from("mapa_marcadores").insert({
      mapa_id: mapaId,
      campanha_id: campanhaId,
      criado_por: userId,
      personagem_id: null,
      criatura_id: null,
      descricao: null,
      visivel: true,
      pos_x: x,
      pos_y: y,
      ...campos,
    });
    if (error) throw error;
  }

  async function posicionarNoMapa(mapaId: string, x: number, y: number) {
    setSalvando(true);
    try {
      const marcadoresDesteMapa = marcadoresPorMapa[mapaId] || [];

      if (armado?.kind === "personagem") {
        const existente = marcadoresDesteMapa.find(
          (m) => m.tipo === "personagem" && m.personagem_id === armado.personagem.id,
        );
        if (existente) {
          const { error } = await supabase
            .from("mapa_marcadores")
            .update({ pos_x: x, pos_y: y })
            .eq("id", existente.id);
          if (error) throw error;
          notificarSincronizacao("marker-moved", {
            mapaId,
            markerId: existente.id,
            pos_x: x,
            pos_y: y,
          });
          avisar(`${armado.personagem.nome} foi movido.`);
        } else {
          await inserirMarcador(
            mapaId,
            {
              tipo: "personagem",
              nome: armado.personagem.nome,
              personagem_id: armado.personagem.id,
            },
            x,
            y,
          );
          notificarSincronizacao("markers-changed", { mapaId });
          avisar(`${armado.personagem.nome} entrou no mapa.`);
        }
      } else if (armado?.kind === "criatura") {
        const c = armado.criatura;
        await inserirMarcador(
          mapaId,
          {
            tipo: c.tipo === "boss" ? "boss" : "inimigo",
            nome: c.nome,
            criatura_id: c.id,
            descricao: c.descricao,
            visivel: false, // nasce oculta ao Mestre
          },
          x,
          y,
        );
        notificarSincronizacao("markers-changed", { mapaId });
        avisar(`${c.nome} posicionada (oculta aos jogadores).`);
      } else if (armado?.kind === "livre") {
        if (!livreNome.trim()) {
          setErro("Informe um nome para o marcador.");
          return;
        }
        await inserirMarcador(
          mapaId,
          {
            tipo: livreTipo,
            nome: livreNome.trim(),
            descricao: livreDescricao.trim() || null,
          },
          x,
          y,
        );
        setLivreNome("");
        setLivreDescricao("");
        notificarSincronizacao("markers-changed", { mapaId });
        avisar("Marcador criado.");
      }

      await recarregarMarcadores(mapaId, isMaster);
      if (armado?.kind !== "criatura" && armado?.kind !== "livre") {
        setArmado(null);
      }
    } catch (error) {
      console.error("Erro ao posicionar:", error);
      setErro(erroMensagem(error, "Não foi possível posicionar no mapa."));
    } finally {
      setSalvando(false);
    }
  }

  function handleCliqueMapa(mapaId: string, event: MouseEvent<HTMLDivElement>) {
    if (!armado) {
      setSelecionado(null);
      return;
    }
    const pos = posicaoDoPonteiro(mapaId, event.clientX, event.clientY);
    if (pos) void posicionarNoMapa(mapaId, pos.x, pos.y);
  }

  /* ---------- Arrastar Peças / Marcadores ---------- */
  function iniciarArraste(
    mapaId: string,
    event: PointerEvent<HTMLDivElement>,
    marker: Marker,
  ) {
    event.stopPropagation();
    setSelecionado({ mapaId, marker });
    if (!podeMover(marker)) return;

    dragRef.current = {
      mapaId,
      id: marker.id,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moverArraste(
    mapaId: string,
    event: PointerEvent<HTMLDivElement>,
    marker: Marker,
  ) {
    const drag = dragRef.current;
    if (!drag || drag.id !== marker.id || drag.mapaId !== mapaId) return;

    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <
        DRAG_THRESHOLD_PX
    ) {
      return;
    }
    drag.moved = true;
    const pos = posicaoDoPonteiro(mapaId, event.clientX, event.clientY);
    if (pos) {
      setPosLocal({ [`${mapaId}:${marker.id}`]: pos });
    }
  }

  async function soltarArraste(
    mapaId: string,
    event: PointerEvent<HTMLDivElement>,
    marker: Marker,
  ) {
    const drag = dragRef.current;
    if (!drag || drag.id !== marker.id || drag.mapaId !== mapaId) return;
    dragRef.current = null;
    if (!drag.moved) return;

    const chave = `${mapaId}:${marker.id}`;
    const pos = posicaoDoPonteiro(mapaId, event.clientX, event.clientY) ?? posLocal[chave];
    setPosLocal({});
    if (!pos) return;

    // Atualização otimista
    setMarcadoresPorMapa((prev) => ({
      ...prev,
      [mapaId]: (prev[mapaId] || []).map((m) =>
        m.id === marker.id ? { ...m, pos_x: pos.x, pos_y: pos.y } : m,
      ),
    }));

    try {
      const { data, error } = await supabase
        .from("mapa_marcadores")
        .update({ pos_x: pos.x, pos_y: pos.y })
        .eq("id", marker.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error("A peça não foi atualizada. Verifique sua permissão para movê-la.");
      }
      notificarSincronizacao("marker-moved", {
        mapaId,
        markerId: marker.id,
        pos_x: pos.x,
        pos_y: pos.y,
      });
    } catch (error) {
      const mensagemErro = erroMensagem(error, "Não foi possível mover a peça.");
      setMarcadoresPorMapa((prev) => ({
        ...prev,
        [mapaId]: (prev[mapaId] || []).map((m) =>
          m.id === marker.id ? { ...m, pos_x: marker.pos_x, pos_y: marker.pos_y } : m,
        ),
      }));
      setErro(mensagemErro);
      try {
        await recarregarMarcadores(mapaId, isMaster);
      } catch {
        setErro(`${mensagemErro} Não foi possível confirmar a posição salva no servidor.`);
      }
    }
  }

  async function alternarVisibilidadeMarcador(mapaId: string, marker: Marker) {
    if (!isMaster) return;
    const { error } = await supabase
      .from("mapa_marcadores")
      .update({ visivel: !marker.visivel })
      .eq("id", marker.id);
    if (error) {
      setErro(erroMensagem(error, "Não foi possível alterar a visibilidade."));
      return;
    }
    await recarregarMarcadores(mapaId, isMaster);
    notificarSincronizacao("markers-changed", { mapaId });
    avisar(marker.visivel ? "Peça oculta dos jogadores." : "Peça revelada aos jogadores.");
  }

  async function removerMarcador(mapaId: string, marker: Marker) {
    if (!isMaster) return;
    if (!window.confirm(`Remover "${marker.nome}" do mapa?`)) return;
    const { error } = await supabase.from("mapa_marcadores").delete().eq("id", marker.id);
    if (error) {
      setErro(erroMensagem(error, "Não foi possível remover o marcador."));
      return;
    }
    setSelecionado(null);
    await recarregarMarcadores(mapaId, isMaster);
    notificarSincronizacao("markers-changed", { mapaId });
    avisar("Marcador removido.");
  }

  /* ---------- Renderizador de um Painel de Mapa Individual ---------- */
  function renderizarPainelMapa(
    m: MapData,
    tipoSlot: "primario" | "secundario" | "terciario" | "quarto" | "quinto" = "primario",
  ) {
    const url = mapUrls[m.id];
    const todosMarcadores = marcadoresPorMapa[m.id] || [];
    const marcadoresVisiveis = todosMarcadores.filter((mk) => isMaster || mk.visivel);
    const ehExtra = tipoSlot !== "primario";
    const zoomMapa = zoomPorMapa[m.id] ?? 1;
    const notasMapa = notasPorMapa[m.id] ?? "";
    const notasAbertas = mapasComNotasAbertas[m.id] ?? false;
    const emEdicao = editandoNotaMapaId === m.id;

    return (
      <section
        key={m.id}
        className={`map-card map-viewer-card ${ehExtra ? "secondary-map-view" : ""}`}
      >
        <div className="map-card-header-bar">
          <div className="map-header-top-row">
            <div className="map-title-zone">
              {tipoSlot === "secundario" ? (
                <div className="map-secondary-select">
                  <label htmlFor="select-mapa-secundario">Segundo mapa:</label>
                  <select
                    id="select-mapa-secundario"
                    value={m.id}
                    onChange={(e) => setMapaSecundarioId(e.target.value)}
                  >
                    {mapas
                      .filter(
                        (outro) =>
                          outro.id !== mapaPrimario?.id &&
                          outro.id !== mapaTerciarioId &&
                          outro.id !== mapaQuartoId &&
                          outro.id !== mapaQuintoId,
                      )
                      .map((outro) => (
                        <option key={outro.id} value={outro.id}>
                          {outro.nome}
                        </option>
                      ))}
                  </select>
                </div>
              ) : tipoSlot === "terciario" ? (
                <div className="map-secondary-select">
                  <label htmlFor="select-mapa-terciario">Terceiro mapa:</label>
                  <select
                    id="select-mapa-terciario"
                    value={m.id}
                    onChange={(e) => setMapaTerciarioId(e.target.value)}
                  >
                    {mapas
                      .filter(
                        (outro) =>
                          outro.id !== mapaPrimario?.id &&
                          outro.id !== mapaSecundarioId &&
                          outro.id !== mapaQuartoId &&
                          outro.id !== mapaQuintoId,
                      )
                      .map((outro) => (
                        <option key={outro.id} value={outro.id}>
                          {outro.nome}
                        </option>
                      ))}
                  </select>
                </div>
              ) : tipoSlot === "quarto" ? (
                <div className="map-secondary-select">
                  <label htmlFor="select-mapa-quarto">Quarto mapa:</label>
                  <select
                    id="select-mapa-quarto"
                    value={m.id}
                    onChange={(e) => setMapaQuartoId(e.target.value)}
                  >
                    {mapas
                      .filter(
                        (outro) =>
                          outro.id !== mapaPrimario?.id &&
                          outro.id !== mapaSecundarioId &&
                          outro.id !== mapaTerciarioId &&
                          outro.id !== mapaQuintoId,
                      )
                      .map((outro) => (
                        <option key={outro.id} value={outro.id}>
                          {outro.nome}
                        </option>
                      ))}
                  </select>
                </div>
              ) : tipoSlot === "quinto" ? (
                <div className="map-secondary-select">
                  <label htmlFor="select-mapa-quinto">Quinto mapa:</label>
                  <select
                    id="select-mapa-quinto"
                    value={m.id}
                    onChange={(e) => setMapaQuintoId(e.target.value)}
                  >
                    {mapas
                      .filter(
                        (outro) =>
                          outro.id !== mapaPrimario?.id &&
                          outro.id !== mapaSecundarioId &&
                          outro.id !== mapaTerciarioId &&
                          outro.id !== mapaQuartoId,
                      )
                      .map((outro) => (
                        <option key={outro.id} value={outro.id}>
                          {outro.nome}
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <strong>{m.nome}</strong>
              )}
              <span>
                {isMaster ? "Visão do Mestre" : "Visão do Aventureiro"}
                {!m.ativo && isMaster && " · (Oculto dos jogadores)"}
              </span>
            </div>

            <div className="map-toolbar-actions">
              {isMaster && (
                <button
                  type="button"
                  className="map-button danger map-delete-btn"
                  title={`Excluir o mapa "${m.nome}"`}
                  onClick={() => void handleExcluirMapa(m.id, m.nome)}
                >
                  🗑️ Excluir mapa
                </button>
              )}
              {armado && !ehExtra && (
                <button
                  type="button"
                  className="map-button active"
                  onClick={() => setArmado(null)}
                >
                  Cancelar posicionamento
                </button>
              )}
              {!isMaster && meuPersonagem && !armado && (
                <button
                  type="button"
                  className="map-button"
                  onClick={() =>
                    setArmado({ kind: "personagem", personagem: meuPersonagem })
                  }
                >
                  Posicionar meu personagem
                </button>
              )}
            </div>
          </div>

          {/* Barra de Ajuste de Imagem e Bloco de Notas */}
          <div className="map-header-tools-row">
            <div className="map-img-zoom-control">
              <span className="map-img-zoom-label">Ajuste da Imagem:</span>
              <button
                type="button"
                className="map-zoom-btn"
                title="Diminuir imagem do mapa"
                onClick={() => alterarZoomImagemMapa(m.id, -0.15)}
              >
                −
              </button>
              <span className="map-zoom-value">{Math.round(zoomMapa * 100)}%</span>
              <button
                type="button"
                className="map-zoom-btn"
                title="Aumentar imagem do mapa"
                onClick={() => alterarZoomImagemMapa(m.id, 0.15)}
              >
                +
              </button>
              {zoomMapa !== 1 && (
                <button
                  type="button"
                  className="map-zoom-reset-btn"
                  title="Restaurar tamanho original da imagem"
                  onClick={() => redefinirZoomImagemMapa(m.id)}
                >
                  ↺
                </button>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <button
                type="button"
                className={`map-btn-tool ${notasAbertas ? "active" : ""}`}
                onClick={() =>
                  setMapasComNotasAbertas((prev) => ({ ...prev, [m.id]: !notasAbertas }))
                }
                title="Abrir anotações e descrição deste mapa"
              >
                📝 Descrição & Anotações
                {(m.descricao || notasMapa) && <span className="map-badge-count">✓</span>}
              </button>
            </div>
          </div>
        </div>

        {/* Bloco de Notas e Descrição do Mapa */}
        {notasAbertas && (
          <div className="map-notes-panel">
            <div className="map-notes-header">
              <span>Anotações & Detalhes de "{m.nome}"</span>
              {!emEdicao && isMaster && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setEditandoNotaMapaId(m.id);
                    setRascunhoDescricaoMapa(m.descricao || "");
                    setRascunhoNotaMapa(notasMapa);
                  }}
                >
                  ✏️ Editar
                </button>
              )}
            </div>

            {emEdicao ? (
              <div className="map-notes-content">
                {isMaster && (
                  <>
                    <label className="map-notes-section-title">
                      Descrição Pública (visível na campanha):
                    </label>
                    <textarea
                      rows={2}
                      className="map-notes-textarea"
                      placeholder="Ex.: Região florestal densa com ruínas antigas e clima úmido..."
                      value={rascunhoDescricaoMapa}
                      onChange={(e) => setRascunhoDescricaoMapa(e.target.value)}
                    />
                  </>
                )}
                <label className="map-notes-section-title">
                  Bloco de Notas / Comentários da Sessão:
                </label>
                <textarea
                  rows={4}
                  className="map-notes-textarea"
                  placeholder="Anotações táticas, encontros planejados, segredos, armadilhas ou comentários..."
                  value={rascunhoNotaMapa}
                  onChange={(e) => setRascunhoNotaMapa(e.target.value)}
                />
                <div className="map-notes-actions">
                  <button
                    type="button"
                    className="map-button secondary"
                    onClick={() => setEditandoNotaMapaId(null)}
                    disabled={salvando}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="map-button"
                    onClick={() => void handleSalvarDescricaoENotaMapa(m.id)}
                    disabled={salvando}
                  >
                    {salvando ? "Salvando..." : "Salvar Anotações"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="map-notes-content">
                {m.descricao ? (
                  <div>
                    <div className="map-notes-section-title">Descrição:</div>
                    <div className="map-notes-display">{m.descricao}</div>
                  </div>
                ) : (
                  <div className="map-notes-empty">Sem descrição definida.</div>
                )}

                {notasMapa ? (
                  <div>
                    <div className="map-notes-section-title">Bloco de Notas:</div>
                    <div className="map-notes-display">{notasMapa}</div>
                  </div>
                ) : (
                  <div className="map-notes-empty">
                    Nenhum comentário ou anotação registrado para este mapa.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {armado && (
          <p className="map-hint">
            {armado.kind === "personagem" &&
              `Clique no mapa para posicionar ${armado.personagem.nome}.`}
            {armado.kind === "criatura" &&
              `Clique no mapa para colocar ${armado.criatura.nome}. Pode clicar várias vezes.`}
            {armado.kind === "livre" && "Clique no ponto desejado para adicionar o marcador."}
          </p>
        )}

        <div className="campaign-map-wrapper">
          <div
            ref={(el) => {
              mapRefs.current[m.id] = el;
            }}
            className={armado ? "campaign-map active-placement" : "campaign-map"}
            style={{
              width: zoomMapa !== 1 ? `${zoomMapa * 100}%` : "100%",
              transformOrigin: "top left",
              transition: "width 0.15s ease-out",
            }}
            onClick={(e) => handleCliqueMapa(m.id, e)}
          >
            {url ? (
              <img src={url} alt={`Mapa ${m.nome}`} draggable={false} />
            ) : (
              <div className="map-loading-placeholder">Carregando imagem do mapa...</div>
            )}

          {marcadoresVisiveis.map((marker) => {
            const chave = `${m.id}:${marker.id}`;
            const pos = posLocal[chave] ?? { x: marker.pos_x, y: marker.pos_y };
            const movel = podeMover(marker);
            const fotoMarcador = imagemDoMarcador(marker);
            const isSelected =
              selecionado?.mapaId === m.id && selecionado?.marker.id === marker.id;

            const classes = [
              "map-marker",
              `marker-${marker.tipo}`,
              isSelected ? "selected" : "",
              !marker.visivel ? "hidden-from-players" : "",
              movel ? "movable" : "",
            ]
              .filter(Boolean)
              .join(" ");

            const fatorMarcador = escalasPorMarcador[marker.id] ?? 1;
            const escalaFinal = escalaGlobal * fatorMarcador;

            return (
              <div
                key={marker.id}
                className={classes}
                style={{
                  left: `${pos.x}%`,
                  top: `${pos.y}%`,
                  transform: `translate(-50%, -50%) scale(${escalaFinal})`,
                }}
                title={marker.nome}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelecionado({ mapaId: m.id, marker });
                }}
                onPointerDown={(e) => iniciarArraste(m.id, e, marker)}
                onPointerMove={(e) => moverArraste(m.id, e, marker)}
                onPointerUp={(e) => void soltarArraste(m.id, e, marker)}
                onPointerCancel={() => {
                  dragRef.current = null;
                  setPosLocal({});
                }}
              >
                <span
                  className={
                    fotoMarcador
                      ? "map-marker-token has-image"
                      : ICONE_TIPO[marker.tipo]
                        ? "map-marker-token has-icon"
                        : "map-marker-token"
                  }
                >
                  <TokenFace
                    nome={marker.nome}
                    imagemUrl={fotoMarcador}
                    icone={ICONE_TIPO[marker.tipo]}
                  />
                </span>
                <span className="map-marker-name">{marker.nome}</span>
              </div>
            );
          })}
          </div>
        </div>

        {/* Detalhes do marcador selecionado neste mapa */}
        {selecionado && selecionado.mapaId === m.id && (
          <aside className="map-selected" aria-label="Peça selecionada">
            <div className="map-selected-info">
              {imagemDoMarcador(selecionado.marker) && (
                <img
                  className="map-selected-img"
                  src={imagemDoMarcador(selecionado.marker)!}
                  alt={`Imagem de ${selecionado.marker.nome}`}
                />
              )}
              <div>
                <strong>{selecionado.marker.nome}</strong>
                <small>
                  {ICONE_TIPO[selecionado.marker.tipo]
                    ? `${ICONE_TIPO[selecionado.marker.tipo]} `
                    : ""}
                  {TIPO_LABEL[selecionado.marker.tipo]}
                  {isMaster &&
                    !selecionado.marker.visivel &&
                    " · oculto dos jogadores"}
                </small>
                {selecionado.marker.descricao && (
                  <p>{selecionado.marker.descricao}</p>
                )}
              </div>
            </div>
            {/* Controles de tamanho e ações da peça */}
            <div className="map-selected-scale-control">
              <span className="map-scale-label">Tamanho:</span>
              {(
                [
                  { label: "P", fator: 0.75, title: "Pequeno (0.75x)" },
                  { label: "M", fator: 1, title: "Médio / Normal (1x)" },
                  { label: "G", fator: 1.4, title: "Grande (1.4x)" },
                  { label: "GG", fator: 1.9, title: "Enorme / Colossal (1.9x)" },
                ] as const
              ).map((tam) => {
                const atual = escalasPorMarcador[selecionado.marker.id] ?? 1;
                const ativo = Math.abs(atual - tam.fator) < 0.05;
                return (
                  <button
                    key={tam.label}
                    type="button"
                    className={`map-scale-btn ${ativo ? "active" : ""}`}
                    title={tam.title}
                    onClick={() =>
                      alterarTamanhoMarcador(selecionado.marker.id, tam.fator)
                    }
                  >
                    {tam.label}
                  </button>
                );
              })}
            </div>

            {isMaster && (
              <div className="map-selected-actions">
                <button
                  type="button"
                  className="map-button secondary"
                  onClick={() =>
                    void alternarVisibilidadeMarcador(
                      m.id,
                      selecionado.marker,
                    )
                  }
                >
                  {selecionado.marker.visivel ? "Ocultar" : "Revelar"}
                </button>
                <button
                  type="button"
                  className="map-button danger"
                  onClick={() =>
                    void removerMarcador(m.id, selecionado.marker)
                  }
                >
                  Remover
                </button>
              </div>
            )}
          </aside>
        )}
      </section>
    );
  }

  /* ---------- Render Principal ---------- */
  if (loading) {
    return (
      <main className="campaign-map-page">
        <p role="status">Carregando os mapas da campanha...</p>
      </main>
    );
  }

  if (!campaign) {
    return (
      <main className="campaign-map-page">
        <section className="map-card">
          <h1>Campanha não encontrada</h1>
          <Link to="/campanhas" className="map-button">
            Voltar para campanhas
          </Link>
        </section>
      </main>
    );
  }

  const noMapaPersonagemIds = new Set(
    (mapaPrimario ? marcadoresPorMapa[mapaPrimario.id] || [] : [])
      .filter((m) => m.tipo === "personagem")
      .map((m) => m.personagem_id),
  );

  return (
    <main className="campaign-map-page">
      <header className="campaign-map-header">
        <nav className="map-breadcrumbs" aria-label="Navegação da campanha">
          <Link to={`/campanha/${campaign.id}`} className="map-back-link">
            Campanha
          </Link>
          <Link to={`/campanha/${campaign.id}/bestiario`} className="map-back-link">
            Bestiário
          </Link>
          <Link to={`/campanha/${campaign.id}/loja`} className="map-back-link">
            Loja
          </Link>
          {meuPersonagem && (
            <Link to={`/personagem/${meuPersonagem.id}`} className="map-back-link">
              Minha ficha
            </Link>
          )}
          <span className="map-current-page" aria-current="page">
            Mapas
          </span>
        </nav>
        <h1>Mapas da Campanha</h1>
        <p>{campaign.nome}</p>
      </header>

      {erro && (
        <div className="map-message map-error" role="alert">
          {erro}
        </div>
      )}
      {mensagem && (
        <div className="map-message map-success" role="status">
          {mensagem}
        </div>
      )}

      {/* Input oculto para upload de avatar de jogador */}
      <input
        ref={inputAvatarRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handleEnviarAvatar}
      />

      {/* Nenhum mapa cadastrado ainda */}
      {mapas.length === 0 && isMaster && (
        <section className="map-card map-create-card">
          <div>
            <h2>Desenrole o primeiro mapa</h2>
            <p>Envie a imagem da região, masmorra ou cidade onde a aventura acontece.</p>
            <div className="map-create-input-group">
              <input
                type="text"
                placeholder="Nome do mapa (ex: Vila Inicial, Masmorra...)"
                value={novoMapaNome}
                onChange={(e) => setNovoMapaNome(e.target.value)}
                className="map-text-input"
              />
              <label className="map-upload-button">
                {salvando ? "Enviando..." : "Escolher imagem do mapa"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleEnviarNovoMapa}
                  disabled={salvando}
                  hidden
                />
              </label>
              {/* Seletor de Escala Global dos Marcadores */}
              <div className="map-global-zoom-control">
                <span className="map-zoom-label">Peças:</span>
                <button
                  type="button"
                  className="map-zoom-btn"
                  title="Diminuir tamanho dos marcadores"
                  onClick={() => setEscalaGlobal((prev) => Math.max(0.6, Number((prev - 0.15).toFixed(2))))}
                >
                  −
                </button>
                <span className="map-zoom-value">{Math.round(escalaGlobal * 100)}%</span>
                <button
                  type="button"
                  className="map-zoom-btn"
                  title="Aumentar tamanho dos marcadores"
                  onClick={() => setEscalaGlobal((prev) => Math.min(2.5, Number((prev + 0.15).toFixed(2))))}
                >
                  +
                </button>
                {escalaGlobal !== 1 && (
                  <button
                    type="button"
                    className="map-zoom-reset-btn"
                    title="Redefinir tamanho padrão"
                    onClick={() => setEscalaGlobal(1)}
                  >
                    ↺
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {mapas.length === 0 && !isMaster && (
        <section className="map-card">
          <h2>O mapa ainda está enrolado</h2>
          <p>O Mestre ainda não revelou nenhum mapa para esta campanha.</p>
        </section>
      )}

      {/* Mapas disponíveis */}
      {mapas.length > 0 && (
        <>
          {/* Barra de Seleção de Mapas por Abas e Modos de Exibição */}
          <div className="map-tabs-header-bar">
            <div className="map-navigation-tabs" role="tablist" aria-label="Abas de mapas">
              {mapas.map((m) => (
                <div
                  key={m.id}
                  className={`map-nav-tab-wrapper ${mapaAtivoId === m.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mapaAtivoId === m.id}
                    className={`map-nav-tab ${mapaAtivoId === m.id ? "active" : ""}`}
                    onClick={() => setMapaAtivoId(m.id)}
                  >
                    🗺️ {m.nome}
                    {!m.ativo && isMaster && <span className="tab-badge-hidden">oculto</span>}
                  </button>
                  {isMaster && (
                    <button
                      type="button"
                      className="map-tab-quick-delete"
                      title={`Excluir mapa "${m.nome}"`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleExcluirMapa(m.id, m.nome);
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}

              {isMaster && (
                <button
                  type="button"
                  className="map-nav-tab map-nav-add-btn"
                  title="Adicionar novo mapa"
                  onClick={() => inputNovoMapaRef.current?.click()}
                >
                  ➕ Novo mapa
                </button>
              )}
              {isMaster && (
                <input
                  ref={inputNovoMapaRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={handleEnviarNovoMapa}
                />
              )}
            </div>

            <div className="map-view-controls">
              {mapas.length > 1 && (
                <button
                  type="button"
                  className={`map-button secondary ${splitView && splitCount === 2 ? "active" : ""}`}
                  onClick={() => {
                    if (splitView && splitCount === 2) {
                      setSplitView(false);
                    } else {
                      setSplitView(true);
                      setSplitCount(2);
                      if (!mapaSecundarioId || mapaSecundarioId === mapaAtivoId) {
                        const outro = mapas.find((m) => m.id !== mapaAtivoId);
                        if (outro) setMapaSecundarioId(outro.id);
                      }
                    }
                  }}
                  title="Visualizar dois mapas lado a lado"
                >
                  👁️ {splitView && splitCount === 2 ? "Visualização Única" : "Visualizar 2 Mapas Lado a Lado"}
                </button>
              )}

              {mapas.length > 2 && (
                <button
                  type="button"
                  className={`map-button secondary ${splitView && splitCount === 3 ? "active" : ""}`}
                  onClick={() => {
                    if (splitView && splitCount === 3) {
                      setSplitView(false);
                    } else {
                      setSplitView(true);
                      setSplitCount(3);
                      if (!mapaSecundarioId || mapaSecundarioId === mapaAtivoId) {
                        const outro = mapas.find((m) => m.id !== mapaAtivoId);
                        if (outro) setMapaSecundarioId(outro.id);
                      }
                      if (!mapaTerciarioId || mapaTerciarioId === mapaAtivoId || mapaTerciarioId === mapaSecundarioId) {
                        const terceiro = mapas.find((m) => m.id !== mapaAtivoId && m.id !== mapaSecundarioId);
                        if (terceiro) setMapaTerciarioId(terceiro.id);
                      }
                    }
                  }}
                  title="Visualizar três mapas simultaneamente"
                >
                  👁️ {splitView && splitCount === 3 ? "Visualização Única" : "Visualizar 3 Mapas Simultâneos"}
                </button>
              )}

              {mapas.length > 3 && (
                <button
                  type="button"
                  className={`map-button secondary ${splitView && splitCount === 4 ? "active" : ""}`}
                  onClick={() => {
                    if (splitView && splitCount === 4) {
                      setSplitView(false);
                    } else {
                      setSplitView(true);
                      setSplitCount(4);
                      const usados = new Set([mapaAtivoId]);
                      if (!mapaSecundarioId || usados.has(mapaSecundarioId)) {
                        const outro = mapas.find((m) => !usados.has(m.id));
                        if (outro) {
                          setMapaSecundarioId(outro.id);
                          usados.add(outro.id);
                        }
                      } else {
                        usados.add(mapaSecundarioId);
                      }
                      if (!mapaTerciarioId || usados.has(mapaTerciarioId)) {
                        const terceiro = mapas.find((m) => !usados.has(m.id));
                        if (terceiro) {
                          setMapaTerciarioId(terceiro.id);
                          usados.add(terceiro.id);
                        }
                      } else {
                        usados.add(mapaTerciarioId);
                      }
                      if (!mapaQuartoId || usados.has(mapaQuartoId)) {
                        const quarto = mapas.find((m) => !usados.has(m.id));
                        if (quarto) setMapaQuartoId(quarto.id);
                      }
                    }
                  }}
                  title="Visualizar quatro mapas em grade"
                >
                  👁️ {splitView && splitCount === 4 ? "Visualização Única" : "Visualizar 4 Mapas"}
                </button>
              )}

              {mapas.length > 4 && (
                <button
                  type="button"
                  className={`map-button secondary ${splitView && splitCount === 5 ? "active" : ""}`}
                  onClick={() => {
                    if (splitView && splitCount === 5) {
                      setSplitView(false);
                    } else {
                      setSplitView(true);
                      setSplitCount(5);
                      const usados = new Set([mapaAtivoId]);
                      if (!mapaSecundarioId || usados.has(mapaSecundarioId)) {
                        const m2 = mapas.find((m) => !usados.has(m.id));
                        if (m2) {
                          setMapaSecundarioId(m2.id);
                          usados.add(m2.id);
                        }
                      } else {
                        usados.add(mapaSecundarioId);
                      }
                      if (!mapaTerciarioId || usados.has(mapaTerciarioId)) {
                        const m3 = mapas.find((m) => !usados.has(m.id));
                        if (m3) {
                          setMapaTerciarioId(m3.id);
                          usados.add(m3.id);
                        }
                      } else {
                        usados.add(mapaTerciarioId);
                      }
                      if (!mapaQuartoId || usados.has(mapaQuartoId)) {
                        const m4 = mapas.find((m) => !usados.has(m.id));
                        if (m4) {
                          setMapaQuartoId(m4.id);
                          usados.add(m4.id);
                        }
                      } else {
                        usados.add(mapaQuartoId);
                      }
                      if (!mapaQuintoId || usados.has(mapaQuintoId)) {
                        const m5 = mapas.find((m) => !usados.has(m.id));
                        if (m5) setMapaQuintoId(m5.id);
                      }
                    }
                  }}
                  title="Visualizar 5 mapas simultaneamente em tela"
                >
                  👁️ {splitView && splitCount === 5 ? "Visualização Única" : "Visualizar 5 Mapas"}
                </button>
              )}
              {/* Seletor de Escala Global dos Marcadores */}
              <div className="map-global-zoom-control">
                <span className="map-zoom-label">Peças:</span>
                <button
                  type="button"
                  className="map-zoom-btn"
                  title="Diminuir tamanho dos marcadores"
                  onClick={() => setEscalaGlobal((prev) => Math.max(0.6, Number((prev - 0.15).toFixed(2))))}
                >
                  −
                </button>
                <span className="map-zoom-value">{Math.round(escalaGlobal * 100)}%</span>
                <button
                  type="button"
                  className="map-zoom-btn"
                  title="Aumentar tamanho dos marcadores"
                  onClick={() => setEscalaGlobal((prev) => Math.min(2.5, Number((prev + 0.15).toFixed(2))))}
                >
                  +
                </button>
                {escalaGlobal !== 1 && (
                  <button
                    type="button"
                    className="map-zoom-reset-btn"
                    title="Redefinir tamanho padrão"
                    onClick={() => setEscalaGlobal(1)}
                  >
                    ↺
                  </button>
                )}
              </div>
            </div>
          </div>

          <div
            className={`map-layout ${isMaster ? "has-sidebar" : ""} ${
              splitView && mapaSecundario ? "is-split-layout" : ""
            }`}
          >
            {/* Área de Visualização do(s) Mapa(s) */}
            <div
              className={`map-viewport-container ${
                splitView && mapaSecundario
                  ? splitCount === 5 && mapaQuinto
                    ? "split-mode-5"
                    : splitCount === 4 && mapaQuarto
                      ? "split-mode-4"
                      : splitCount === 3 && mapaTerciario
                        ? "split-mode-3"
                        : "split-mode"
                  : ""
              }`}
            >
              {mapaPrimario && renderizarPainelMapa(mapaPrimario, "primario")}
              {splitView && mapaSecundario && renderizarPainelMapa(mapaSecundario, "secundario")}
              {splitView && splitCount >= 3 && mapaTerciario && renderizarPainelMapa(mapaTerciario, "terciario")}
              {splitView && splitCount >= 4 && mapaQuarto && renderizarPainelMapa(mapaQuarto, "quarto")}
              {splitView && splitCount >= 5 && mapaQuinto && renderizarPainelMapa(mapaQuinto, "quinto")}
            </div>

            {/* Painel Lateral do Mestre */}
            {isMaster && (
              <aside className="map-card map-sidebar" aria-label="Painel do Mestre">
                <div className="map-tabs" role="tablist">
                  {(
                    [
                      { id: "jogadores", label: "Jogadores" },
                      { id: "bestiario", label: "Bestiário" },
                      { id: "marcadores", label: "Marcadores" },
                      { id: "gerenciarMapas", label: "Mapas" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={aba === item.id}
                      className={aba === item.id ? "map-tab active" : "map-tab"}
                      onClick={() => setAba(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Aba Jogadores */}
                {aba === "jogadores" && (
                  <div className="map-tab-content">
                    <p className="sidebar-tab-desc">
                      Clique no jogador para posicioná-lo no mapa ativo ou use a câmera para alterar a foto do avatar.
                    </p>
                    <ul className="map-list">
                      {personagens.length === 0 && (
                        <li className="map-empty">Nenhum personagem entrou na campanha ainda.</li>
                      )}
                      {personagens.map((p) => {
                        const naMesa = noMapaPersonagemIds.has(p.id);
                        const isArmed =
                          armado?.kind === "personagem" && armado.personagem.id === p.id;
                        return (
                          <li key={p.id} className="map-player-list-item">
                            <button
                              type="button"
                              className={isArmed ? "map-list-item armed" : "map-list-item"}
                              onClick={() => setArmado({ kind: "personagem", personagem: p })}
                            >
                              <span
                                className={`map-marker-token small ${
                                  p.portraitUrl ? "has-image" : ""
                                }`}
                              >
                                <TokenFace nome={p.nome} imagemUrl={p.portraitUrl} />
                              </span>
                              <span>
                                <strong>{p.nome}</strong>
                                <small>
                                  {naMesa ? "No mapa · clique para mover" : "Fora do mapa"}
                                </small>
                              </span>
                            </button>
                            <button
                              type="button"
                              className="map-avatar-upload-btn"
                              title={`Alterar foto/avatar de ${p.nome}`}
                              onClick={() => {
                                setPersonagemParaFoto(p);
                                inputAvatarRef.current?.click();
                              }}
                            >
                              📷
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {/* Aba Bestiário */}
                {aba === "bestiario" && (
                  <div className="map-tab-content">
                    <ul className="map-list">
                      {criaturas.length === 0 && (
                        <li className="map-empty">
                          Nenhuma criatura cadastrada.{" "}
                          <Link to={`/campanha/${campaign.id}/bestiario`}>Abrir Bestiário</Link>
                        </li>
                      )}
                      {criaturas.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            className={
                              armado?.kind === "criatura" && armado.criatura.id === c.id
                                ? "map-list-item armed"
                                : "map-list-item"
                            }
                            onClick={() => setArmado({ kind: "criatura", criatura: c })}
                          >
                            <span
                              className={`map-marker-token small tipo-${c.tipo}${
                                c.imagem_url ? " has-image" : ""
                              }`}
                            >
                              <TokenFace nome={c.nome} imagemUrl={c.imagem_url} />
                            </span>
                            <span>
                              <strong>{c.nome}</strong>
                              <small>
                                {c.tipo === "boss" ? "Chefe" : c.tipo === "npc" ? "NPC" : "Inimigo"}
                                {c.nivel_ameaca ? ` · ameaça ${c.nivel_ameaca}` : ""}
                              </small>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Aba Marcadores Livres */}
                {aba === "marcadores" && (
                  <div className="map-marker-form">
                    <label>
                      Tipo
                      <select
                        value={livreTipo}
                        onChange={(e) => setLivreTipo(e.target.value as MarkerType)}
                      >
                        {LIVRE_OPTIONS.map((o) => (
                          <option key={o.type} value={o.type}>
                            {ICONE_TIPO[o.type]} {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Nome
                      <input
                        value={livreNome}
                        onChange={(e) => setLivreNome(e.target.value)}
                        placeholder="Ex.: Ruínas do Carvalho Antigo"
                      />
                    </label>
                    <label>
                      Descrição
                      <textarea
                        rows={3}
                        value={livreDescricao}
                        onChange={(e) => setLivreDescricao(e.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="map-button"
                      onClick={() => {
                        if (!livreNome.trim()) {
                          setErro("Informe um nome para o marcador.");
                          return;
                        }
                        setErro("");
                        setArmado({ kind: "livre" });
                      }}
                    >
                      Escolher ponto no mapa ativo
                    </button>
                  </div>
                )}

                {/* Aba Gerenciar Mapas */}
                {aba === "gerenciarMapas" && (
                  <div className="map-manage-tab">
                    <div className="map-add-box">
                      <h4>Importar / Adicionar Mapa</h4>
                      <input
                        type="text"
                        placeholder="Nome do novo mapa"
                        value={novoMapaNome}
                        onChange={(e) => setNovoMapaNome(e.target.value)}
                        className="map-text-input"
                      />
                      <label className="map-upload-button" style={{ width: "100%", marginTop: "6px" }}>
                        {salvando ? "Enviando..." : "Carregar Imagem"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleEnviarNovoMapa}
                          disabled={salvando}
                          hidden
                        />
                      </label>
                    </div>

                    <div className="map-list-title">Mapas da Campanha ({mapas.length})</div>
                    <ul className="map-manage-list">
                      {mapas.map((m) => (
                        <li key={m.id} className="map-manage-item">
                          {renomeandoMapaId === m.id ? (
                            <div className="map-rename-row">
                              <input
                                type="text"
                                value={nomeEmEdicao}
                                onChange={(e) => setNomeEmEdicao(e.target.value)}
                                autoFocus
                                className="map-text-input small"
                              />
                              <button
                                type="button"
                                className="map-btn-icon save"
                                title="Salvar"
                                onClick={() => void handleSalvarNomeMapa(m.id)}
                              >
                                ✔
                              </button>
                              <button
                                type="button"
                                className="map-btn-icon"
                                title="Cancelar"
                                onClick={() => setRenomeandoMapaId(null)}
                              >
                                ✖
                              </button>
                            </div>
                          ) : (
                            <div className="map-manage-info">
                              <span className="map-manage-name">{m.nome}</span>
                              <div className="map-manage-sub">
                                <button
                                  type="button"
                                  className="link-btn"
                                  onClick={() => {
                                    setRenomeandoMapaId(m.id);
                                    setNomeEmEdicao(m.nome);
                                  }}
                                >
                                  Renomear
                                </button>
                                <span>·</span>
                                <button
                                  type="button"
                                  className="link-btn"
                                  onClick={() => void handleAlternarAtivoMapa(m.id, m.ativo)}
                                >
                                  {m.ativo ? "Ocultar" : "Revelar"}
                                </button>
                                <span>·</span>
                                <button
                                  type="button"
                                  className="link-btn danger"
                                  onClick={() => void handleExcluirMapa(m.id, m.nome)}
                                >
                                  Excluir
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </aside>
            )}
          </div>
        </>
      )}
    </main>
  );
}