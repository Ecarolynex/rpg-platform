export interface CreditHero {
  id: string;
  name: string;
  role: string;
  title: string;
  image: string;
  imageAlt: string;
}

const baseUrl = import.meta.env.BASE_URL || "/";

function creditImagePath(filename: string): string {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}images/creditos/${filename}`;
}

export const CREDIT_HEROES: CreditHero[] = [
  {
    id: "ygor",
    name: "Ygor",
    role: "Grão-Mestre • Mago",
    title: "Guardião deste universo.",
    image: creditImagePath("ygor-cutout.png"),
    imageAlt: "Ygor, Grão-Mestre e Mago, ilustração de corpo inteiro",
  },
  {
    id: "gean",
    name: "Geann",
    role: "Desenvolvedor",
    title: "Forjador de sistemas e runas digitais.",
    image: creditImagePath("gean-cutout.png"),
    imageAlt: "Geann, Desenvolvedor, ilustração de corpo inteiro",
  },
  {
    id: "yasmin",
    name: "Yasmin",
    role: "Desenvolvedora",
    title: "Arquiteta de encantamentos e interfaces.",
    image: creditImagePath("yasmin-cutout.png"),
    imageAlt: "Yasmin, Desenvolvedora, ilustração de corpo inteiro",
  },
  {
    id: "bryan",
    name: "Bryan",
    role: "Desenvolvedor",
    title: "Guardião da estrutura e engenharia arcana.",
    image: creditImagePath("bryan-cutout.png"),
    imageAlt: "Bryan, Desenvolvedor, ilustração de corpo inteiro",
  },
];
