import { supabase } from "./supabase";

export type CriaturaTipo = "inimigo" | "boss" | "npc";

export type CategoriaTipo =
  | "01_Humanoides"
  | "02_Feras_e_Animais"
  | "03_Mortos_Vivos"
  | "04_Monstruosidades_e_Aberracoes"
  | "05_Elementais_e_Constructos"
  | "06_Extraplanares"
  | "07_Dragoes_e_Chefes";

export type FaixaND =
  | "01_Nivel_Baixo"
  | "02_Nivel_Medio"
  | "03_Nivel_Alto"
  | "04_Epico_e_Mortal";

export type BiomaRegiao =
  | "01_Urbano_e_Subterraneo"
  | "02_Florestas_e_Pantanos"
  | "03_Montanhas_e_Cavernas"
  | "04_Desertos_e_Planicies"
  | "05_Aquatico";

export type ModoOrganizacao = "tipo" | "nd" | "bioma" | "npc";

export const CATEGORIAS_TIPO: ReadonlyArray<{
  id: CategoriaTipo;
  label: string;
  exemplos: string;
}> = [
  {
    id: "01_Humanoides",
    label: "Humanoides",
    exemplos: "Bandidos, guardas, cultistas, goblins, orcs.",
  },
  {
    id: "02_Feras_e_Animais",
    label: "Feras e Animais",
    exemplos: "Lobos, ursos, aranhas gigantes, montarias.",
  },
  {
    id: "03_Mortos_Vivos",
    label: "Mortos-Vivos",
    exemplos: "Esqueletos, zumbis, vampiros, fantasmas.",
  },
  {
    id: "04_Monstruosidades_e_Aberracoes",
    label: "Monstruosidades e Aberrações",
    exemplos: "Criaturas mágicas, mutantes, horrores cósmicos.",
  },
  {
    id: "05_Elementais_e_Constructos",
    label: "Elementais e Constructos",
    exemplos: "Golens, espíritos da natureza, estátuas animadas.",
  },
  {
    id: "06_Extraplanares",
    label: "Extraplanares",
    exemplos: "Demônios, anjos, fadas, entidades de outras dimensões.",
  },
  {
    id: "07_Dragoes_e_Chefes",
    label: "Dragões e Chefes",
    exemplos: "Criaturas colossais ou inimigos únicos de final de arco.",
  },
];

export const FAIXAS_ND: ReadonlyArray<{
  id: FaixaND;
  label: string;
  faixa: string;
  descricao: string;
}> = [
  {
    id: "01_Nivel_Baixo",
    label: "Nível Baixo",
    faixa: "ND 0 a 2",
    descricao: "Inimigos iniciais e lacaios fracos.",
  },
  {
    id: "02_Nivel_Medio",
    label: "Nível Médio",
    faixa: "ND 3 a 6",
    descricao: "Ameaças padrão para grupos já equipados.",
  },
  {
    id: "03_Nivel_Alto",
    label: "Nível Alto",
    faixa: "ND 7 a 12",
    descricao: "Monstros perigosos que exigem estratégia.",
  },
  {
    id: "04_Epico_e_Mortal",
    label: "Épico e Mortal",
    faixa: "ND 13+",
    descricao: "Ameaças de fim de campanha.",
  },
];

export const BIOMAS_REGIAO: ReadonlyArray<{
  id: BiomaRegiao;
  label: string;
  exemplos: string;
}> = [
  {
    id: "01_Urbano_e_Subterraneo",
    label: "Urbano e Subterrâneo",
    exemplos: "Esgotos, tavernas, masmorras, ruínas.",
  },
  {
    id: "02_Florestas_e_Pantanos",
    label: "Florestas e Pântanos",
    exemplos: "Matas fechadas, selvas, pântanos sombrios.",
  },
  {
    id: "03_Montanhas_e_Cavernas",
    label: "Montanhas e Cavernas",
    exemplos: "Picos gelados, minas abandonadas, vulcões.",
  },
  {
    id: "04_Desertos_e_Planicies",
    label: "Desertos e Planícies",
    exemplos: "Estradas, savanas, terras áridas.",
  },
  {
    id: "05_Aquatico",
    label: "Aquático",
    exemplos: "Rios, oceanos, ilhas e navios.",
  },
];

export const COMPARACAO_METODOS: ReadonlyArray<{
  modo: ModoOrganizacao;
  metodo: string;
  melhorPara: string;
  pontoFraco: string;
}> = [
  {
    modo: "tipo",
    metodo: "Por Tipo (Recomendado)",
    melhorPara: "Encontrar rápido algo que você já tem em mente.",
    pontoFraco: "Não mostra se o monstro é forte ou fraco de cara.",
  },
  {
    modo: "nd",
    metodo: "Por Nível (ND)",
    melhorPara: "Montar combates equilibrados de última hora.",
    pontoFraco: "Mistura criaturas sem relação temática na mesma pasta.",
  },
  {
    modo: "bioma",
    metodo: "Por Bioma",
    melhorPara: "Gerar encontros aleatórios durante viagens.",
    pontoFraco: "Muitos monstros vivem em vários lugares (ex: lobos ou bandidos).",
  },
];

