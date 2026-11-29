import { useEffect, useMemo, useRef, useState } from "react";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export type WasteCategoryId =
  | "eletronicos"
  | "pilhas"
  | "oleo"
  | "moveis_entulho"
  | "recicaveis";

export type Accepts = Record<WasteCategoryId, boolean> & { gesso: boolean };

export interface DropOffPoint {
  id: string;
  name: string;
  address: string;
  district: string;
  subprefecture?: string;
  lat: number | null;
  lng: number | null;
  hoursText: string;
  opensAt?: string;
  closesAt?: string;
  phone?: string;
  accepts: Accepts;
  verifiedAt?: string;
  source: "prefeitura" | "osm" | "gestora" | "varejo" | "cooperativa";
}

interface CategoryConfig {
  id: WasteCategoryId;
  label: string;
  icon: string;
  hint: string;
  warnings: string[];
  preparation: string;
  knowledgeNote: string;
}

interface UserProfile {
  name: string;
  email: string;
  lgpdAcceptedAt: string;
}

interface VisitRecord {
  pointId: string;
  pointName: string;
  district: string;
  categoryId: WasteCategoryId;
  visits: number;
  lastVisitAt: string;
}

interface CaretakerRule {
  id: string;
  title: string;
  impact: string;
  actionStep: string;
}

export interface SmartAd {
  id: number | string;
  sponsor_name: string;
  title: string;
  description: string;
  cta_text: string;
  url: string;
  tags: string[];
  active: boolean;
  impressions: number;
  clicks: number;
}

export interface QuizAnswerMap {
  frequency?: "raro" | "mensal" | "frequente";
  hasHazardousOrBattery?: "sim" | "nao";
  goal?: "descarte_seguro" | "reuso_economia" | "aprender";
}

export interface ContextualAdMatch {
  ad: SmartAd;
  score: number;
  reasons: string[];
}

const STORAGE_KEYS = {
  user: "ecopointdesc_user_v1",
  visits: "ecopointdesc_visits_v1",
  smartAds: "ecopointdesc_smart_ads_cache_v1",
};

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

export const DEFAULT_SMART_ADS: SmartAd[] = [
  {
    id: "fallback-eletronicos",
    sponsor_name: "Apoio Economia Circular",
    title: "Destinação Segura de Eletrônicos e Baterias",
    description:
      "Apague dados pessoais quando possível e encaminhe para pontos adequados de logística reversa.",
    cta_text: "Ver orientação",
    url: "https://greeneletron.org.br",
    tags: ["eletronicos", "pilhas", "logistica_reversa"],
    active: true,
    impressions: 0,
    clicks: 0,
  },
  {
    id: "fallback-oleo",
    sponsor_name: "Apoio Água Limpa",
    title: "Óleo de Cozinha Usado: Nunca no Ralo",
    description:
      "Espere esfriar, armazene em garrafa PET bem fechada e leve a um ponto de coleta.",
    cta_text: "Saiba mais",
    url: "https://www.gov.br/mma/pt-br",
    tags: ["oleo", "descarte_seguro", "recicaveis"],
    active: true,
    impressions: 0,
    clicks: 0,
  },
  {
    id: "fallback-reciclaveis",
    sponsor_name: "Zelador da Ecologia",
    title: "Triagem Limpa e Seca Aumenta o Aproveitamento",
    description:
      "Remova o excesso de resíduos orgânicos para evitar contaminação de papel, vidro e plástico.",
    cta_text: "Guia de preparo",
    url: "https://www.gov.br/mma/pt-br",
    tags: ["recicaveis", "reuso_economia", "aprender"],
    active: true,
    impressions: 0,
    clicks: 0,
  },
];

function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}

export function selectBestContextualAd(params: {
  ads: SmartAd[];
  selectedCategory?: WasteCategoryId | string | null;
  quizAnswers?: QuizAnswerMap;
}): ContextualAdMatch | null {
  const { ads, selectedCategory, quizAnswers = {} } = params;
  const activeAds = ads.filter((item) => item.active);

  if (activeAds.length === 0) {
    return null;
  }

  const tagWeights = new Map<string, { points: number; reasons: string[] }>();

  const addWeight = (rawTag: string, points: number, reason: string) => {
    const tag = normalizeTag(rawTag);
    if (!tag) return;
    const current = tagWeights.get(tag) ?? { points: 0, reasons: [] };
    current.points += points;
    if (!current.reasons.includes(reason)) {
      current.reasons.push(reason);
    }
    tagWeights.set(tag, current);
  };

  if (selectedCategory) {
    const cat = normalizeTag(String(selectedCategory));
    addWeight(cat, 5, `Categoria: ${cat}`);
    if (cat === "eletronicos") {
      addWeight("logistica_reversa", 2, `Categoria: ${cat}`);
    }
    if (cat === "oleo") {
      addWeight("descarte_seguro", 2, `Categoria: ${cat}`);
    }
    if (cat === "pilhas") {
      addWeight("logistica_reversa", 2, `Categoria: ${cat}`);
    }
  }

  if (quizAnswers.hasHazardousOrBattery === "sim") {
    addWeight("pilhas", 4, "Quiz: item com bateria/risco");
    addWeight("eletronicos", 3, "Quiz: item com bateria/risco");
    addWeight("logistica_reversa", 3, "Quiz: item com bateria/risco");
  }

  if (quizAnswers.frequency === "frequente") {
    addWeight("recicaveis", 3, "Quiz: descarte frequente");
    addWeight("reuso_economia", 2, "Quiz: descarte frequente");
  }

  if (quizAnswers.goal === "descarte_seguro") {
    addWeight("descarte_seguro", 3, "Quiz: foco em descarte seguro");
  } else if (quizAnswers.goal === "reuso_economia") {
    addWeight("reuso_economia", 3, "Quiz: foco em reuso e economia");
  } else if (quizAnswers.goal === "aprender") {
    addWeight("aprender", 3, "Quiz: foco em aprender triagem");
  }

  let bestMatch: ContextualAdMatch | null = null;

  for (const ad of activeAds) {
    let score = 0;
    const matchedReasons: string[] = [];

    for (const rawAdTag of ad.tags ?? []) {
      const entry = tagWeights.get(normalizeTag(rawAdTag));
      if (entry) {
        score += entry.points;
        for (const r of entry.reasons) {
          if (!matchedReasons.includes(r)) {
            matchedReasons.push(r);
          }
        }
      }
    }

    const tieBreaker =
      score > 0
        ? score - (ad.impressions ?? 0) * 0.001
        : -(ad.impressions ?? 0) * 0.001;

    const currentBestTieBreaker = bestMatch
      ? bestMatch.score > 0
        ? bestMatch.score - (bestMatch.ad.impressions ?? 0) * 0.001
        : -(bestMatch.ad.impressions ?? 0) * 0.001
      : -Infinity;

    if (!bestMatch || tieBreaker > currentBestTieBreaker) {
      bestMatch = {
        ad,
        score,
        reasons:
          matchedReasons.length > 0
            ? matchedReasons
            : ["Apoio geral ao consumo responsável"],
      };
    }
  }

  return bestMatch;
}

