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
    frequency?: 'raro' | 'mensal' | 'frequente';
    hasHazardousOrBattery?: 'sim' | 'nao';
    goal?: 'descarte_seguro' | 'reuso_economia' | 'aprender';
}

export interface ContextualAdMatch {
    ad: SmartAd;
    score: number;
    reasons: string[];
}

export const DEFAULT_SMART_ADS: SmartAd[] = [
    {
        id: 'fallback-eletronicos',
        sponsor_name: 'Apoio Economia Circular',
        title: 'Destinação Segura de Eletrônicos e Baterias',
        description: 'Remova dados pessoais quando possível e encaminhe para pontos adequados de logística reversa.',
        cta_text: 'Ver orientação',
        url: 'https://greeneletron.org.br',
        tags: ['eletronicos', 'pilhas', 'logistica_reversa'],
        active: true,
        impressions: 0,
        clicks: 0,
    },
    {
        id: 'fallback-oleo',
        sponsor_name: 'Apoio Água Limpa',
        title: 'Óleo de Cozinha Usado: Nunca no Ralo',
        description: 'Espere esfriar, armazene em garrafa PET bem fechada e leve a um ponto de coleta.',
        cta_text: 'Saiba mais',
        url: 'https://www.gov.br/mma/pt-br',
        tags: ['oleo', 'descarte_seguro', 'recicaveis'],
        active: true,
        impressions: 0,
        clicks: 0,
    },
    {
        id: 'fallback-reciclaveis',
        sponsor_name: 'Zelador da Ecologia',
        title: 'Triagem Limpa e Seca Aumenta o Aproveitamento',
        description: 'Enxágue leve em embalagens com restos de comida evita contaminação de papel e plástico.',
        cta_text: 'Guia de preparo',
        url: 'https://antigo.mma.gov.br/responsabilidade-socioambiental/agenda-ambiental-na-administracao-publica/item/8921.html',
        tags: ['recicaveis', 'reuso_economia', 'aprender'],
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
    selectedCategory?: string | null;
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

    // 1. Peso principal: categoria escolhida no filtro / busca
    if (selectedCategory) {
        const cat = normalizeTag(selectedCategory);
        addWeight(cat, 5, `Categoria: ${cat}`);
        if (cat === 'eletronicos') {
            addWeight('logistica_reversa', 2, `Categoria: ${cat}`);
        }
        if (cat === 'oleo') {
            addWeight('descarte_seguro', 2, `Categoria: ${cat}`);
        }
    }

    // 2. Pesos das respostas do Quiz Ecológico Inteligente
    if (quizAnswers.hasHazardousOrBattery === 'sim') {
        addWeight('pilhas', 4, 'Quiz: item com bateria/risco');
        addWeight('eletronicos', 3, 'Quiz: item com bateria/risco');
        addWeight('logistica_reversa', 3, 'Quiz: item com bateria/risco');
    }

    if (quizAnswers.frequency === 'frequente') {
        addWeight('recicaveis', 3, 'Quiz: descarte frequente');
        addWeight('reuso_economia', 2, 'Quiz: descarte frequente');
    }

    if (quizAnswers.goal === 'descarte_seguro') {
        addWeight('descarte_seguro', 3, 'Quiz: foco em descarte seguro');
    } else if (quizAnswers.goal === 'reuso_economia') {
        addWeight('reuso_economia', 3, 'Quiz: foco em reuso e economia');
    } else if (quizAnswers.goal === 'aprender') {
        addWeight('aprender', 3, 'Quiz: foco em aprender triagem');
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

        // Leve bônus para anúncios com menos impressões quando empatarem em relevância
        const tieBreaker = score > 0 ? score - (ad.impressions ?? 0) * 0.001 : -(ad.impressions ?? 0) * 0.001;
        const currentBestTieBreaker = bestMatch
            ? bestMatch.score > 0
                ? bestMatch.score - (bestMatch.ad.impressions ?? 0) * 0.001
                : -(bestMatch.ad.impressions ?? 0) * 0.001
            : -Infinity;

        if (!bestMatch || tieBreaker > currentBestTieBreaker) {
            bestMatch = {
                ad,
                score,
                reasons: matchedReasons.length > 0 ? matchedReasons : ['Apoio geral ao consumo responsável'],
            };
        }
    }

    return bestMatch;
}