import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { getCampaignAccess, listarMinhasCampanhas } from "../../services/api";
import type { Campaign } from "../../services/api";
import {
  BIOMAS_REGIAO,
  CATEGORIAS_TIPO,
  COMPARACAO_METODOS,
  FAIXAS_ND,
  IMAGEM_TAMANHO_MAX,
  IMAGEM_TIPOS_ACEITOS,
  alternarVisibilidadeCriatura,
  enviarImagemCriatura,
  excluirCriatura,
  formatarNomePadronizado,
  listarBestiario,
  listarCatalogoBestiario,
  removerImagemCriatura,
  reutilizarCriaturaNaCampanha,
  salvarCriatura,
} from "../../services/bestiario";
import type {
  Criatura,
  CriaturaInput,
  CriaturaTipo,
  ModoOrganizacao,
} from "../../services/bestiario";
import "./Bestiary.css";

const TIPO_LABEL: Record<CriaturaTipo, string> = {
  inimigo: "Inimigo",
  boss: "Chefe",
  npc: "NPC",
};

const CATEGORIA_MAP = new Map(CATEGORIAS_TIPO.map((item) => [item.id, item]));
const ND_MAP = new Map(FAIXAS_ND.map((item) => [item.id, item]));
const BIOMA_MAP = new Map(BIOMAS_REGIAO.map((item) => [item.id, item]));

const VAZIO: CriaturaInput = {
  nome: "",
  tipo: "inimigo",
  categoria_tipo: null,
  faixa_nd: null,
  bioma: null,
  localizacao_faccao: "",
  nivel_ameaca: "",
  vida: null,
  descricao: "",
  ataques: "",
  fraquezas: "",
  imagem_url: null,
  visivel: false,
};

function msg(error: unknown, padrao: string) {
  return error instanceof Error && error.message ? error.message : padrao;
}

function chaveCriatura(c: Pick<Criatura, "nome" | "tipo" | "localizacao_faccao">): string {
  return [
    c.nome.trim().toLowerCase(),
    c.tipo,
    (c.localizacao_faccao ?? "").trim().toLowerCase(),
  ].join("|");
}

interface GrupoCriaturas {
  id: string;
  titulo: string;
  subtitulo?: string;
  itens: Criatura[];
}

function agruparCriaturas(
  lista: Criatura[],
  modo: ModoOrganizacao,
  subfiltro: string,
): GrupoCriaturas[] {
  if (modo === "tipo") {
    const grupos: GrupoCriaturas[] = CATEGORIAS_TIPO.map((cat) => ({
      id: cat.id,
      titulo: `${cat.id.slice(0, 2)} · ${cat.label}`,
      subtitulo: cat.exemplos,
      itens: lista.filter((c) => c.categoria_tipo === cat.id),
    }));
    const semCategoria = lista.filter(
      (c) => !c.categoria_tipo || !CATEGORIA_MAP.has(c.categoria_tipo as never),
    );
    if (semCategoria.length > 0) {
      grupos.push({
        id: "sem_categoria",
        titulo: "Sem categoria definida",
        subtitulo: "Criaturas antigas ou ainda não classificadas por tipo.",
        itens: semCategoria,
      });
    }
    return grupos.filter(
      (g) => g.itens.length > 0 && (subfiltro === "todas" || g.id === subfiltro),
    );
  }

  if (modo === "nd") {
    const grupos: GrupoCriaturas[] = FAIXAS_ND.map((nd) => ({
      id: nd.id,
      titulo: `${nd.id.slice(0, 2)} · ${nd.label} (${nd.faixa})`,
      subtitulo: nd.descricao,
      itens: lista.filter((c) => c.faixa_nd === nd.id),
    }));
    const semNd = lista.filter((c) => !c.faixa_nd || !ND_MAP.has(c.faixa_nd as never));
    if (semNd.length > 0) {
      grupos.push({
        id: "sem_nd",
        titulo: "Sem nível de desafio (ND)",
        subtitulo: "Defina uma faixa de ND para equilibrar encontros rapidamente.",
        itens: semNd,
      });
    }
    return grupos.filter(
      (g) => g.itens.length > 0 && (subfiltro === "todas" || g.id === subfiltro),
    );
  }

  if (modo === "bioma") {
    const grupos: GrupoCriaturas[] = BIOMAS_REGIAO.map((bioma) => ({
      id: bioma.id,
      titulo: `${bioma.id.slice(0, 2)} · ${bioma.label}`,
      subtitulo: bioma.exemplos,
      itens: lista.filter((c) => c.bioma === bioma.id),
    }));
    const semBioma = lista.filter((c) => !c.bioma || !BIOMA_MAP.has(c.bioma as never));
    if (semBioma.length > 0) {
      grupos.push({
        id: "sem_bioma",
        titulo: "Sem bioma definido",
        subtitulo: "Criaturas que aparecem em múltiplos ambientes ou sem região definida.",
        itens: semBioma,
      });
    }
    return grupos.filter(
      (g) => g.itens.length > 0 && (subfiltro === "todas" || g.id === subfiltro),
    );
  }

  // Modo "npc": agrupa NPCs (ou criaturas com localização/facção) por Localização / Facção
  const npcsOuComLocal = lista.filter(
    (c) => c.tipo === "npc" || Boolean(c.localizacao_faccao?.trim()),
  );
  const mapa = new Map<string, Criatura[]>();
  for (const c of npcsOuComLocal) {
    const chave = c.localizacao_faccao?.trim() || "Sem localização / facção";
    const atual = mapa.get(chave) ?? [];
    atual.push(c);
    mapa.set(chave, atual);
  }
  return Array.from(mapa.entries())
    .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
    .filter(([chave]) => subfiltro === "todas" || chave === subfiltro)
    .map(([chave, itens]) => ({
      id: chave,
      titulo: chave,
      subtitulo:
        chave === "Sem localização / facção"
          ? "Adicione uma localização ou facção (ex: Cidade Capital, Guilda dos Ladrões) para achar rápido."
          : undefined,
      itens,
    }));
}

