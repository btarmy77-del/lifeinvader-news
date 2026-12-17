import type {
  HumanizationMode,
  ModeDefinition,
  RewritingIntensity,
} from './types.js';

export const HUMANIZATION_MODES: Record<HumanizationMode, ModeDefinition> = {
  news: {
    id: 'news',
    label: 'News & Journalism',
    shortLabel: 'Newsroom',
    description:
      'AP/Reuters-style editorial prose: crisp leads, natural attribution, zero hype or AI wrap-ups.',
    temperature: 0.72,
    guidance:
      "Write like an experienced print or wire journalist filing clean copy for an editor. Put the strongest news fact first in plain, active English. Use natural attribution ('..., officials said' or '..., the agency reported' mid-sentence or at the end) rather than opening sentences with 'According to...'. Vary paragraph length—allow crisp 1-sentence news paragraphs alongside 2-3 sentence blocks. NEVER end paragraphs with editorializing wrap-up sentences ('Overall, this marks...', 'It remains to be seen...'). Cut all hype adjectives, participial ', -ing' tails, and AI clichés, while keeping every quote, name, title, date, and number 100% intact.",
  },
  casual: {
    id: 'casual',
    label: 'Casual Human',
    shortLabel: 'Casual',
    description:
      'Natural everyday language with relaxed phrasing and contractions.',
    temperature: 0.78,
    guidance:
      "Write like an articulate everyday person explaining something naturally. Use natural contractions (don't, it's, we're) where appropriate, straightforward idioms, and varied sentence lengths. Avoid stiff transitions and corporate or academic jargon unless the source requires a specific technical term.",
  },
  academic: {
    id: 'academic',
    label: 'Academic Human',
    shortLabel: 'Academic',
    description:
      'Natural university-level scholarly prose without robotic padding.',
    temperature: 0.58,
    guidance:
      "Write like a thoughtful university researcher or graduate writer. Maintain scholarly rigor, precise terminology, and objective nuance, but eliminate inflated phrasing, repetitive transitions ('Moreover', 'Furthermore'), and generic meta-commentary ('It is important to note that'). Vary clause structures and sentence openings naturally.",
  },
  professional: {
    id: 'professional',
    label: 'Professional Human',
    shortLabel: 'Professional',
    description:
      "Authentic workplace and business communication that respects the reader's time.",
    temperature: 0.65,
    guidance:
      "Write like an experienced colleague or leader communicating clearly at work. Be direct, credible, and polite without sounding like a canned corporate memo. Cut buzzwords ('synergy', 'leverage', 'delve into', 'tapestry') and keep sentences purposeful.",
  },
  conversational: {
    id: 'conversational',
    label: 'Conversational',
    shortLabel: 'Conversational',
    description: 'Warm, friendly, realistic spoken-rhythm prose.',
    temperature: 0.82,
    guidance:
      'Write as if speaking directly to an engaged reader over coffee. Use warm, grounded phrasing, occasional short punchy sentences alongside longer thoughts, and direct address where natural—without sounding overly chatty, cheesy, or artificial.',
  },
  simple: {
    id: 'simple',
    label: 'Simple English',
    shortLabel: 'Simple',
    description: 'Clear, plain, easy-to-understand wording with zero fluff.',
    temperature: 0.52,
    guidance:
      'Use plain, everyday words and crisp sentences so any reader grasps the point immediately. Replace dense multi-syllable jargon with clear equivalents while keeping necessary names, numbers, and factual terms intact. Keep paragraphs clean and direct.',
  },
  creative: {
    id: 'creative',
    label: 'Creative Human',
    shortLabel: 'Creative',
    description: 'Expressive, vivid, engaging prose with natural rhythm.',
    temperature: 0.88,
    guidance:
      "Write with genuine voice, concrete imagery, and rhythmic variation. Avoid purple prose and clichés ('symphony of', 'beacon of', 'tapestry of'). Let ideas unfold organically with unexpected yet natural phrasing while faithfully preserving all underlying facts.",
  },
  custom: {
    id: 'custom',
    label: 'Custom Mode',
    shortLabel: 'Custom',
    description:
      'Follow your own custom tone, audience, or style instructions.',
    temperature: 0.72,
    guidance:
      "Follow the user's custom style instructions closely while keeping the writing grounded, natural, and faithful to the original facts and intent.",
  },
};

export const MODE_LIST: ModeDefinition[] = Object.values(HUMANIZATION_MODES);

export const INTENSITY_GUIDANCE: Record<
  RewritingIntensity,
  { label: string; description: string; instruction: string; tempOffset: number }
> = {
  light: {
    label: 'Light',
    description:
      'Gentle polish: removes obvious AI clichés and stiff phrasing while keeping structure close.',
    instruction:
      'Make light, surgical edits: keep most of the original sentence order and phrasing where it already reads well, and focus on removing robotic clichés, stiff transitions, and repetitive sentence openings.',
    tempOffset: -0.1,
  },
  balanced: {
    label: 'Balanced',
    description:
      'Natural rewrite: reshapes phrasing, rhythm, and sentence variety while keeping structure aligned.',
    instruction:
      'Perform a balanced, thorough rewrite: reshape awkward or formulaic sentences, vary sentence lengths naturally, replace generic AI phrasing with authentic human expression, and keep every fact and logical connection intact.',
    tempOffset: 0,
  },
  deep: {
    label: 'Deep',
    description:
      'Full structural refresh: reimagines sentence flow and rhythm from the ground up.',
    instruction:
      'Perform a deep structural rewrite: rethink how each idea is phrased from scratch so there is no trace of template-like AI cadence. Combine or split sentences naturally, vary rhythm significantly, and preserve 100% of the factual meaning, terms, and tone.',
    tempOffset: 0.08,
  },
};

export const SUPPORTED_LANGUAGES = [
  'Auto-detect',
  'English',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Italian',
  'Dutch',
  'Polish',
  'Russian',
  'Hindi',
  'Arabic',
  'Chinese',
  'Japanese',
  'Korean',
  'Turkish',
  'Indonesian',
] as const;
