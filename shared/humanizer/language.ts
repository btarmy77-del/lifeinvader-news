import type { DetectedLanguage } from './types.js';

interface LatinProfile {
  code: string;
  name: string;
  stopwords: string[];
  diacritics?: RegExp;
}

const LATIN_PROFILES: LatinProfile[] = [
  {
    code: 'en',
    name: 'English',
    stopwords: [
      'the', 'and', 'that', 'have', 'for', 'not', 'with', 'you', 'this', 'but',
      'his', 'from', 'they', 'say', 'her', 'she', 'will', 'one', 'all', 'would',
      'there', 'their', 'what', 'about', 'which', 'when', 'make', 'can', 'like',
      'into', 'could', 'more', 'than', 'also', 'because', 'however', 'these',
    ],
  },
  {
    code: 'es',
    name: 'Spanish',
    stopwords: [
      'que', 'los', 'las', 'para', 'con', 'una', 'por', 'como', 'pero', 'más',
      'este', 'esta', 'entre', 'sobre', 'también', 'todo', 'cuando', 'desde',
      'porque', 'donde', 'puede', 'son', 'del', 'sus', 'sin', 'muy',
    ],
    diacritics: /[ñ¿¡áéíóúü]/i,
  },
  {
    code: 'fr',
    name: 'French',
    stopwords: [
      'les', 'des', 'est', 'que', 'dans', 'pour', 'qui', 'pas', 'une', 'sur',
      'avec', 'plus', 'par', 'sont', 'mais', 'comme', 'nous', 'vous', 'cette',
      'aux', 'tout', 'fait', 'aussi', 'leur', 'entre', 'être', 'avoir',
    ],
    diacritics: /[àâçéèêëîïôùûüÿœæ]/i,
  },
  {
    code: 'de',
    name: 'German',
    stopwords: [
      'der', 'die', 'und', 'den', 'von', 'zu', 'das', 'mit', 'sich', 'des',
      'auf', 'für', 'ist', 'im', 'dem', 'nicht', 'ein', 'eine', 'als', 'auch',
      'es', 'an', 'werden', 'aus', 'er', 'hat', 'dass', 'sie', 'nach', 'bei',
    ],
    diacritics: /[äöüß]/i,
  },
  {
    code: 'pt',
    name: 'Portuguese',
    stopwords: [
      'que', 'não', 'para', 'com', 'uma', 'por', 'mais', 'como', 'mas', 'dos',
      'das', 'seu', 'sua', 'sobre', 'entre', 'também', 'quando', 'muito',
      'pode', 'são', 'isso', 'este', 'esta', 'pelo', 'pela', 'sem', 'nos',
    ],
    diacritics: /[ãõçáéíóúâêô]/i,
  },
  {
    code: 'it',
    name: 'Italian',
    stopwords: [
      'che', 'non', 'per', 'con', 'una', 'sono', 'del', 'della', 'dei', 'delle',
      'anche', 'come', 'più', 'ma', 'nel', 'nella', 'questo', 'questa', 'tutto',
      'essere', 'hanno', 'tra', 'fra', 'suo', 'sua', 'loro', 'dove',
    ],
    diacritics: /[àèéìíîòóùú]/i,
  },
  {
    code: 'nl',
    name: 'Dutch',
    stopwords: [
      'het', 'een', 'van', 'dat', 'die', 'niet', 'voor', 'met', 'zijn', 'ook',
      'maar', 'aan', 'door', 'uit', 'als', 'bij', 'worden', 'naar', 'heeft',
      'deze', 'over', 'kan', 'meer', 'wel', 'nog', 'omdat',
    ],
  },
  {
    code: 'pl',
    name: 'Polish',
    stopwords: [
      'nie', 'się', 'jest', 'jak', 'ale', 'czy', 'dla', 'tak', 'oraz', 'przez',
      'jako', 'może', 'tylko', 'tego', 'tym', 'bardzo', 'już', 'kiedy', 'gdzie',
    ],
    diacritics: /[ąćęłńóśźż]/i,
  },
  {
    code: 'tr',
    name: 'Turkish',
    stopwords: [
      'bir', 've', 'bu', 'için', 'ile', 'gibi', 'ama', 'daha', 'çok', 'olarak',
      'kadar', 'olan', 'var', 'yok', 'ancak', 'çünkü', 'sonra',
    ],
    diacritics: /[çğıöşüİ]/,
  },
  {
    code: 'id',
    name: 'Indonesian',
    stopwords: [
      'yang', 'dan', 'untuk', 'dengan', 'dari', 'ini', 'itu', 'tidak', 'dalam',
      'pada', 'adalah', 'juga', 'atau', 'karena', 'dapat', 'akan', 'sebagai',
      'oleh', 'lebih', 'sudah', 'bisa',
    ],
  },
];

export function detectLanguage(text: string): DetectedLanguage {
  const sample = text.trim();
  if (!sample) {
    return { code: 'en', name: 'English', confidence: 'low' };
  }

  const devanagari = (sample.match(/[\u0900-\u097F]/g) ?? []).length;
  const arabic = (sample.match(/[\u0600-\u06FF]/g) ?? []).length;
  const cyrillic = (sample.match(/[\u0400-\u04FF]/g) ?? []).length;
  const hangul = (sample.match(/[\uAC00-\uD7AF\u1100-\u11FF]/g) ?? []).length;
  const kana = (sample.match(/[\u3040-\u30FF]/g) ?? []).length;
  const han = (sample.match(/[\u4E00-\u9FFF]/g) ?? []).length;

  const nonSpaceLen = Math.max(sample.replace(/\s+/g, '').length, 1);

  if (kana / nonSpaceLen > 0.1 || (kana > 3 && han > 0)) {
    return { code: 'ja', name: 'Japanese', confidence: 'high' };
  }
  if (hangul / nonSpaceLen > 0.15) {
    return { code: 'ko', name: 'Korean', confidence: 'high' };
  }
  if (han / nonSpaceLen > 0.15) {
    return { code: 'zh', name: 'Chinese', confidence: 'high' };
  }
  if (devanagari / nonSpaceLen > 0.15) {
    return { code: 'hi', name: 'Hindi', confidence: 'high' };
  }
  if (arabic / nonSpaceLen > 0.15) {
    return { code: 'ar', name: 'Arabic', confidence: 'high' };
  }
  if (cyrillic / nonSpaceLen > 0.15) {
    return { code: 'ru', name: 'Russian', confidence: 'high' };
  }

  const words = sample.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  if (words.length < 3) {
    return { code: 'en', name: 'English', confidence: 'low' };
  }

  let bestProfile = LATIN_PROFILES[0];
  let bestScore = -1;
  let secondScore = -1;

  for (const profile of LATIN_PROFILES) {
    const stopSet = new Set(profile.stopwords);
    let score = 0;
    for (const word of words) {
      if (stopSet.has(word)) {
        score += 2;
      }
    }
    if (profile.diacritics && profile.diacritics.test(sample)) {
      score += 3;
    }

    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestProfile = profile;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  if (bestScore <= 0) {
    return { code: 'en', name: 'English', confidence: 'low' };
  }

  const ratio = bestScore / Math.max(words.length, 1);
  const margin = bestScore - Math.max(secondScore, 0);
  const confidence =
    ratio >= 0.25 && margin >= 3 ? 'high' : ratio >= 0.12 ? 'medium' : 'low';

  return {
    code: bestProfile.code,
    name: bestProfile.name,
    confidence,
  };
}
