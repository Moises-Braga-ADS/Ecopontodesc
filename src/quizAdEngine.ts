// 1. Tipos para o Quiz Inteligente e Anúncios Contextuais
export interface QuizQuestion {
    id: string;
    question: string;
    options: {
        id: string;
        label: string;
        matchedTags: string[]; // Tags de intenção geradas pela resposta
        explanation: string;   // Feedback educativo imediato
    }[];
}

export interface SmartAd {
    id: string;
    sponsorName: string;
    title: string;
    description: string;
    ctaText: string;
    url: string;
    tags: string[]; // Ex: ["eletronicos", "reparo", "pilhas", "oleo", "compostagem"]
    active: boolean;
    impressions: number;
    clicks: number;
}

// 2. Perguntas do Quiz Ecológico Inteligente
export const ECO_QUIZ_QUESTIONS: QuizQuestion[] = [
    {
        id: "q1",
        question: "Qual situação mais acontece na sua casa hoje?",
        options: [
            {
                id: "q1-eletronicos",
                label: "Tenho celulares, cabos ou aparelhos antigos guardados",
                matchedTags: ["eletronicos", "pilhas", "logistica_reversa"],
                explanation: "Aparelhos parados guardam metais recuperáveis e baterias que precisam de destinação segura.",
            },
            {
                id: "q1-oleo",
                label: "Sobram garrafas com óleo de cozinha usado",
                matchedTags: ["oleo", "cozinha_sustentavel"],
                explanation: "Armazenar em PET fechada evita entupimentos e contaminação da água.",
            },
            {
                id: "q1-reciclaveis",
                label: "Gero bastante embalagem reciclável ou orgânico",
                matchedTags: ["recicaveis", "compostagem", "organizacao"],
                explanation: "Separar secos de úmidos multiplica o aproveitamento nas cooperativas.",
            },
        ],
    },
    {
        id: "q2",
        question: "O que mais facilitaria seu descarte consciente?",
        options: [
            {
                id: "q2-coleta",
                label: "Serviço de retirada ou coleta agendada",
                matchedTags: ["coleta_domiciliar", "moveis_entulho", "eletronicos"],
                explanation: "Para grandes volumes ou eletrônicos pesados, a coleta agendada evita descarte irregular.",
            },
            {
                id: "q2-reparo",
                label: "Consertar, doar ou reaproveitar antes de descartar",
                matchedTags: ["reparo", "economia_circular", "eletronicos"],
                explanation: "Estender a vida útil reduz a geração de resíduos na origem (ODS 12).",
            },
            {
                id: "q2-kits",
                label: "Coletores e organizadores para separar em casa",
                matchedTags: ["organizacao", "recicaveis", "oleo"],
                explanation: "Ter recipientes identificados torna a separação um hábito simples para toda a família.",
            },
        ],
    },
];

// 3. Anúncios iniciais de exemplo (gerenciáveis pelo seu painel)
export const INITIAL_SMART_ADS: SmartAd[] = [
    {
        id: "ad-1",
        sponsorName: "Apoio Economia Circular",
        title: "Coleta e Recondicionamento de Eletrônicos",
        description: "Tem notebooks ou celulares sem uso? Agende destinação certificada ou avalie reuso seguro.",
        ctaText: "Conhecer iniciativa",
        url: "https://example.org/eletronicos",
        tags: ["eletronicos", "pilhas", "logistica_reversa", "reparo"],
        active: true,
        impressions: 0,
        clicks: 0,
    },
    {
        id: "ad-2",
        sponsorName: "Parceiro Casa Sustentável",
        title: "Kits de Coleta Seletiva e Funil para Óleo",
        description: "Organize recicláveis secos e armazene óleo de cozinha sem sujeira antes de levar ao ecoponto.",
        ctaText: "Ver soluções",
        url: "https://example.org/organizacao",
        tags: ["oleo", "recicaveis", "organizacao", "cozinha_sustentavel"],
        active: true,
        impressions: 0,
        clicks: 0,
    },
];

// 4. Algoritmo de Recomendação Inteligente (Score por Contexto + Quiz)
export function selectBestContextualAd(
    ads: SmartAd[],
    selectedCategory: string,
    quizTags: string[]
): { ad: SmartAd; score: number; matchedReasons: string[] } | null {
    const activeAds = ads.filter((ad) => ad.active);
    if (activeAds.length === 0) return null;

    const scored = activeAds.map((ad) => {
        let score = 0;
        const matchedReasons: string[] = [];

        // Peso 50: coincide diretamente com a categoria pesquisada
        if (ad.tags.includes(selectedCategory)) {
            score += 50;
            matchedReasons.push(`Categoria: ${selectedCategory}`);
        }

        // Peso 30 por tag: coincide com as respostas do Quiz Ecológico
        for (const tag of quizTags) {
            if (ad.tags.includes(tag) && tag !== selectedCategory) {
                score += 30;
                matchedReasons.push(`Perfil do Quiz: ${tag}`);
            }
        }

        return { ad, score, matchedReasons };
    });

    // Ordena por maior pontuação; em caso de empate, prioriza quem teve menos impressões
    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.ad.impressions - b.ad.impressions;
    });

    return scored[0];
}