export function useAdminAuth() {
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  async function checkAdminPermission(userId: string): Promise<boolean> {
    if (!supabase) return false;

    const { data, error } = await supabase
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) return false;
    return Boolean(data?.user_id);
  }

  useEffect(() => {
    if (!supabase) {
      setLoadingAuth(false);
      return;
    }

    let active = true;

    async function syncSession() {
      const { data } = await supabase!.auth.getSession();
      if (!active) return;

      const currentUser = data.session?.user ?? null;
      setAdminUser(currentUser);

      if (currentUser) {
        const allowed = await checkAdminPermission(currentUser.id);
        if (!active) return;
        setIsAdmin(allowed);
      } else {
        setIsAdmin(false);
      }

      setLoadingAuth(false);
    }

    void syncSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void (async () => {
        if (!active) return;
        const currentUser = session?.user ?? null;
        setAdminUser(currentUser);

        if (currentUser) {
          const allowed = await checkAdminPermission(currentUser.id);
          if (!active) return;
          setIsAdmin(allowed);
        } else {
          setIsAdmin(false);
        }
      })();
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signInAdmin(email: string, password: string): Promise<boolean> {
    setAuthError(null);

    if (!supabase) {
      setAuthError("Variáveis VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY não configuradas.");
      return false;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.user) {
      setAuthError(error?.message ?? "Falha ao autenticar.");
      return false;
    }

    const allowed = await checkAdminPermission(data.user.id);
    if (!allowed) {
      await supabase.auth.signOut();
      setIsAdmin(false);
      setAdminUser(null);
      setAuthError("Este usuário não está autorizado na tabela admin_users.");
      return false;
    }

    setAdminUser(data.user);
    setIsAdmin(true);
    return true;
  }

  async function signOutAdmin() {
    setAuthError(null);
    if (!supabase) return;
    await supabase.auth.signOut();
    setAdminUser(null);
    setIsAdmin(false);
  }

  return {
    adminUser,
    isAdmin,
    loadingAuth,
    authError,
    signInAdmin,
    signOutAdmin,
  };
}

export const ECOLOGY_KNOWLEDGE_BASE: CaretakerRule[] = [
  {
    id: "kb-1",
    title: "Prevenção de contaminação hídrica e do solo",
    impact: "Óleo de cozinha descartado incorretamente pode contaminar água e obstruir tubulações.",
    actionStep: "Espere esfriar, evite resíduos sólidos e armazene em garrafa PET bem fechada.",
  },
  {
    id: "kb-2",
    title: "Risco químico e térmico em pilhas e baterias",
    impact: "Componentes internos e baterias danificadas apresentam risco de vazamento e curto-circuito.",
    actionStep: "Nunca coloque no lixo comum nem no reciclável; se houver dano ou estufamento, leve em recipiente separado.",
  },
  {
    id: "kb-3",
    title: "Triagem limpa e segura de recicláveis",
    impact: "Materiais sujos ou itens cortantes sem proteção dificultam a triagem e reduzem o reaproveitamento.",
    actionStep: "Remova excesso de resíduos orgânicos, embale vidros quebrados com segurança e não misture rejeitos.",
  },
  {
    id: "kb-4",
    title: "Descarte responsável de volumosos, poda e entulho",
    impact: "O depósito irregular em vias ou áreas públicas gera transtornos urbanos e riscos ambientais.",
    actionStep: "Separe o material, respeite os limites da unidade receptora ou utilize serviço licenciado para maiores volumes.",
  },
];

export const CATEGORIES: CategoryConfig[] = [
  {
    id: "eletronicos",
    label: "Eletrônicos",
    icon: "📱",
    hint: "Celular, notebook, TV, cabos, pequenos eletrodomésticos",
    warnings: ["Ecoponto municipal comum nem sempre recebe eletrônico"],
    preparation: "Apague os dados do aparelho e não abra a carcaça.",
    knowledgeNote: "Priorize pontos habilitados, logística reversa ou coleta específica.",
  },
  {
    id: "pilhas",
    label: "Pilhas / Baterias",
    icon: "🔋",
    hint: "Pilhas AA/AAA e baterias de celular e notebook",
    warnings: ["Não vai para o lixo comum nem para o reciclável"],
    preparation: "Bateria estufada ou vazando: transporte em pote plástico separado.",
    knowledgeNote: "Encaminhar a coletores próprios reduz riscos ambientais e de segurança.",
  },
  {
    id: "oleo",
    label: "Óleo de cozinha",
    icon: "🛢️",
    hint: "Óleo de fritura usado, guardado em garrafa PET fechada",
    warnings: ["Não despeje na pia", "Óleo de motor tem outra rota"],
    preparation: "Espere esfriar e armazene em garrafa PET bem fechada.",
    knowledgeNote: "O armazenamento correto protege redes de esgoto e cursos d'água.",
  },
  {
    id: "moveis_entulho",
    label: "Móveis / Entulho",
    icon: "🛋️",
    hint: "Sofá, colchão, armário, poda e sobra de pequena reforma",
    warnings: ["Acima de 1 m³ exige caçamba licenciada"],
    preparation: "Desmonte o que der e separe o gesso: só algumas unidades recebem.",
    knowledgeNote: "A separação prévia facilita a destinação correta de cada tipo de resíduo.",
  },
  {
    id: "recicaveis",
    label: "Recicláveis comuns",
    icon: "♻️",
    hint: "Papel, papelão, plástico, metal, vidro e isopor",
    warnings: ["Papel higiênico, esponja, espelho e cerâmica não são recicláveis secos"],
    preparation: "Enxágue as embalagens para evitar mau cheiro e insetos.",
    knowledgeNote: "Embalagens limpas aumentam a qualidade do material reaproveitado.",
  },
];

export const DEFAULT_POINTS: DropOffPoint[] = [
  {
    id: "sa-borda-do-campo",
    name: "Estação de Coleta Recreio da Borda do Campo (Semasa)",
    address: "Estrada do Pedroso, 3001 - Recreio da Borda do Campo",
    district: "Santo André",
    lat: -23.7385,
    lng: -46.5012,
    hoursText: "Seg a Sáb, das 08h às 17h",
    opensAt: "08:00",
    closesAt: "17:00",
    accepts: {
      eletronicos: true,
      pilhas: true,
      oleo: true,
      moveis_entulho: true,
      recicaveis: true,
      gesso: false,
    },
    verifiedAt: "2026-11-26",
    source: "prefeitura",
  },
  {
    id: "sa-vila-luzita",
    name: "Estação de Coleta Ipiranga / Vila Luzita (Semasa)",
    address: "Av. Capitão Mário Toledo de Camargo, 2955 - Vila Luzita",
    district: "Santo André",
    lat: -23.6942,
    lng: -46.5058,
    hoursText: "Seg a Sáb, das 08h às 17h",
    opensAt: "08:00",
    closesAt: "17:00",
    accepts: {
      eletronicos: true,
      pilhas: true,
      oleo: true,
      moveis_entulho: true,
      recicaveis: true,
      gesso: false,
    },
    verifiedAt: "2026-11-26",
    source: "prefeitura",
  },
  {
    id: "sa-centro-varejo",
    name: "Ponto de Coleta Green Eletron — Grand Plaza / Centro",
    address: "Av. Industrial, 600 - Jardim",
    district: "Santo André",
    lat: -23.6518,
    lng: -46.5334,
    hoursText: "Seg a Sáb, das 10h às 22h",
    opensAt: "10:00",
    closesAt: "22:00",
    accepts: {
      eletronicos: true,
      pilhas: true,
      oleo: false,
      moveis_entulho: false,
      recicaveis: false,
      gesso: false,
    },
    verifiedAt: "2026-11-26",
    source: "varejo",
  },
  {
    id: "sa-parque-das-nacoes",
    name: "Estação de Coleta Antonina / Parque das Nações (Semasa)",
    address: "Rua Antonina, 1000 - Parque das Nações",
    district: "Santo André",
    lat: -23.6352,
    lng: -46.5165,
    hoursText: "Seg a Sáb, das 08h às 17h",
    opensAt: "08:00",
    closesAt: "17:00",
    accepts: {
      eletronicos: true,
      pilhas: true,
      oleo: true,
      moveis_entulho: true,
      recicaveis: true,
      gesso: false,
    },
    verifiedAt: "2026-11-26",
    source: "prefeitura",
  },
  {
    id: "sbc-ecoponto-montanhao",
    name: "Ecoponto Montanhão",
    address: "Rua Pedro Luís de Oliveira, s/n - Montanhão",
    district: "São Bernardo do Campo",
    lat: -23.7295,
    lng: -46.5262,
    hoursText: "Seg a Sáb, das 08h às 17h",
    opensAt: "08:00",
    closesAt: "17:00",
    accepts: {
      eletronicos: false,
      pilhas: false,
      oleo: false,
      moveis_entulho: true,
      recicaveis: true,
      gesso: false,
    },
    verifiedAt: "2026-11-25",
    source: "prefeitura",
  },
  {
    id: "sbc-ecoponto-ferrazopolis",
    name: "Ecoponto Ferrazópolis",
    address: "Rua Tiradentes, 1845 - Ferrazópolis",
    district: "São Bernardo do Campo",
    lat: -23.7198,
    lng: -46.5391,
    hoursText: "Seg a Sáb, das 08h às 17h",
    opensAt: "08:00",
    closesAt: "17:00",
    accepts: {
      eletronicos: false,
      pilhas: false,
      oleo: false,
      moveis_entulho: true,
      recicaveis: true,
      gesso: true,
    },
    verifiedAt: "2026-11-25",
    source: "prefeitura",
  },
  {
    id: "sbc-varejo-eletronicos",
    name: "Ponto de Coleta Green Eletron / Varejo",
    address: "Av. Brigadeiro Faria Lima, 1500 - Centro",
    district: "São Bernardo do Campo",
    lat: -23.7082,
    lng: -46.5514,
    hoursText: "Seg a Sáb, das 10h às 22h",
    opensAt: "10:00",
    closesAt: "22:00",
    accepts: {
      eletronicos: true,
      pilhas: true,
      oleo: false,
      moveis_entulho: false,
      recicaveis: false,
      gesso: false,
    },
    verifiedAt: "2026-11-25",
    source: "varejo",
  },
  {
    id: "sbc-coleta-oleo",
    name: "Coleta de Óleo - Mercado / Cooperativa Local",
    address: "Estrada Galvão Bueno, 4800 - Batistini",
    district: "São Bernardo do Campo",
    lat: -23.7511,
    lng: -46.5589,
    hoursText: "Seg a Sáb, das 08h às 20h",
    opensAt: "08:00",
    closesAt: "20:00",
    accepts: {
      eletronicos: false,
      pilhas: true,
      oleo: true,
      moveis_entulho: false,
      recicaveis: true,
      gesso: false,
    },
    verifiedAt: "2026-11-25",
    source: "cooperativa",
  },
  {
    id: "sp-ecoponto-liberdade",
    name: "Ecoponto Liberdade / Glicério",
    address: "Praça Ministro Costa e Silva, s/n - Liberdade",
    district: "São Paulo",
    lat: -23.5562,
    lng: -46.6289,
    hoursText: "Seg a Sáb, das 06h às 22h",
    opensAt: "06:00",
    closesAt: "22:00",
    accepts: {
      eletronicos: false,
      pilhas: false,
      oleo: false,
      moveis_entulho: true,
      recicaveis: true,
      gesso: true,
    },
    verifiedAt: "2026-11-26",
    source: "prefeitura",
  },
  {
    id: "sp-varejo-paulista",
    name: "Ponto de Coleta Eletrônicos — Av. Paulista",
    address: "Av. Paulista, 1230 - Bela Vista",
    district: "São Paulo",
    lat: -23.5632,
    lng: -46.6542,
    hoursText: "Seg a Sáb, das 10h às 22h",
    opensAt: "10:00",
    closesAt: "22:00",
    accepts: {
      eletronicos: true,
      pilhas: true,
      oleo: false,
      moveis_entulho: false,
      recicaveis: false,
      gesso: false,
    },
    verifiedAt: "2026-11-26",
    source: "varejo",
  },
];

export function acceptedMaterials(point: DropOffPoint) {
  const list: string[] = [];
  if (point.accepts.moveis_entulho) list.push("entulho (até 1 m³), móveis e podas");
  if (point.accepts.recicaveis) list.push("recicláveis secos");
  if (point.accepts.gesso) list.push("gesso");
  if (point.accepts.pilhas) list.push("pilhas e baterias");
  if (point.accepts.oleo) list.push("óleo de cozinha");
  if (point.accepts.eletronicos) list.push("eletroeletrônicos");
  return list.length > 0 ? list.join(", ") : "confirmar materiais com o operador";
}

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function isOpenNow(point: DropOffPoint, now = new Date()) {
  if (!point.opensAt || !point.closesAt) return null;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const [openH, openM] = point.opensAt.split(":").map(Number);
  const [closeH, closeM] = point.closesAt.split(":").map(Number);
  const closesEarlyToday = now.getDay() === 0;
  const closeMinutes = (closesEarlyToday ? Math.min(closeH, 18) : closeH) * 60 + closeM;
  return minutes >= openH * 60 + openM && minutes < closeMinutes;
}

export function googleMapsDirectionsUrl(point: DropOffPoint) {
  const dest =
    point.lat !== null && point.lng !== null
      ? `${point.lat},${point.lng}`
      : encodeURIComponent(`${point.name} ${point.address} ${point.district}`);
  return ["https:/", "www.google.com", "maps", "dir", `?api=1&destination=${dest}`].join("/");
}

function getCaretakerBadge(totalVisits: number) {
  if (totalVisits >= 7) {
    return { level: "Zelador da Ecologia", icon: "🌍", nextGoal: "Nível máximo alcançado!" };
  }
  if (totalVisits >= 3) {
    return {
      level: "Guardião do Bairro",
      icon: "🌿",
      nextGoal: `${7 - totalVisits} registro(s) para Zelador da Ecologia`,
    };
  }
  return {
    level: "Iniciante Consciente",
    icon: "🌱",
    nextGoal: `${3 - totalVisits} registro(s) para Guardião do Bairro`,
  };
}

export function useUserLocation() {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationLabel, setLocationLabel] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loadingCep, setLoadingCep] = useState(false);

  const requestGps = () => {
    setError(null);
    if (!("geolocation" in navigator)) {
      setError("Geolocalização não suportada pelo navegador.");
      return;
    }
    setLoadingCep(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });

        try {
          const revUrl =
            ["https:/", "photon.komoot.io", "reverse"].join("/") +
            `?lat=${lat}&lon=${lng}`;
          const res = await fetch(revUrl);
          const data = await res.json();
          const props = data.features?.[0]?.properties;
          if (props) {
            const rua = props.street || props.name || "";
            const bairro = props.district || props.suburb || "";
            const cidade = props.city || "";
            const texto = [rua, bairro, cidade].filter(Boolean).join(", ");
            setLocationLabel(texto ? `${texto} (GPS)` : "Sua localização atual (GPS)");
          } else {
            setLocationLabel("Sua localização atual (GPS)");
          }
        } catch {
          setLocationLabel("Sua localização atual (GPS)");
        } finally {
          setLoadingCep(false);
        }
      },
      () => {
        setLoadingCep(false);
        setError("Não foi possível obter sua localização. Tente buscar pelo CEP.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const searchByCep = async (cepInput: string) => {
    const cleanCep = cepInput.replace(/\D/g, "");
    if (cleanCep.length !== 8) {
      setError("Digite um CEP válido com 8 números.");
      return;
    }

    setLoadingCep(true);
    setError(null);

    try {
      const viaCepUrl = ["https:/", "viacep.com.br", "ws", cleanCep, "json"].join("/");
      const viaRes = await fetch(viaCepUrl);
      const viaData = await viaRes.json();

      if (viaData.erro) {
        setError("CEP não encontrado. Verifique os 8 números.");
        return;
      }

      const rua = viaData.logradouro || "";
      const bairro = viaData.bairro || "";
      const cidade = viaData.localidade || "";
      const uf = viaData.uf || "";

      const enderecoCompleto = [rua, bairro, `${cidade} - ${uf}`]
        .filter(Boolean)
        .join(", ");

      const buscaRua = encodeURIComponent(
        [rua, cidade, uf, "Brasil"].filter(Boolean).join(", ")
      );
      const urlRua =
        ["https:/", "photon.komoot.io", "api"].join("/") + `?q=${buscaRua}&limit=1`;

      let geoRes = await fetch(urlRua);
      let geoData = await geoRes.json();

      if (!geoData.features || geoData.features.length === 0) {
        const buscaBairro = encodeURIComponent(
          [bairro, cidade, uf, "Brasil"].filter(Boolean).join(", ")
        );
        const urlBairro =
          ["https:/", "photon.komoot.io", "api"].join("/") + `?q=${buscaBairro}&limit=1`;
        geoRes = await fetch(urlBairro);
        geoData = await geoRes.json();
      }

      if (geoData.features && geoData.features.length > 0) {
        const [lng, lat] = geoData.features[0].geometry.coordinates;
        setCoords({ lat, lng });
        setLocationLabel(`${enderecoCompleto} (CEP ${viaData.cep})`);
      } else {
        setError("CEP encontrado, mas sem coordenadas disponíveis no mapa.");
      }
    } catch {
      setError("Erro de conexão ao consultar o CEP. Tente novamente.");
    } finally {
      setLoadingCep(false);
    }
  };

  return {
    coords,
    locationLabel,
    error,
    loadingCep,
    requestGps,
    searchByCep,
  };
}