export function formatarNomePadronizado(
  nome: string,
  localizacaoFaccao?: string | null,
): string {
  const nomeLimpo = nome.trim();
  const tag = localizacaoFaccao?.trim();
  return tag ? `[${tag}] ${nomeLimpo}` : nomeLimpo;
}

export interface Criatura {
  id: string;
  campanha_id: string;
  nome: string;
  tipo: CriaturaTipo;
  categoria_tipo?: string | null;
  faixa_nd?: string | null;
  bioma?: string | null;
  localizacao_faccao?: string | null;
  nivel_ameaca: string | null;
  vida: number | null;
  descricao: string | null;
  ataques: string | null;
  fraquezas: string | null;
  imagem_url: string | null;
  visivel: boolean;
  criado_em: string;
}

export type CriaturaInput = Pick<
  Criatura,
  | "nome"
  | "tipo"
  | "categoria_tipo"
  | "faixa_nd"
  | "bioma"
  | "localizacao_faccao"
  | "nivel_ameaca"
  | "vida"
  | "descricao"
  | "ataques"
  | "fraquezas"
  | "imagem_url"
  | "visivel"
>;

const BUCKET = "bestiario";
export const IMAGEM_TIPOS_ACEITOS = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const IMAGEM_TAMANHO_MAX = 2 * 1024 * 1024; // 2 MB

function mensagem(error: { message?: string } | null, padrao: string) {
  return new Error(error?.message || padrao);
}

// O Mestre recebe todas; jogadores recebem só as reveladas (garantido pela RLS).
export async function listarBestiario(campanhaId: string): Promise<Criatura[]> {
  const { data, error } = await supabase
    .from("bestiario")
    .select("*")
    .eq("campanha_id", campanhaId)
    .order("nome", { ascending: true });

  if (error) throw mensagem(error, "Não foi possível carregar o Bestiário.");
  return (data ?? []) as Criatura[];
}

// Lista criaturas de todas as campanhas acessíveis ao usuário para reutilização.
export async function listarCatalogoBestiario(): Promise<Criatura[]> {
  const { data, error } = await supabase
    .from("bestiario")
    .select("*")
    .order("nome", { ascending: true });

  if (error) throw mensagem(error, "Não foi possível carregar o catálogo do Bestiário.");
  return (data ?? []) as Criatura[];
}

export async function enviarImagemCriatura(campanhaId: string, arquivo: File): Promise<string> {
  if (!IMAGEM_TIPOS_ACEITOS.includes(arquivo.type)) {
    throw new Error("Formato inválido. Use JPG, PNG, WEBP ou GIF.");
  }
  if (arquivo.size > IMAGEM_TAMANHO_MAX) {
    throw new Error("A imagem deve ter no máximo 2 MB.");
  }

  const extensao = arquivo.name.split(".").pop()?.toLowerCase() || "png";
  const caminho = `${campanhaId}/${crypto.randomUUID()}.${extensao}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, arquivo, { contentType: arquivo.type, upsert: false });
  if (error) throw mensagem(error, "Não foi possível enviar a imagem.");

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(caminho);
  return data.publicUrl;
}

// Melhor esforço: se falhar, não bloqueia o fluxo principal.
export async function removerImagemCriatura(url: string | null | undefined): Promise<void> {
  if (!url) return;
  const marcador = `/object/public/${BUCKET}/`;
  const indice = url.indexOf(marcador);
  if (indice === -1) return;
  const caminho = decodeURIComponent(url.slice(indice + marcador.length).split("?")[0]);
  await supabase.storage.from(BUCKET).remove([caminho]);
}

export async function salvarCriatura(
  campanhaId: string,
  dados: CriaturaInput,
  id?: string,
): Promise<void> {
  if (id) {
    const { error } = await supabase.from("bestiario").update(dados).eq("id", id);
    if (error) throw mensagem(error, "Não foi possível atualizar a criatura.");
    return;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Usuário não autenticado.");

  const { error } = await supabase
    .from("bestiario")
    .insert({ ...dados, campanha_id: campanhaId, criado_por: user.id });
  if (error) throw mensagem(error, "Não foi possível cadastrar a criatura.");
}

export async function reutilizarCriaturaNaCampanha(
  campanhaId: string,
  criatura: Criatura,
  visivel = false,
): Promise<void> {
  await salvarCriatura(campanhaId, {
    nome: criatura.nome,
    tipo: criatura.tipo,
    categoria_tipo: criatura.categoria_tipo ?? null,
    faixa_nd: criatura.faixa_nd ?? null,
    bioma: criatura.bioma ?? null,
    localizacao_faccao: criatura.localizacao_faccao ?? null,
    nivel_ameaca: criatura.nivel_ameaca,
    vida: criatura.vida,
    descricao: criatura.descricao,
    ataques: criatura.ataques,
    fraquezas: criatura.fraquezas,
    imagem_url: criatura.imagem_url,
    visivel,
  });
}

export async function alternarVisibilidadeCriatura(
  id: string,
  visivel: boolean,
): Promise<void> {
  const { error } = await supabase.from("bestiario").update({ visivel }).eq("id", id);
  if (error) throw mensagem(error, "Não foi possível alterar a visibilidade.");
}

export async function excluirCriatura(id: string): Promise<void> {
  const { error } = await supabase.from("bestiario").delete().eq("id", id);
  if (error) throw mensagem(error, "Não foi possível excluir a criatura.");
}