export default function Bestiary() {
  const { id: rotaCampanhaId } = useParams<{ id: string }>();
  const [campanhas, setCampanhas] = useState<Campaign[]>([]);
  const [campanhaSelecionadaId, setCampanhaSelecionadaId] = useState<string>("");
  const [carregandoCampanhas, setCarregandoCampanhas] = useState(!rotaCampanhaId);

  const campanhaId = rotaCampanhaId || campanhaSelecionadaId;

  const [criaturas, setCriaturas] = useState<Criatura[]>([]);
  const [isMaster, setIsMaster] = useState(false);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [avisoReuso, setAvisoReuso] = useState("");
  const [form, setForm] = useState<CriaturaInput>(VAZIO);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Organização e busca
  const [modoOrganizacao, setModoOrganizacao] = useState<ModoOrganizacao>("tipo");
  const [subfiltro, setSubfiltro] = useState<string>("todas");
  const [filtroVisibilidade, setFiltroVisibilidade] = useState<"todas" | "reveladas" | "ocultas">("todas");
  const [busca, setBusca] = useState("");

  // Reutilização entre campanhas (mesma lógica do catálogo de itens da Loja)
  const [mostrarCatalogoReuso, setMostrarCatalogoReuso] = useState(false);
  const [catalogoGlobal, setCatalogoGlobal] = useState<Criatura[]>([]);
  const [carregandoCatalogo, setCarregandoCatalogo] = useState(false);
  const [filtroCatalogo, setFiltroCatalogo] = useState("");
  const [selecionadasReuso, setSelecionadasReuso] = useState<string[]>([]);
  const [revelarAoReutilizar, setRevelarAoReutilizar] = useState(false);
  const [reutilizando, setReutilizando] = useState(false);

  // Imagem: arquivo novo escolhido, prévia local e flag de remoção
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [removerImagem, setRemoverImagem] = useState(false);
  const inputArquivoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previa) URL.revokeObjectURL(previa);
    };
  }, [previa]);

  useEffect(() => {
    if (rotaCampanhaId) return;

    let ativo = true;
    setCarregandoCampanhas(true);
    listarMinhasCampanhas()
      .then((lista) => {
        if (!ativo) return;
        setCampanhas(lista);
        if (lista.length > 0) {
          setCampanhaSelecionadaId((atual) => atual || lista[0].id);
        }
      })
      .catch((error) => {
        if (!ativo) return;
        setErro(msg(error, "Não foi possível carregar suas campanhas."));
      })
      .finally(() => {
        if (ativo) setCarregandoCampanhas(false);
      });

    return () => {
      ativo = false;
    };
  }, [rotaCampanhaId]);

  const carregar = useCallback(async () => {
    if (!campanhaId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErro("");
    try {
      const acesso = await getCampaignAccess(campanhaId);
      setIsMaster(acesso.isMaster);
      setCriaturas(await listarBestiario(campanhaId));
    } catch (error) {
      setErro(msg(error, "Não foi possível abrir o Bestiário."));
    } finally {
      setLoading(false);
    }
  }, [campanhaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (!campanhaId || !isMaster || !mostrarCatalogoReuso) return;
    let ativo = true;
    setCarregandoCatalogo(true);
    listarCatalogoBestiario()
      .then((lista) => {
        if (ativo) setCatalogoGlobal(lista);
      })
      .catch((error) => {
        if (ativo) setErro(msg(error, "Não foi possível carregar o catálogo de criaturas."));
      })
      .finally(() => {
        if (ativo) setCarregandoCatalogo(false);
      });
    return () => {
      ativo = false;
    };
  }, [campanhaId, isMaster, mostrarCatalogoReuso]);

  // Criaturas reutilizáveis de outras campanhas (deduplicadas e fora da campanha atual)
  const criaturasReutilizaveis = useMemo(() => {
    const chavesNaCampanha = new Set(criaturas.map(chaveCriatura));
    const vistos = new Set<string>();
    const resultado: Criatura[] = [];

    for (const c of catalogoGlobal) {
      if (c.campanha_id === campanhaId) continue;
      const chave = chaveCriatura(c);
      if (chavesNaCampanha.has(chave) || vistos.has(chave)) continue;
      vistos.add(chave);
      resultado.push(c);
    }
    return resultado;
  }, [catalogoGlobal, campanhaId, criaturas]);

  const catalogoVisivel = useMemo(() => {
    const termo = filtroCatalogo.trim().toLowerCase();
    if (!termo) return criaturasReutilizaveis;
    return criaturasReutilizaveis.filter((c) => {
      const nomeCompleto = formatarNomePadronizado(c.nome, c.localizacao_faccao).toLowerCase();
      const cat = c.categoria_tipo ? CATEGORIA_MAP.get(c.categoria_tipo as never)?.label ?? "" : "";
      const nd = c.faixa_nd ? ND_MAP.get(c.faixa_nd as never)?.label ?? "" : "";
      const bioma = c.bioma ? BIOMA_MAP.get(c.bioma as never)?.label ?? "" : "";
      return (
        nomeCompleto.includes(termo) ||
        cat.toLowerCase().includes(termo) ||
        nd.toLowerCase().includes(termo) ||
        bioma.toLowerCase().includes(termo)
      );
    });
  }, [criaturasReutilizaveis, filtroCatalogo]);

  const selecionadasSet = useMemo(() => new Set(selecionadasReuso), [selecionadasReuso]);
  const todasVisiveisSelecionadas =
    catalogoVisivel.length > 0 && catalogoVisivel.every((c) => selecionadasSet.has(c.id));

  const criaturasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return criaturas.filter((c) => {
      if (isMaster && filtroVisibilidade === "reveladas" && !c.visivel) return false;
      if (isMaster && filtroVisibilidade === "ocultas" && c.visivel) return false;
      if (!termo) return true;
      const nomePadrao = formatarNomePadronizado(c.nome, c.localizacao_faccao).toLowerCase();
      const desc = (c.descricao ?? "").toLowerCase();
      const cat = c.categoria_tipo ? CATEGORIA_MAP.get(c.categoria_tipo as never)?.label ?? "" : "";
      const bioma = c.bioma ? BIOMA_MAP.get(c.bioma as never)?.label ?? "" : "";
      return (
        nomePadrao.includes(termo) ||
        desc.includes(termo) ||
        cat.toLowerCase().includes(termo) ||
        bioma.toLowerCase().includes(termo)
      );
    });
  }, [busca, criaturas, filtroVisibilidade, isMaster]);

  const grupos = useMemo(
    () => agruparCriaturas(criaturasFiltradas, modoOrganizacao, subfiltro),
    [criaturasFiltradas, modoOrganizacao, subfiltro],
  );

  const resumoStats = useMemo(() => {
    const reveladas = criaturas.filter((c) => c.visivel).length;
    const npcs = criaturas.filter((c) => c.tipo === "npc").length;
    return { total: criaturas.length, reveladas, npcs };
  }, [criaturas]);

  const opcoesSubfiltro = useMemo(() => {
    const contar = (predicado: (c: Criatura) => boolean) =>
      criaturasFiltradas.filter(predicado).length;

    if (modoOrganizacao === "tipo") {
      return CATEGORIAS_TIPO.map((c) => ({
        id: c.id,
        label: c.label,
        count: contar((item) => item.categoria_tipo === c.id),
      })).filter((op) => op.count > 0);
    }
    if (modoOrganizacao === "nd") {
      return FAIXAS_ND.map((n) => ({
        id: n.id,
        label: `${n.label} (${n.faixa})`,
        count: contar((item) => item.faixa_nd === n.id),
      })).filter((op) => op.count > 0);
    }
    if (modoOrganizacao === "bioma") {
      return BIOMAS_REGIAO.map((b) => ({
        id: b.id,
        label: b.label,
        count: contar((item) => item.bioma === b.id),
      })).filter((op) => op.count > 0);
    }
    const mapaLocais = new Map<string, number>();
    for (const c of criaturasFiltradas) {
      if (c.tipo !== "npc" && !c.localizacao_faccao?.trim()) continue;
      const chave = c.localizacao_faccao?.trim() || "Sem localização / facção";
      mapaLocais.set(chave, (mapaLocais.get(chave) ?? 0) + 1);
    }
    return Array.from(mapaLocais.entries())
      .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
      .map(([loc, count]) => ({ id: loc, label: loc, count }));
  }, [criaturasFiltradas, modoOrganizacao]);

  function mudarModoOrganizacao(novoModo: ModoOrganizacao) {
    setModoOrganizacao(novoModo);
    setSubfiltro("todas");
  }

  function limparImagemSelecionada() {
    setArquivo(null);
    setPrevia(null);
    setRemoverImagem(false);
    if (inputArquivoRef.current) inputArquivoRef.current.value = "";
  }

  function limparFormulario() {
    setForm(VAZIO);
    setEditandoId(null);
    setMostrarFormulario(false);
    limparImagemSelecionada();
  }

  function editar(c: Criatura) {
    setEditandoId(c.id);
    setMostrarFormulario(true);
    setMostrarCatalogoReuso(false);
    limparImagemSelecionada();
    setForm({
      nome: c.nome,
      tipo: c.tipo,
      categoria_tipo: c.categoria_tipo ?? null,
      faixa_nd: c.faixa_nd ?? null,
      bioma: c.bioma ?? null,
      localizacao_faccao: c.localizacao_faccao ?? "",
      nivel_ameaca: c.nivel_ameaca ?? "",
      vida: c.vida,
      descricao: c.descricao ?? "",
      ataques: c.ataques ?? "",
      fraquezas: c.fraquezas ?? "",
      imagem_url: c.imagem_url,
      visivel: c.visivel,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function aoEscolherImagem(event: ChangeEvent<HTMLInputElement>) {
    const escolhido = event.target.files?.[0];
    if (!escolhido) return;

    if (!IMAGEM_TIPOS_ACEITOS.includes(escolhido.type)) {
      setErro("Formato inválido. Use JPG, PNG, WEBP ou GIF.");
      event.target.value = "";
      return;
    }
    if (escolhido.size > IMAGEM_TAMANHO_MAX) {
      setErro("A imagem deve ter no máximo 2 MB.");
      event.target.value = "";
      return;
    }

    setErro("");
    setArquivo(escolhido);
    setPrevia(URL.createObjectURL(escolhido));
    setRemoverImagem(false);
  }

  function aoRemoverImagem() {
    setArquivo(null);
    setPrevia(null);
    setRemoverImagem(true);
    if (inputArquivoRef.current) inputArquivoRef.current.value = "";
  }

  async function enviar(event: FormEvent) {
    event.preventDefault();
    if (!campanhaId || !form.nome.trim()) {
      setErro("Dê um nome à criatura.");
      return;
    }
    setSalvando(true);
    setErro("");

    const imagemAntiga = form.imagem_url;
    let imagemFinal: string | null = removerImagem ? null : imagemAntiga;
    let imagemNovaEnviada: string | null = null;

    try {
      if (arquivo) {
        imagemNovaEnviada = await enviarImagemCriatura(campanhaId, arquivo);
        imagemFinal = imagemNovaEnviada;
      }

      await salvarCriatura(
        campanhaId,
        {
          ...form,
          nome: form.nome.trim(),
          categoria_tipo: form.categoria_tipo || null,
          faixa_nd: form.faixa_nd || null,
          bioma: form.bioma || null,
          localizacao_faccao: form.localizacao_faccao?.trim() || null,
          nivel_ameaca: form.nivel_ameaca?.trim() || null,
          descricao: form.descricao?.trim() || null,
          ataques: form.ataques?.trim() || null,
          fraquezas: form.fraquezas?.trim() || null,
          imagem_url: imagemFinal,
        },
        editandoId ?? undefined,
      );

      if (imagemAntiga && imagemAntiga !== imagemFinal) {
        void removerImagemCriatura(imagemAntiga).catch(() => undefined);
      }

      limparFormulario();
      await carregar();
    } catch (error) {
      if (imagemNovaEnviada) {
        void removerImagemCriatura(imagemNovaEnviada).catch(() => undefined);
      }
      setErro(msg(error, "Não foi possível salvar a criatura."));
    } finally {
      setSalvando(false);
    }
  }

  function alternarVisiveisCatalogo() {
    const idsVisiveis = catalogoVisivel.map((c) => c.id);
    if (todasVisiveisSelecionadas) {
      const removerSet = new Set(idsVisiveis);
      setSelecionadasReuso((atual) => atual.filter((id) => !removerSet.has(id)));
      return;
    }
    setSelecionadasReuso((atual) => Array.from(new Set([...atual, ...idsVisiveis])));
  }

  async function importarSelecionadas(event: FormEvent) {
    event.preventDefault();
    if (!campanhaId || selecionadasReuso.length === 0) {
      setErro("Selecione pelo menos uma criatura do catálogo para reutilizar.");
      return;
    }

    const escolhidas = criaturasReutilizaveis.filter((c) => selecionadasSet.has(c.id));
    if (escolhidas.length === 0) return;

    setReutilizando(true);
    setErro("");
    setAvisoReuso("");

    try {
      const resultados = await Promise.allSettled(
        escolhidas.map((c) =>
          reutilizarCriaturaNaCampanha(campanhaId, c, revelarAoReutilizar),
        ),
      );

      const falhas = resultados.filter((r) => r.status === "rejected").length;
      const sucessos = resultados.length - falhas;

      if (sucessos > 0) {
        await carregar();
      }

      if (falhas > 0) {
        setErro(
          sucessos > 0
            ? `${sucessos} criatura(s) reutilizada(s), mas ${falhas} falharam ao importar.`
            : "Não foi possível reutilizar as criaturas selecionadas.",
        );
      } else {
        setAvisoReuso(`${sucessos} criatura(s) adicionada(s) à campanha.`);
        setMostrarCatalogoReuso(false);
        setSelecionadasReuso([]);
        setFiltroCatalogo("");
      }
    } finally {
      setReutilizando(false);
    }
  }

  async function alternar(c: Criatura) {
    try {
      await alternarVisibilidadeCriatura(c.id, !c.visivel);
      await carregar();
    } catch (error) {
      setErro(msg(error, "Não foi possível alterar a visibilidade."));
    }
  }

  async function excluir(c: Criatura) {
    if (
      !window.confirm(
        `Excluir "${c.nome}" do Bestiário? Peças dela no mapa ficarão sem vínculo.`,
      )
    ) {
      return;
    }
    try {
      await excluirCriatura(c.id);
      void removerImagemCriatura(c.imagem_url).catch(() => undefined);
      await carregar();
    } catch (error) {
      setErro(msg(error, "Não foi possível excluir a criatura."));
    }
  }

  if (carregandoCampanhas) {
    return (
      <main className="bestiary-page">
        <div className="bestiary-backdrop" aria-hidden="true" />
        <header className="bestiary-header">
          <h1>Bestiário</h1>
          <p>Carregando campanhas...</p>
        </header>
        <p role="status">Folheando o Bestiário...</p>
      </main>
    );
  }

  if (!rotaCampanhaId && campanhas.length === 0) {
    return (
      <main className="bestiary-page">
        <div className="bestiary-backdrop" aria-hidden="true" />
        <header className="bestiary-header">
          <h1>Bestiário</h1>
          <p>Catálogo de criaturas e ameaças</p>
        </header>
        <div className="bestiary-empty-box">
          <h2>Nenhuma campanha vinculada</h2>
          <p>Você ainda não participa de nenhuma campanha.</p>
          <p>O Bestiário organiza monstros, chefes e NPCs de cada aventura.</p>
          <Link to="/campanhas" className="bestiary-button ghost">
            Ver minhas campanhas
          </Link>
        </div>
      </main>
    );
  }

  const imagemExibida = previa ?? (removerImagem ? null : form.imagem_url);

  return (
    <main className="bestiary-page">
      <div className="bestiary-backdrop" aria-hidden="true" />
      <header className="bestiary-header">
        {rotaCampanhaId ? (
          <nav className="bestiary-nav" aria-label="Navegação da campanha">
            <Link to={`/campanha/${rotaCampanhaId}`}>Campanha</Link>
            <Link to={`/campanha/${rotaCampanhaId}/mapa`}>Mapa</Link>
          </nav>
        ) : (
          <div className="bestiary-campaign-select-wrap">
            <label htmlFor="bestiary-campaign-select">Campanha:</label>
            <select
              id="bestiary-campaign-select"
              aria-label="Selecionar campanha"
              value={campanhaSelecionadaId}
              onChange={(e) => setCampanhaSelecionadaId(e.target.value)}
              className="bestiary-campaign-select"
            >
              {campanhas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
            {campanhaId && (
              <Link to={`/campanha/${campanhaId}`} className="bestiary-campaign-link">
                Ver painel da campanha →
              </Link>
            )}
          </div>
        )}
        <div className="bestiary-header-row">
          <div>
            <h1>Bestiário</h1>
            <p>
              {isMaster
                ? "Organize criaturas por Tipo, Nível (ND), Bioma ou NPCs por Local/Facção e reutilize entre campanhas."
                : "Criaturas que seu grupo já encontrou."}
            </p>
            {!loading && criaturas.length > 0 && (
              <div className="bestiary-stats-bar" aria-label="Resumo do Bestiário">
                <span>
                  <strong>{resumoStats.total}</strong>{" "}
                  {resumoStats.total === 1 ? "criatura" : "criaturas"}
                </span>
                {isMaster && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong>{resumoStats.reveladas}</strong>{" "}
                      {resumoStats.reveladas === 1 ? "revelada" : "reveladas"}
                    </span>
                  </>
                )}
                {resumoStats.npcs > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong>{resumoStats.npcs}</strong>{" "}
                      {resumoStats.npcs === 1 ? "NPC" : "NPCs"}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
          {isMaster && (
            <div className="bestiary-header-actions">
              <button
                type="button"
                className="bestiary-button"
                aria-expanded={mostrarFormulario}
                onClick={() => {
                  if (mostrarFormulario) {
                    limparFormulario();
                  } else {
                    setEditandoId(null);
                    setForm(VAZIO);
                    setMostrarFormulario(true);
                    setMostrarCatalogoReuso(false);
                  }
                }}
              >
                {mostrarFormulario ? "Fechar formulário" : "+ Nova criatura"}
              </button>
              <button
                type="button"
                className="bestiary-button ghost"
                aria-expanded={mostrarCatalogoReuso}
                onClick={() => {
                  const proximo = !mostrarCatalogoReuso;
                  setMostrarCatalogoReuso(proximo);
                  if (proximo) setMostrarFormulario(false);
                  setAvisoReuso("");
                }}
              >
                {mostrarCatalogoReuso ? "Fechar catálogo" : "Reutilizar de outras campanhas"}
              </button>
            </div>
          )}
        </div>
      </header>

      {erro && (
        <div className="bestiary-error" role="alert">
          {erro}
        </div>
      )}

      {avisoReuso && (
        <div className="bestiary-success" role="status">
          {avisoReuso}
        </div>
      )}

      {isMaster && mostrarCatalogoReuso && (
        <form className="bestiary-form bestiary-reuse-panel" onSubmit={importarSelecionadas}>
          <div className="bestiary-reuse-header">
            <h2>Reutilizar criaturas de outras campanhas</h2>
            <span role="status" className="bestiary-reuse-count">
              {selecionadasReuso.length} de {criaturasReutilizaveis.length} selecionadas
            </span>
          </div>

          {carregandoCatalogo ? (
            <p role="status">Carregando catálogo global...</p>
          ) : criaturasReutilizaveis.length === 0 ? (
            <p className="bestiary-empty">
              Nenhuma criatura disponível de outras campanhas (ou todas já foram adicionadas aqui).
            </p>
          ) : (
            <>
              <div className="bestiary-reuse-toolbar">
                <input
                  type="search"
                  aria-label="Filtrar catálogo de criaturas"
                  placeholder="Filtrar por nome, localização, tipo, ND ou bioma..."
                  value={filtroCatalogo}
                  onChange={(e) => setFiltroCatalogo(e.target.value)}
                  disabled={reutilizando}
                />
                <button
                  type="button"
                  className="bestiary-button ghost"
                  onClick={alternarVisiveisCatalogo}
                  disabled={reutilizando || catalogoVisivel.length === 0}
                >
                  {todasVisiveisSelecionadas ? "Desmarcar exibidas" : "Selecionar exibidas"}
                </button>
              </div>

              <div className="bestiary-reuse-list">
                {catalogoVisivel.map((c) => {
                  const marcado = selecionadasSet.has(c.id);
                  const catLabel = c.categoria_tipo
                    ? CATEGORIA_MAP.get(c.categoria_tipo as never)?.label
                    : null;
                  const ndInfo = c.faixa_nd ? ND_MAP.get(c.faixa_nd as never) : null;
                  return (
                    <label key={c.id} className="bestiary-reuse-item">
                      <input
                        type="checkbox"
                        checked={marcado}
                        disabled={reutilizando}
                        onChange={(e) =>
                          setSelecionadasReuso((atual) =>
                            e.target.checked
                              ? [...atual, c.id]
                              : atual.filter((id) => id !== c.id),
                          )
                        }
                      />
                      <span className="bestiary-reuse-name">
                        {formatarNomePadronizado(c.nome, c.localizacao_faccao)}
                      </span>
                      <span className="bestiary-reuse-meta">
                        {TIPO_LABEL[c.tipo]}
                        {catLabel ? ` · ${catLabel}` : ""}
                        {ndInfo ? ` · ${ndInfo.faixa}` : ""}
                      </span>
                    </label>
                  );
                })}
              </div>

              <label className="bestiary-check">
                <input
                  type="checkbox"
                  checked={revelarAoReutilizar}
                  onChange={(e) => setRevelarAoReutilizar(e.target.checked)}
                  disabled={reutilizando}
                />
                Já revelar aos jogadores ao importar
              </label>

              <div className="bestiary-actions">
                <button
                  type="submit"
                  className="bestiary-button"
                  disabled={reutilizando || selecionadasReuso.length === 0}
                >
                  {reutilizando ? "Importando..." : "Reutilizar selecionadas"}
                </button>
                <button
                  type="button"
                  className="bestiary-button ghost"
                  onClick={() => setMostrarCatalogoReuso(false)}
                  disabled={reutilizando}
                >
                  Cancelar
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {isMaster && mostrarFormulario && (
        <form className="bestiary-form" onSubmit={enviar}>
          <div className="bestiary-form-header">
            <h2>{editandoId ? "Editar criatura" : "Nova criatura"}</h2>
            <button
              type="button"
              className="bestiary-button ghost small"
              onClick={limparFormulario}
            >
              Fechar
            </button>
          </div>

          <fieldset className="bestiary-form-section">
            <legend>1. Identidade &amp; Localização</legend>
            <div className="bestiary-grid two-one">
              <label>
                Nome
                <input
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                  maxLength={80}
                />
              </label>
              <label>
                Tipo
                <select
                  value={form.tipo}
                  onChange={(e) => setForm({ ...form, tipo: e.target.value as CriaturaTipo })}
                >
                  <option value="inimigo">Inimigo</option>
                  <option value="boss">Chefe</option>
                  <option value="npc">NPC</option>
                </select>
              </label>
              <label>
                Localização ou Facção (opcional)
                <input
                  value={form.localizacao_faccao ?? ""}
                  onChange={(e) => setForm({ ...form, localizacao_faccao: e.target.value })}
                  placeholder="Ex: Cidade Capital, Guilda dos Ladrões"
                  maxLength={80}
                />
              </label>
            </div>
            {form.localizacao_faccao?.trim() && form.nome.trim() && (
              <p className="bestiary-tag-preview">
                Identificação rápida:{" "}
                <strong>{formatarNomePadronizado(form.nome, form.localizacao_faccao)}</strong>
              </p>
            )}
          </fieldset>

          <fieldset className="bestiary-form-section">
            <legend>2. Classificação &amp; Combate (opcional)</legend>
            <div className="bestiary-grid three">
              <label>
                Categoria (Tipo de Criatura)
                <select
                  value={form.categoria_tipo ?? ""}
                  onChange={(e) =>
                    setForm({ ...form, categoria_tipo: e.target.value || null })
                  }
                >
                  <option value="">Não definida</option>
                  {CATEGORIAS_TIPO.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.id.slice(0, 2)} · {cat.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Nível de Desafio (ND)
                <select
                  value={form.faixa_nd ?? ""}
                  onChange={(e) => setForm({ ...form, faixa_nd: e.target.value || null })}
                >
                  <option value="">Não definido</option>
                  {FAIXAS_ND.map((nd) => (
                    <option key={nd.id} value={nd.id}>
                      {nd.label} ({nd.faixa})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Bioma ou Região
                <select
                  value={form.bioma ?? ""}
                  onChange={(e) => setForm({ ...form, bioma: e.target.value || null })}
                >
                  <option value="">Não definido</option>
                  {BIOMAS_REGIAO.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.id.slice(0, 2)} · {b.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="bestiary-grid two">
              <label>
                Nível de ameaça
                <input
                  value={form.nivel_ameaca ?? ""}
                  onChange={(e) => setForm({ ...form, nivel_ameaca: e.target.value })}
                  placeholder="Ex: ND 02"
                  maxLength={20}
                />
              </label>
              <label>
                Vida
                <input
                  type="number"
                  min={0}
                  value={form.vida ?? ""}
                  onChange={(e) =>
                    setForm({ ...form, vida: e.target.value === "" ? null : Number(e.target.value) })
                  }
                />
              </label>
            </div>
          </fieldset>

          <fieldset className="bestiary-form-section">
            <legend>3. Detalhes, Táticas &amp; Imagem</legend>
            <label>
              Descrição
              <textarea
                rows={3}
                value={form.descricao ?? ""}
                onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              />
            </label>
            <div className="bestiary-grid two">
              <label>
                Ataques
                <textarea
                  rows={2}
                  value={form.ataques ?? ""}
                  onChange={(e) => setForm({ ...form, ataques: e.target.value })}
                />
              </label>
              <label>
                Fraquezas
                <textarea
                  rows={2}
                  value={form.fraquezas ?? ""}
                  onChange={(e) => setForm({ ...form, fraquezas: e.target.value })}
                />
              </label>
            </div>

            <div className="bestiary-image-field">
              <label htmlFor="bestiary-imagem">Imagem (JPG, PNG, WEBP ou GIF · até 2 MB)</label>
              <input
                id="bestiary-imagem"
                ref={inputArquivoRef}
                type="file"
                accept={IMAGEM_TIPOS_ACEITOS.join(",")}
                onChange={aoEscolherImagem}
              />
              {imagemExibida && (
                <div className="bestiary-image-preview">
                  <img src={imagemExibida} alt="Prévia da criatura" />
                  <button type="button" className="bestiary-button danger" onClick={aoRemoverImagem}>
                    Remover imagem
                  </button>
                </div>
              )}
            </div>
          </fieldset>

          <div className="bestiary-form-footer">
            <label className="bestiary-check">
              <input
                type="checkbox"
                checked={form.visivel}
                onChange={(e) => setForm({ ...form, visivel: e.target.checked })}
              />
              Revelada aos jogadores
            </label>
            <div className="bestiary-actions">
              <button type="submit" className="bestiary-button" disabled={salvando}>
                {salvando ? "Salvando..." : editandoId ? "Salvar alterações" : "Cadastrar criatura"}
              </button>
              <button type="button" className="bestiary-button ghost" onClick={limparFormulario}>
                Cancelar
              </button>
            </div>
          </div>
        </form>
      )}

      <section className="bestiary-organizer" aria-label="Organização do Bestiário">
        <div className="bestiary-organizer-top">
          <div className="bestiary-mode-tabs" role="tablist" aria-label="Modo de organização">
            <button
              type="button"
              role="tab"
              aria-selected={modoOrganizacao === "tipo"}
              className={`bestiary-tab ${modoOrganizacao === "tipo" ? "active" : ""}`}
              onClick={() => mudarModoOrganizacao("tipo")}
            >
              1. Por Tipo (Recomendado)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modoOrganizacao === "nd"}
              className={`bestiary-tab ${modoOrganizacao === "nd" ? "active" : ""}`}
              onClick={() => mudarModoOrganizacao("nd")}
            >
              2. Por Nível (ND)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modoOrganizacao === "bioma"}
              className={`bestiary-tab ${modoOrganizacao === "bioma" ? "active" : ""}`}
              onClick={() => mudarModoOrganizacao("bioma")}
            >
              3. Por Bioma
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modoOrganizacao === "npc"}
              className={`bestiary-tab ${modoOrganizacao === "npc" ? "active" : ""}`}
              onClick={() => mudarModoOrganizacao("npc")}
            >
              NPCs por Local/Facção
            </button>
          </div>

          <div className="bestiary-organizer-filters">
            {isMaster && (
              <select
                aria-label="Filtrar por visibilidade"
                className="bestiary-visibility-select"
                value={filtroVisibilidade}
                onChange={(e) =>
                  setFiltroVisibilidade(e.target.value as "todas" | "reveladas" | "ocultas")
                }
              >
                <option value="todas">Todas</option>
                <option value="reveladas">Reveladas</option>
                <option value="ocultas">Ocultas</option>
              </select>
            )}
            <input
              type="search"
              className="bestiary-search"
              aria-label="Buscar no Bestiário"
              placeholder="Buscar por nome, [Localização], facção ou bioma..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
        </div>

        {opcoesSubfiltro.length > 0 && (
          <div className="bestiary-subfilters">
            <button
              type="button"
              className={`bestiary-pill ${subfiltro === "todas" ? "active" : ""}`}
              onClick={() => setSubfiltro("todas")}
            >
              Todas ({criaturasFiltradas.length})
            </button>
            {opcoesSubfiltro.map((op) => (
              <button
                key={op.id}
                type="button"
                className={`bestiary-pill ${subfiltro === op.id ? "active" : ""}`}
                onClick={() => setSubfiltro(op.id)}
              >
                {op.label} ({op.count})
              </button>
            ))}
          </div>
        )}

        <details className="bestiary-comparison">
          <summary>Comparação rápida e padrão de NPCs</summary>
          <div className="bestiary-comparison-body">
            <table>
              <thead>
                <tr>
                  <th>Método</th>
                  <th>Melhor para...</th>
                  <th>Ponto fraco</th>
                </tr>
              </thead>
              <tbody>
                {COMPARACAO_METODOS.map((linha) => (
                  <tr key={linha.modo}>
                    <td>
                      <button
                        type="button"
                        className="bestiary-link-btn"
                        onClick={() => mudarModoOrganizacao(linha.modo)}
                      >
                        {linha.metodo}
                      </button>
                    </td>
                    <td>{linha.melhorPara}</td>
                    <td>{linha.pontoFraco}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="bestiary-npc-tip">
              <strong>Dica para NPCs:</strong> use o campo <em>Localização ou Facção</em> para
              encontrar rápido quando os jogadores viajarem: ex.{" "}
              <code>[Cidade Capital] Ferreiro Borgin</code>,{" "}
              <code>[Guilda dos Ladrões] Mestre Vex</code>,{" "}
              <code>[Genérico - ND 02] Capitão da Guarda</code>.
            </p>
          </div>
        </details>
      </section>

      {loading ? (
        <p role="status">Folheando o Bestiário...</p>
      ) : criaturas.length === 0 ? (
        <p className="bestiary-empty">
          {isMaster
            ? "Nenhuma criatura cadastrada ainda."
            : "O Mestre ainda não revelou nenhuma criatura."}
        </p>
      ) : grupos.length === 0 ? (
        <p className="bestiary-empty">
          Nenhuma criatura encontrada para esse filtro.
        </p>
      ) : (
        <div className="bestiary-groups">
          {grupos.map((grupo) => (
            <section key={grupo.id} className="bestiary-group">
              <header className="bestiary-group-header">
                <div>
                  <h2>{grupo.titulo}</h2>
                  {grupo.subtitulo && <p>{grupo.subtitulo}</p>}
                </div>
                <span className="bestiary-group-count">{grupo.itens.length}</span>
              </header>
              <ul className="bestiary-list">
                {grupo.itens.map((c) => {
                  const catInfo = c.categoria_tipo
                    ? CATEGORIA_MAP.get(c.categoria_tipo as never)
                    : undefined;
                  const ndInfo = c.faixa_nd ? ND_MAP.get(c.faixa_nd as never) : undefined;
                  const biomaInfo = c.bioma ? BIOMA_MAP.get(c.bioma as never) : undefined;

                  return (
                    <li key={c.id} className={`bestiary-card tipo-${c.tipo}`}>
                      {c.imagem_url && (
                        <img
                          className="bestiary-card-img"
                          src={c.imagem_url}
                          alt={`Imagem de ${c.nome}`}
                          loading="lazy"
                        />
                      )}
                      <header className="bestiary-card-header">
                        <div className="bestiary-card-title-row">
                          <h3>
                            {c.localizacao_faccao?.trim() && (
                              <span className="bestiary-location-tag">
                                [{c.localizacao_faccao.trim()}]
                              </span>
                            )}{" "}
                            {c.nome}
                          </h3>
                          {isMaster && (
                            <em className={`bestiary-status-pill ${c.visivel ? "revealed" : "secret"}`}>
                              {c.visivel ? "Revelada" : "Oculta"}
                            </em>
                          )}
                        </div>
                        <div className="bestiary-stat-strip">
                          <span className={`bestiary-stat-type tipo-${c.tipo}`}>
                            {TIPO_LABEL[c.tipo]}
                          </span>
                          {c.nivel_ameaca && (
                            <span className="bestiary-stat-chip">
                              Ameaça <strong>{c.nivel_ameaca}</strong>
                            </span>
                          )}
                          {c.vida !== null && (
                            <span className="bestiary-stat-chip">
                              Vida <strong>{c.vida}</strong>
                            </span>
                          )}
                        </div>
                        {(catInfo || ndInfo || biomaInfo) && (
                          <div className="bestiary-badges">
                            {catInfo && <span className="bestiary-badge cat">{catInfo.label}</span>}
                            {ndInfo && <span className="bestiary-badge nd">{ndInfo.faixa}</span>}
                            {biomaInfo && <span className="bestiary-badge bioma">{biomaInfo.label}</span>}
                          </div>
                        )}
                      </header>
                      <div className="bestiary-card-body">
                        {c.descricao && <p className="bestiary-card-desc">{c.descricao}</p>}
                        {c.ataques && (
                          <div className="bestiary-callout attack">
                            <strong>Ataques</strong>
                            <p>{c.ataques}</p>
                          </div>
                        )}
                        {c.fraquezas && (
                          <div className="bestiary-callout weakness">
                            <strong>Fraquezas</strong>
                            <p>{c.fraquezas}</p>
                          </div>
                        )}
                      </div>
                      {isMaster && (
                        <div className="bestiary-actions bestiary-card-footer">
                          <button
                            type="button"
                            className="bestiary-button ghost"
                            onClick={() => editar(c)}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            className="bestiary-button ghost"
                            onClick={() => void alternar(c)}
                          >
                            {c.visivel ? "Ocultar" : "Revelar"}
                          </button>
                          <button
                            type="button"
                            className="bestiary-button danger bestiary-delete-btn"
                            onClick={() => void excluir(c)}
                          >
                            Excluir
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