export default function App() {
  const [selectedCategory, setSelectedCategory] = useState<WasteCategoryId>("eletronicos");
  const [onlyOpenNow, setOnlyOpenNow] = useState(false);
  const [cepInput, setCepInput] = useState("");
  const [points, setPoints] = useState<DropOffPoint[]>([]);
  const [loadingSp, setLoadingSp] = useState(false);

  const [smartAds, setSmartAds] = useState<SmartAd[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.smartAds);
      if (saved) {
        const parsed = JSON.parse(saved) as SmartAd[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignora erro de leitura local
    }
    return DEFAULT_SMART_ADS;
  });

  const [quizAnswers, setQuizAnswers] = useState<QuizAnswerMap>({
    frequency: "frequente",
    hasHazardousOrBattery: "nao",
    goal: "descarte_seguro",
  });

  const trackedImpressionsRef = useRef<Set<string>>(new Set());

  const { adminUser, isAdmin, loadingAuth, authError, signInAdmin, signOutAdmin } =
    useAdminAuth();

  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminAdsList, setAdminAdsList] = useState<SmartAd[]>([]);
  const [loadingAdminAds, setLoadingAdminAds] = useState(false);
  const [adSponsor, setAdSponsor] = useState("");
  const [adTitle, setAdTitle] = useState("");
  const [adDescription, setAdDescription] = useState("");
  const [adCtaText, setAdCtaText] = useState("Saiba mais");
  const [adUrl, setAdUrl] = useState("https://");
  const [adTagsText, setAdTagsText] = useState("eletronicos, logistica_reversa");
  const [adminStatusMsg, setAdminStatusMsg] = useState<string | null>(null);

  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.user);
      return saved ? (JSON.parse(saved) as UserProfile) : null;
    } catch {
      return null;
    }
  });
  const [nameInput, setNameInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [lgpdConsent, setLgpdConsent] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [showPrivacyPanel, setShowPrivacyPanel] = useState(false);

  const [visits, setVisits] = useState<VisitRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.visits);
      return saved ? (JSON.parse(saved) as VisitRecord[]) : [];
    } catch {
      return [];
    }
  });

  const [showCaretakerGuide, setShowCaretakerGuide] = useState(false);

  const { coords, locationLabel, error, loadingCep, requestGps, searchByCep } =
    useUserLocation();

  const refreshPublicAds = async () => {
    if (!supabase) return;

    const { data, error: fetchError } = await supabase
      .from("smart_ads")
      .select(
        "id, sponsor_name, title, description, cta_text, url, tags, active, impressions, clicks"
      )
      .eq("active", true);

    if (!fetchError && Array.isArray(data) && data.length > 0) {
      const normalized: SmartAd[] = data.map((row) => ({
        id: row.id,
        sponsor_name: row.sponsor_name ?? "Apoio",
        title: row.title ?? "",
        description: row.description ?? "",
        cta_text: row.cta_text ?? "Saiba mais",
        url: row.url ?? "#",
        tags: Array.isArray(row.tags)
          ? row.tags.map((t: string) => String(t).trim()).filter(Boolean)
          : typeof row.tags === "string"
            ? row.tags
              .split(",")
              .map((t: string) => t.trim())
              .filter(Boolean)
            : [],
        active: Boolean(row.active),
        impressions: Number(row.impressions ?? 0),
        clicks: Number(row.clicks ?? 0),
      }));

      setSmartAds(normalized);
      try {
        localStorage.setItem(STORAGE_KEYS.smartAds, JSON.stringify(normalized));
      } catch {
        // Ignora erro de quota
      }
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function loadActiveSmartAds() {
      if (!supabase) return;

      const { data, error: fetchError } = await supabase
        .from("smart_ads")
        .select(
          "id, sponsor_name, title, description, cta_text, url, tags, active, impressions, clicks"
        )
        .eq("active", true);

      if (cancelled) return;

      if (!fetchError && Array.isArray(data) && data.length > 0) {
        const normalized: SmartAd[] = data.map((row) => ({
          id: row.id,
          sponsor_name: row.sponsor_name ?? "Apoio",
          title: row.title ?? "",
          description: row.description ?? "",
          cta_text: row.cta_text ?? "Saiba mais",
          url: row.url ?? "#",
          tags: Array.isArray(row.tags)
            ? row.tags.map((t: string) => String(t).trim()).filter(Boolean)
            : typeof row.tags === "string"
              ? row.tags
                .split(",")
                .map((t: string) => t.trim())
                .filter(Boolean)
              : [],
          active: Boolean(row.active),
          impressions: Number(row.impressions ?? 0),
          clicks: Number(row.clicks ?? 0),
        }));

        setSmartAds(normalized);
        try {
          localStorage.setItem(STORAGE_KEYS.smartAds, JSON.stringify(normalized));
        } catch {
          // Ignora erro de quota
        }
      }
    }

    void loadActiveSmartAds();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!supabase || !isAdmin) {
      setAdminAdsList([]);
      return;
    }

    let cancelled = false;

    async function loadAllAdsForAdmin() {
      setLoadingAdminAds(true);
      const { data, error: adminFetchErr } = await supabase!
        .from("smart_ads")
        .select(
          "id, sponsor_name, title, description, cta_text, url, tags, active, impressions, clicks"
        )
        .order("id", { ascending: false });

      if (cancelled) return;

      if (!adminFetchErr && Array.isArray(data)) {
        setAdminAdsList(
          data.map((row) => ({
            id: row.id,
            sponsor_name: row.sponsor_name ?? "Apoio",
            title: row.title ?? "",
            description: row.description ?? "",
            cta_text: row.cta_text ?? "Saiba mais",
            url: row.url ?? "#",
            tags: Array.isArray(row.tags)
              ? row.tags.map((t: string) => String(t).trim()).filter(Boolean)
              : [],
            active: Boolean(row.active),
            impressions: Number(row.impressions ?? 0),
            clicks: Number(row.clicks ?? 0),
          }))
        );
      }
      setLoadingAdminAds(false);
    }

    void loadAllAdsForAdmin();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const bestContextualMatch = useMemo(
    () =>
      selectBestContextualAd({
        ads: smartAds,
        selectedCategory,
        quizAnswers,
      }),
    [smartAds, selectedCategory, quizAnswers]
  );

  useEffect(() => {
    const ad = bestContextualMatch?.ad;
    if (!ad) return;

    const impressionKey = `${String(ad.id)}:${selectedCategory}:${JSON.stringify(quizAnswers)}`;
    if (trackedImpressionsRef.current.has(impressionKey)) return;
    trackedImpressionsRef.current.add(impressionKey);

    setSmartAds((prev) => {
      const updated = prev.map((item) =>
        item.id === ad.id ? { ...item, impressions: item.impressions + 1 } : item
      );
      try {
        localStorage.setItem(STORAGE_KEYS.smartAds, JSON.stringify(updated));
      } catch {
        // Ignora erro de armazenamento local
      }
      return updated;
    });

    if (supabase && typeof ad.id === "number") {
      void supabase.rpc("record_ad_impression", { ad_id: ad.id });
    }
  }, [bestContextualMatch, selectedCategory, quizAnswers]);

  const handleContextualAdClick = async (ad: SmartAd) => {
    setSmartAds((prev) => {
      const updated = prev.map((item) =>
        item.id === ad.id ? { ...item, clicks: item.clicks + 1 } : item
      );
      try {
        localStorage.setItem(STORAGE_KEYS.smartAds, JSON.stringify(updated));
      } catch {
        // Ignora erro de armazenamento local
      }
      return updated;
    });

    if (supabase && typeof ad.id === "number") {
      await supabase.rpc("record_ad_click", { ad_id: ad.id });
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminStatusMsg(null);

    if (!supabase || !isAdmin) {
      setAdminStatusMsg("Faça login como administrador para criar anúncios.");
      return;
    }

    if (!adSponsor.trim() || !adTitle.trim() || !adUrl.trim()) {
      setAdminStatusMsg("Preencha apoiador, título e URL do anúncio.");
      return;
    }

    const parsedTags = adTagsText
      .split(",")
      .map((t) => normalizeTag(t))
      .filter(Boolean);

    const { data, error: insertErr } = await supabase
      .from("smart_ads")
      .insert({
        sponsor_name: adSponsor.trim(),
        title: adTitle.trim(),
        description: adDescription.trim(),
        cta_text: adCtaText.trim() || "Saiba mais",
        url: adUrl.trim(),
        tags: parsedTags.length > 0 ? parsedTags : ["recicaveis"],
        active: true,
        impressions: 0,
        clicks: 0,
      })
      .select()
      .single();

    if (insertErr) {
      setAdminStatusMsg(`Erro ao salvar anúncio: ${insertErr.message}`);
      return;
    }

    if (data) {
      const created: SmartAd = {
        id: data.id,
        sponsor_name: data.sponsor_name,
        title: data.title,
        description: data.description,
        cta_text: data.cta_text,
        url: data.url,
        tags: Array.isArray(data.tags) ? data.tags : parsedTags,
        active: Boolean(data.active),
        impressions: Number(data.impressions ?? 0),
        clicks: Number(data.clicks ?? 0),
      };
      setAdminAdsList((prev) => [created, ...prev]);
    }

    setAdSponsor("");
    setAdTitle("");
    setAdDescription("");
    setAdminStatusMsg("Anúncio criado no Supabase com sucesso.");
    await refreshPublicAds();
  };

  const handleToggleAdActive = async (ad: SmartAd) => {
    if (!supabase || !isAdmin || typeof ad.id !== "number") return;
    setAdminStatusMsg(null);

    const nextActive = !ad.active;
    const { error: updateErr } = await supabase
      .from("smart_ads")
      .update({ active: nextActive })
      .eq("id", ad.id);

    if (updateErr) {
      setAdminStatusMsg(`Erro ao atualizar status: ${updateErr.message}`);
      return;
    }

    setAdminAdsList((prev) =>
      prev.map((item) => (item.id === ad.id ? { ...item, active: nextActive } : item))
    );
    setAdminStatusMsg(
      nextActive ? "Anúncio ativado." : "Anúncio pausado."
    );
    await refreshPublicAds();
  };

  const handleDeleteAd = async (adId: number | string) => {
    if (!supabase || !isAdmin || typeof adId !== "number") return;
    setAdminStatusMsg(null);

    const { error: deleteErr } = await supabase
      .from("smart_ads")
      .delete()
      .eq("id", adId);

    if (deleteErr) {
      setAdminStatusMsg(`Erro ao excluir anúncio: ${deleteErr.message}`);
      return;
    }

    setAdminAdsList((prev) => prev.filter((item) => item.id !== adId));
    setAdminStatusMsg("Anúncio excluído.");
    await refreshPublicAds();
  };

  useEffect(() => {
    try {
      if (user) {
        localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
      } else {
        localStorage.removeItem(STORAGE_KEYS.user);
      }
    } catch {
      // Ignora erro de armazenamento local
    }
  }, [user]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.visits, JSON.stringify(visits));
    } catch {
      // Ignora erro de armazenamento local
    }
  }, [visits]);

  useEffect(() => {
    if (!coords) {
      setPoints([]);
      return;
    }
    let active = true;

    async function searchRealPointsNearCep() {
      setLoadingSp(true);
      try {
        const termos = ["ecoponto", "reciclagem", "cooperativa reciclagem"];
        const encontrados: DropOffPoint[] = [];
        const idsVistos = new Set<string>();

        await Promise.all(
          termos.map(async (termo) => {
            const url =
              ["https:/", "photon.komoot.io", "api"].join("/") +
              `?q=${encodeURIComponent(termo)}&lat=${coords!.lat}&lon=${coords!.lng}&limit=15`;

            const res = await fetch(url);
            if (!res.ok) return;
            const data = await res.json();

            if (!Array.isArray(data.features)) return;

            for (const feat of data.features) {
              const [lng, lat] = feat.geometry?.coordinates || [];
              if (typeof lat !== "number" || typeof lng !== "number") continue;

              const dist = haversineKm(coords!, { lat, lng });
              if (dist > 35) continue;

              const props = feat.properties || {};
              const id = `photon-${props.osm_id || `${lat}-${lng}`}`;
              if (idsVistos.has(id)) continue;
              idsVistos.add(id);

              const nome = props.name || "Ponto de Coleta / Reciclagem";
              const rua = [props.street, props.housenumber, props.district || props.suburb]
                .filter(Boolean)
                .join(", ");
              const cidade = props.city || props.state || "Região informada";
              const nomeLower = nome.toLowerCase();

              const isEcoponto =
                nomeLower.includes("ecoponto") ||
                nomeLower.includes("estação de coleta") ||
                nomeLower.includes("semasa");

              encontrados.push({
                id,
                name: nome,
                address: rua || `${cidade} - ${props.state || ""}`,
                district: cidade,
                lat,
                lng,
                hoursText: "Consultar horário no local / prefeitura",
                accepts: {
                  eletronicos: nomeLower.includes("eletr") || nomeLower.includes("semasa"),
                  pilhas: isEcoponto || nomeLower.includes("pilha"),
                  oleo: isEcoponto || nomeLower.includes("óleo") || nomeLower.includes("oleo"),
                  moveis_entulho: isEcoponto || nomeLower.includes("entulho"),
                  recicaveis: true,
                  gesso: false,
                },
                source: "osm",
              });
            }
          })
        );

        if (active) {
          const locaisProximos = DEFAULT_POINTS.filter(
            (p) =>
              p.lat !== null &&
              p.lng !== null &&
              haversineKm(coords!, { lat: p.lat, lng: p.lng }) <= 35
          );

          setPoints([...encontrados, ...locaisProximos]);
        }
      } catch {
        if (active) {
          const locaisProximos = DEFAULT_POINTS.filter(
            (p) =>
              p.lat !== null &&
              p.lng !== null &&
              haversineKm(coords!, { lat: p.lat, lng: p.lng }) <= 35
          );
          setPoints(locaisProximos);
        }
      } finally {
        if (active) setLoadingSp(false);
      }
    }

    void searchRealPointsNearCep();
    return () => {
      active = false;
    };
  }, [coords]);

  const handleRegisterIdentification = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    const trimmedName = nameInput.trim();
    const trimmedEmail = emailInput.trim();

    if (!trimmedName || !trimmedEmail.includes("@")) {
      setAuthMessage("Informe seu nome e um e-mail válido para identificação.");
      return;
    }
    if (!lgpdConsent) {
      setAuthMessage("É necessário aceitar o termo de tratamento de dados (LGPD) para prosseguir.");
      return;
    }

    setUser({
      name: trimmedName,
      email: trimmedEmail,
      lgpdAcceptedAt: new Date().toISOString(),
    });
    setNameInput("");
    setEmailInput("");
    setLgpdConsent(false);
  };

  const recordPointInteraction = (point: DropOffPoint, categoryId: WasteCategoryId) => {
    setVisits((prev) => {
      const existing = prev.find((item) => item.pointId === point.id);
      if (existing) {
        return prev.map((item) =>
          item.pointId === point.id
            ? {
              ...item,
              visits: item.visits + 1,
              categoryId,
              lastVisitAt: new Date().toISOString(),
            }
            : item
        );
      }
      return [
        ...prev,
        {
          pointId: point.id,
          pointName: point.name,
          district: point.district,
          categoryId,
          visits: 1,
          lastVisitAt: new Date().toISOString(),
        },
      ];
    });
  };

  const handleExportLgpdData = () => {
    const payload = {
      lei: "LGPD - Lei nº 13.709/2018",
      exportadoEm: new Date().toISOString(),
      usuario: user,
      historicoVisitas: visits,
      referenciaLocalizacao: locationLabel || null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ecopointdesc-meus-dados-lgpd.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleClearHistoryOnly = () => {
    setVisits([]);
  };

  const handleDeleteAllLgpdData = () => {
    setUser(null);
    setVisits([]);
    setShowPrivacyPanel(false);
    localStorage.removeItem(STORAGE_KEYS.user);
    localStorage.removeItem(STORAGE_KEYS.visits);
  };

  const totalVisits = useMemo(
    () => visits.reduce((acc, item) => acc + item.visits, 0),
    [visits]
  );

  const mostVisitedPoints = useMemo(
    () => [...visits].sort((a, b) => b.visits - a.visits).slice(0, 3),
    [visits]
  );

  const caretakerBadge = useMemo(() => getCaretakerBadge(totalVisits), [totalVisits]);

  const currentCategory = useMemo(
    () => CATEGORIES.find((c) => c.id === selectedCategory)!,
    [selectedCategory]
  );

  const filteredPoints = useMemo(() => {
    if (!coords) return [];

    return points
      .filter((point) => point.accepts[selectedCategory])
      .filter((point) => (!onlyOpenNow ? true : isOpenNow(point) === true))
      .map((point) => ({
        ...point,
        distanceKm:
          point.lat !== null && point.lng !== null
            ? haversineKm(coords, { lat: point.lat, lng: point.lng })
            : null,
      }))
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        return 0;
      });
  }, [points, selectedCategory, onlyOpenNow, coords]);

  return (
    <div
      style={{
        maxWidth: 860,
        margin: "0 auto",
        padding: "24px 16px",
        fontFamily: "system-ui, sans-serif",
        color: "#1f2937",
      }}
    >
      <header
        style={{
          marginBottom: 20,
          borderBottom: "2px solid #16a34a",
          paddingBottom: 16,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0, color: "#15803d", fontSize: "1.8rem" }}>
            🌱 EcoPointDesc — Descarte Consciente
          </h1>
          <p style={{ margin: "6px 0 0", color: "#4b5563" }}>
            Sistema baseado em conhecimento para preparo de resíduos, locais de coleta e participação ecológica.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setShowCaretakerGuide((prev) => !prev)}
            style={{
              background: showCaretakerGuide ? "#14532d" : "#16a34a",
              color: "#fff",
              border: "none",
              padding: "10px 14px",
              borderRadius: 8,
              cursor: "pointer",
              fontWeight: 700,
              fontSize: "0.9rem",
            }}
          >
            🌍 Zelador da Ecologia
          </button>

          <button
            type="button"
            onClick={() => setShowPrivacyPanel((prev) => !prev)}
            style={{
              background: "#f3f4f6",
              color: "#111827",
              border: "1px solid #d1d5db",
              padding: "10px 12px",
              borderRadius: 8,
              cursor: "pointer",
              fontWeight: 600,
              fontSize: "0.88rem",
            }}
          >
            🛡️ Dados & LGPD
          </button>
        </div>
      </header>

      {showCaretakerGuide && (
        <section
          style={{
            background: "#ecfdf5",
            border: "1px solid #6ee7b7",
            borderRadius: 10,
            padding: 16,
            marginBottom: 22,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <h2 style={{ margin: 0, fontSize: "1.1rem", color: "#065f46" }}>
              🌍 Guia do Zelador da Ecologia — Base de Conhecimento
            </h2>
            <span
              style={{
                fontSize: "0.85rem",
                background: "#d1fae5",
                color: "#065f46",
                padding: "4px 10px",
                borderRadius: 999,
                fontWeight: 700,
              }}
            >
              {caretakerBadge.icon} {caretakerBadge.level} ({totalVisits} registro(s))
            </span>
          </div>
          <p style={{ margin: "6px 0 12px", fontSize: "0.9rem", color: "#047857" }}>
            Princípios gerais de prevenção e preparo responsável. Próximo objetivo:{" "}
            <strong>{caretakerBadge.nextGoal}</strong>.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 10,
            }}
          >
            {ECOLOGY_KNOWLEDGE_BASE.map((rule) => (
              <div
                key={rule.id}
                style={{
                  background: "#fff",
                  border: "1px solid #a7f3d0",
                  borderRadius: 8,
                  padding: 12,
                }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: "0.92rem",
                    color: "#111827",
                    marginBottom: 4,
                  }}
                >
                  {rule.title}
                </div>
                <div style={{ fontSize: "0.83rem", color: "#4b5563", marginBottom: 6 }}>
                  <strong>Impacto:</strong> {rule.impact}
                </div>
                <div style={{ fontSize: "0.83rem", color: "#065f46" }}>
                  <strong>Como agir:</strong> {rule.actionStep}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section
        style={{
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          borderRadius: 10,
          padding: 16,
          marginBottom: 22,
        }}
      >
        {!user ? (
          <div>
            <h2 style={{ margin: "0 0 8px", fontSize: "1.05rem", color: "#0f172a" }}>
              🔐 Cadastro / Identificação do Usuário (LGPD)
            </h2>
            <p style={{ margin: "0 0 12px", fontSize: "0.86rem", color: "#475569" }}>
              Solicitamos apenas <strong>nome</strong> e <strong>e-mail</strong> (minimização de dados — Lei nº 13.709/2018). Os dados ficam armazenados localmente no seu navegador.
            </p>

            <form
              onSubmit={handleRegisterIdentification}
              style={{ display: "flex", flexDirection: "column", gap: 10 }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <input
                  type="text"
                  placeholder="Seu nome ou apelido"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  style={{
                    padding: "9px 12px",
                    borderRadius: 6,
                    border: "1px solid #cbd5e1",
                    flex: "1 1 200px",
                  }}
                />
                <input
                  type="email"
                  placeholder="seu.email@exemplo.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  style={{
                    padding: "9px 12px",
                    borderRadius: 6,
                    border: "1px solid #cbd5e1",
                    flex: "1 1 220px",
                  }}
                />
                <button
                  type="submit"
                  style={{
                    background: "#15803d",
                    color: "#fff",
                    border: "none",
                    padding: "10px 16px",
                    borderRadius: 6,
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                >
                  Identificar e salvar
                </button>
              </div>

              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                  fontSize: "0.84rem",
                  color: "#334155",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={lgpdConsent}
                  onChange={(e) => setLgpdConsent(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>
                  Concordo com o tratamento dos meus dados de identificação e histórico de visitas para o funcionamento do EcoPointDesc, conforme a{" "}
                  <strong>LGPD (Lei nº 13.709/2018)</strong>.
                </span>
              </label>

              {authMessage && (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "#dc2626" }}>
                  ⚠️ {authMessage}
                </p>
              )}
            </form>
          </div>
        ) : (
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <div>
                <span style={{ fontWeight: 700, color: "#0f172a" }}>👤 Olá, {user.name}</span>{" "}
                <span style={{ fontSize: "0.84rem", color: "#64748b" }}>({user.email})</span>
              </div>
              <span
                style={{
                  background: "#dcfce7",
                  color: "#166534",
                  padding: "4px 10px",
                  borderRadius: 999,
                  fontSize: "0.82rem",
                  fontWeight: 700,
                }}
              >
                {caretakerBadge.icon} {caretakerBadge.level} • {totalVisits} visita(s)
              </span>
            </div>

            {mostVisitedPoints.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div
                  style={{
                    fontSize: "0.86rem",
                    fontWeight: 700,
                    color: "#334155",
                    marginBottom: 6,
                  }}
                >
                  ⭐ Lugares mais visitados por você:
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {mostVisitedPoints.map((item) => (
                    <div
                      key={item.pointId}
                      style={{
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: 8,
                        padding: "8px 12px",
                        fontSize: "0.84rem",
                      }}
                    >
                      <strong>{item.pointName}</strong> — {item.visits}x
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {showPrivacyPanel && (
          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: "1px solid #cbd5e1",
              fontSize: "0.85rem",
              color: "#334155",
            }}
          >
            <strong>Direitos do Titular (LGPD):</strong> exporte seus dados em JSON, limpe apenas o histórico de visitas ou apague tudo.
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
              <button
                type="button"
                onClick={handleExportLgpdData}
                style={{
                  background: "#0f172a",
                  color: "#fff",
                  border: "none",
                  padding: "7px 12px",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                📥 Exportar dados (JSON)
              </button>
              <button
                type="button"
                onClick={handleClearHistoryOnly}
                style={{
                  background: "#e2e8f0",
                  color: "#0f172a",
                  border: "none",
                  padding: "7px 12px",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                🧹 Limpar histórico de visitas
              </button>
              <button
                type="button"
                onClick={handleDeleteAllLgpdData}
                style={{
                  background: "#fee2e2",
                  color: "#991b1b",
                  border: "1px solid #fca5a5",
                  padding: "7px 12px",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                🗑️ Excluir conta e apagar tudo
              </button>
            </div>
          </div>
        )}
      </section>

      <section
        style={{
          background: "#f0fdf4",
          padding: 16,
          borderRadius: 10,
          marginBottom: 24,
          border: "1px solid #bbf7d0",
        }}
      >
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem", color: "#166534" }}>
          1. Onde você está?
        </h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            onClick={requestGps}
            style={{
              background: "#16a34a",
              color: "#fff",
              border: "none",
              padding: "10px 14px",
              borderRadius: 6,
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            📍 Usar minha localização (GPS)
          </button>

          <span style={{ color: "#6b7280", fontSize: "0.9rem" }}>ou</span>

          <input
            type="text"
            placeholder="Digite seu CEP (ex: 09015-000)"
            value={cepInput}
            onChange={(e) => setCepInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void searchByCep(cepInput);
            }}
            maxLength={9}
            style={{
              padding: "9px 12px",
              borderRadius: 6,
              border: "1px solid #d1d5db",
              width: 210,
            }}
          />
          <button
            type="button"
            onClick={() => void searchByCep(cepInput)}
            disabled={loadingCep}
            style={{
              background: "#0f172a",
              color: "#fff",
              border: "none",
              padding: "10px 14px",
              borderRadius: 6,
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            {loadingCep ? "Buscando..." : "Buscar CEP"}
          </button>
        </div>

        {locationLabel && (
          <p style={{ margin: "10px 0 0", fontSize: "0.9rem", color: "#15803d", fontWeight: 600 }}>
            ✅ Referência ativa: {locationLabel}
          </p>
        )}
        {error && (
          <p style={{ margin: "10px 0 0", fontSize: "0.9rem", color: "#dc2626" }}>
            ⚠️ {error}
          </p>
        )}
      </section>

      <section style={{ marginBottom: 24 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>
          2. O que você precisa descartar?
        </h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
            gap: 10,
          }}
        >
          {CATEGORIES.map((cat) => {
            const active = cat.id === selectedCategory;
            return (
              <button
                type="button"
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  border: active ? "2px solid #16a34a" : "1px solid #d1d5db",
                  background: active ? "#dcfce7" : "#fff",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <div style={{ fontSize: "1.5rem", marginBottom: 4 }}>{cat.icon}</div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>{cat.label}</div>
                <div style={{ fontSize: "0.78rem", color: "#4b5563", marginTop: 4 }}>
                  {cat.hint}
                </div>
              </button>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 14,
            padding: 14,
            background: "#fefce8",
            border: "1px solid #fef08a",
            borderRadius: 8,
          }}
        >
          <strong>Como preparar ({currentCategory.label}):</strong> {currentCategory.preparation}
          <div style={{ marginTop: 6, fontSize: "0.88rem", color: "#374151" }}>
            <strong>Base de conhecimento:</strong> {currentCategory.knowledgeNote}
          </div>
          {currentCategory.warnings.length > 0 && (
            <ul
              style={{
                margin: "6px 0 0",
                paddingLeft: 20,
                color: "#854d0e",
                fontSize: "0.9rem",
              }}
            >
              {currentCategory.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section
        style={{
          background: "#f8fafc",
          border: "1px solid #cbd5e1",
          borderRadius: 10,
          padding: 16,
          marginBottom: 24,
        }}
      >
        <h2 style={{ margin: "0 0 10px", fontSize: "1.1rem", color: "#0f172a" }}>
          🧠 Quiz Ecológico Inteligente & Recomendação Contextual
        </h2>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.85rem" }}>
            <strong>Tem pilha, bateria ou eletrônico?</strong>
            <select
              value={quizAnswers.hasHazardousOrBattery ?? "nao"}
              onChange={(e) =>
                setQuizAnswers((prev) => ({
                  ...prev,
                  hasHazardousOrBattery: e.target
                    .value as QuizAnswerMap["hasHazardousOrBattery"],
                }))
              }
              style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
            >
              <option value="nao">Não</option>
              <option value="sim">Sim</option>
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.85rem" }}>
            <strong>Frequência de descarte</strong>
            <select
              value={quizAnswers.frequency ?? "frequente"}
              onChange={(e) =>
                setQuizAnswers((prev) => ({
                  ...prev,
                  frequency: e.target.value as QuizAnswerMap["frequency"],
                }))
              }
              style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
            >
              <option value="raro">Raro</option>
              <option value="mensal">Mensal</option>
              <option value="frequente">Frequente</option>
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.85rem" }}>
            <strong>Objetivo principal hoje</strong>
            <select
              value={quizAnswers.goal ?? "descarte_seguro"}
              onChange={(e) =>
                setQuizAnswers((prev) => ({
                  ...prev,
                  goal: e.target.value as QuizAnswerMap["goal"],
                }))
              }
              style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
            >
              <option value="descarte_seguro">Descarte seguro</option>
              <option value="reuso_economia">Reuso e economia</option>
              <option value="aprender">Aprender triagem</option>
            </select>
          </label>
        </div>

        {bestContextualMatch && (
          <article
            style={{
              background: "#fff",
              border: "1px solid #bbf7d0",
              borderRadius: 8,
              padding: 14,
            }}
          >
            <div style={{ fontSize: "0.78rem", color: "#15803d", fontWeight: 700 }}>
              Patrocinado / Apoio · {bestContextualMatch.ad.sponsor_name}
            </div>
            <h3 style={{ margin: "4px 0 6px", fontSize: "1rem", color: "#111827" }}>
              {bestContextualMatch.ad.title}
            </h3>
            <p style={{ margin: "0 0 8px", fontSize: "0.88rem", color: "#4b5563" }}>
              {bestContextualMatch.ad.description}
            </p>
            <p style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "#065f46" }}>
              <strong>Recomendado por:</strong>{" "}
              {bestContextualMatch.reasons.join(" + ")}
            </p>
            <a
              href={bestContextualMatch.ad.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void handleContextualAdClick(bestContextualMatch.ad)}
              style={{
                display: "inline-block",
                background: "#15803d",
                color: "#fff",
                padding: "7px 14px",
                borderRadius: 6,
                textDecoration: "none",
                fontSize: "0.86rem",
                fontWeight: 700,
              }}
            >
              {bestContextualMatch.ad.cta_text}
            </a>
          </article>
        )}
      </section>

      <section>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
            3. Pontos encontrados ({filteredPoints.length})
            {loadingSp && (
              <span style={{ fontSize: "0.85rem", fontWeight: 400, marginLeft: 8 }}>
                (buscando pontos próximos...)
              </span>
            )}
          </h2>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.9rem",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={onlyOpenNow}
              onChange={(e) => setOnlyOpenNow(e.target.checked)}
            />
            Mostrar apenas abertos agora
          </label>
        </div>

        {!coords ? (
          <div
            style={{
              padding: 24,
              textAlign: "center",
              background: "#f9fafb",
              borderRadius: 8,
              color: "#4b5563",
              border: "1px dashed #cbd5e1",
            }}
          >
            📍 Digite seu <strong>CEP</strong> ou clique em{" "}
            <strong>Usar minha localização (GPS)</strong> acima para consultar os pontos de coleta próximos.
          </div>
        ) : filteredPoints.length === 0 ? (
          <div
            style={{
              padding: 24,
              textAlign: "center",
              background: "#f9fafb",
              borderRadius: 8,
              color: "#6b7280",
            }}
          >
            Nenhum ponto encontrado para essa categoria ou filtro. Tente desmarcar "Mostrar apenas abertos agora".
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {filteredPoints.map((point) => {
              const openStatus = isOpenNow(point);
              const pointVisitCount =
                visits.find((v) => v.pointId === point.id)?.visits ?? 0;

              return (
                <div
                  key={point.id}
                  style={{
                    border: "1px solid #e5e7eb",
                    borderRadius: 10,
                    padding: 16,
                    background: "#fff",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 8,
                    }}
                  >
                    <div>
                      <h3 style={{ margin: 0, fontSize: "1.05rem", color: "#111827" }}>
                        {point.name}{" "}
                        {pointVisitCount > 0 && (
                          <span
                            style={{
                              fontSize: "0.78rem",
                              background: "#fef3c7",
                              color: "#92400e",
                              padding: "2px 8px",
                              borderRadius: 999,
                              marginLeft: 6,
                            }}
                          >
                            ⭐ Visitado {pointVisitCount}x
                          </span>
                        )}
                      </h3>
                      <p style={{ margin: "4px 0", fontSize: "0.9rem", color: "#4b5563" }}>
                        {point.address} — {point.district}
                      </p>
                    </div>
                    {point.distanceKm !== null && (
                      <span
                        style={{
                          background: "#e0f2fe",
                          color: "#0369a1",
                          padding: "4px 10px",
                          borderRadius: 999,
                          fontSize: "0.82rem",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {point.distanceKm.toFixed(1)} km
                      </span>
                    )}
                  </div>

                  <div style={{ marginTop: 8, fontSize: "0.88rem", color: "#374151" }}>
                    <strong>Aceita:</strong> {acceptedMaterials(point)}
                  </div>

                  <div
                    style={{
                      marginTop: 10,
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: "0.85rem", color: "#4b5563" }}>
                      🕒 {point.hoursText}{" "}
                      {openStatus !== null && (
                        <span
                          style={{
                            marginLeft: 6,
                            padding: "2px 8px",
                            borderRadius: 4,
                            fontWeight: 600,
                            fontSize: "0.78rem",
                            background: openStatus ? "#dcfce7" : "#fee2e2",
                            color: openStatus ? "#166534" : "#991b1b",
                          }}
                        >
                          {openStatus ? "Aberto agora" : "Fechado agora"}
                        </span>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => recordPointInteraction(point, selectedCategory)}
                        style={{
                          background: "#f0fdf4",
                          color: "#15803d",
                          border: "1px solid #86efac",
                          padding: "6px 10px",
                          borderRadius: 6,
                          cursor: "pointer",
                          fontSize: "0.84rem",
                          fontWeight: 700,
                        }}
                      >
                        ✅ Registrar visita
                      </button>

                      <a
                        href={googleMapsDirectionsUrl(point)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => recordPointInteraction(point, selectedCategory)}
                        style={{
                          background: "#16a34a",
                          color: "#fff",
                          padding: "6px 12px",
                          borderRadius: 6,
                          textDecoration: "none",
                          fontSize: "0.88rem",
                          fontWeight: 600,
                        }}
                      >
                        ➡️ Como chegar
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section
        style={{
          marginTop: 28,
          background: "#f8fafc",
          border: "1px solid #cbd5e1",
          borderRadius: 10,
          padding: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1.1rem", color: "#0f172a" }}>
            🛠️ Painel Administrativo de Anúncios (Supabase Auth + RLS)
          </h2>

          {isAdmin && adminUser && (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: "0.82rem", color: "#166534", fontWeight: 700 }}>
                Logado: {adminUser.email}
              </span>
              <button
                type="button"
                onClick={() => void signOutAdmin()}
                style={{
                  background: "#e2e8f0",
                  color: "#0f172a",
                  border: "none",
                  padding: "6px 10px",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontSize: "0.82rem",
                  fontWeight: 700,
                }}
              >
                Sair
              </button>
            </div>
          )}
        </div>

        {loadingAuth ? (
          <p style={{ margin: 0, fontSize: "0.88rem", color: "#475569" }}>
            Verificando sessão do administrador...
          </p>
        ) : !isAdmin ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void signInAdmin(adminEmail, adminPassword);
            }}
            style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}
          >
            <input
              type="email"
              placeholder="E-mail do administrador"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                flex: "1 1 200px",
              }}
            />
            <input
              type="password"
              placeholder="Senha"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                flex: "1 1 180px",
              }}
            />
            <button
              type="submit"
              style={{
                background: "#0f172a",
                color: "#fff",
                border: "none",
                padding: "9px 14px",
                borderRadius: 6,
                cursor: "pointer",
                fontWeight: 700,
              }}
            >
              Entrar como Admin
            </button>

            {authError && (
              <p
                style={{
                  width: "100%",
                  margin: "4px 0 0",
                  fontSize: "0.85rem",
                  color: "#dc2626",
                }}
              >
                ⚠️ {authError}
              </p>
            )}
          </form>
        ) : (
          <div>
            <form
              onSubmit={(e) => void handleCreateAd(e)}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                gap: 8,
                marginBottom: 14,
              }}
            >
              <input
                type="text"
                placeholder="Apoiador (ex: Apoio Reciclagem)"
                value={adSponsor}
                onChange={(e) => setAdSponsor(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
              />
              <input
                type="text"
                placeholder="Título do anúncio"
                value={adTitle}
                onChange={(e) => setAdTitle(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
              />
              <input
                type="text"
                placeholder="URL (https://...)"
                value={adUrl}
                onChange={(e) => setAdUrl(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
              />
              <input
                type="text"
                placeholder="Botão CTA"
                value={adCtaText}
                onChange={(e) => setAdCtaText(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
              />
              <input
                type="text"
                placeholder="Tags separadas por vírgula"
                value={adTagsText}
                onChange={(e) => setAdTagsText(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
              />
              <input
                type="text"
                placeholder="Descrição curta"
                value={adDescription}
                onChange={(e) => setAdDescription(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
              />
              <button
                type="submit"
                style={{
                  background: "#15803d",
                  color: "#fff",
                  border: "none",
                  padding: "9px 14px",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontWeight: 700,
                }}
              >
                + Publicar anúncio
              </button>
            </form>

            {adminStatusMsg && (
              <p style={{ margin: "0 0 12px", fontSize: "0.86rem", color: "#0f172a", fontWeight: 600 }}>
                {adminStatusMsg}
              </p>
            )}

            {loadingAdminAds ? (
              <p style={{ margin: 0, fontSize: "0.85rem", color: "#475569" }}>
                Carregando anúncios do banco...
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {adminAdsList.map((item) => (
                  <div
                    key={String(item.id)}
                    style={{
                      background: "#fff",
                      border: "1px solid #e2e8f0",
                      borderRadius: 8,
                      padding: 10,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: "0.92rem" }}>{item.title}</strong>{" "}
                      <span style={{ fontSize: "0.8rem", color: "#64748b" }}>
                        ({item.sponsor_name} · {item.active ? "Ativo" : "Pausado"} ·{" "}
                        {item.impressions} imp / {item.clicks} clq)
                      </span>
                      <div style={{ fontSize: "0.78rem", color: "#475569" }}>
                        Tags: {(item.tags ?? []).join(", ")}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => void handleToggleAdActive(item)}
                        style={{
                          background: "#e2e8f0",
                          color: "#0f172a",
                          border: "none",
                          padding: "6px 10px",
                          borderRadius: 6,
                          cursor: "pointer",
                          fontSize: "0.8rem",
                          fontWeight: 700,
                        }}
                      >
                        {item.active ? "Pausar" : "Ativar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAd(item.id)}
                        style={{
                          background: "#fee2e2",
                          color: "#991b1b",
                          border: "1px solid #fca5a5",
                          padding: "6px 10px",
                          borderRadius: 6,
                          cursor: "pointer",
                          fontSize: "0.8rem",
                          fontWeight: 700,
                        }}
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <footer
        style={{
          marginTop: 32,
          paddingTop: 16,
          borderTop: "1px solid #e5e7eb",
          fontSize: "0.85rem",
          color: "#6b7280",
        }}
      >
        <p>
          EcoPointDesc — Projeto de extensão universitária voltado à educação ambiental e ao descarte consciente.
        </p>
      </footer>
    </div>
  );
}