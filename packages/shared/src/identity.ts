/**
 * Product identity, time-aware greeting and deterministic identity responses.
 * These exact strings are the single source of truth for both text UI and
 * voice/TTS: spoken and displayed identity output uses ASSISTANT_SPOKEN_NAME
 * ('AI Brother') so voice and text remain consistent.
 */

export const PRODUCT_NAME = 'AI-brdr';
export const DASHBOARD_TITLE = 'AI-brdr Intelligence System';
export const ASSISTANT_SPOKEN_NAME = 'AI Brother';
export const ASSISTANT_SPOKEN_PRONUNCIATION = 'AI Brother';
export const CREATOR_NAME = 'Sachin Kumar Ratour ji';
export const OWNER_NAME = 'Sachin Kumar Rathour';
export const GREETING_TIME_ZONE = 'Asia/Kolkata';

export type GreetingPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

/** Inclusive start hours (Asia/Kolkata, 0–23). Each boundary is configurable. */
export interface GreetingBoundaries {
  readonly morningStart: number;
  readonly afternoonStart: number;
  readonly eveningStart: number;
  readonly nightStart: number;
}

export const DEFAULT_GREETING_BOUNDARIES: GreetingBoundaries = {
  morningStart: 5,
  afternoonStart: 12,
  eveningStart: 17,
  nightStart: 21,
};

export const GREETINGS: Readonly<Record<GreetingPeriod, string>> = {
  morning: `Good morning ${CREATOR_NAME}.`,
  afternoon: `Good afternoon ${CREATOR_NAME}.`,
  evening: `Good evening ${CREATOR_NAME}.`,
  night: `Good night ${CREATOR_NAME}.`,
};

export const IDENTITY_RESPONSES = {
  name: `Mera naam ${ASSISTANT_SPOKEN_NAME} hai.`,
  creator: `Mujhe ${CREATOR_NAME} ne banaya hai.`,
  identity: `Main ${ASSISTANT_SPOKEN_NAME} hoon. Mujhe ${CREATOR_NAME} ne banaya hai. Main inka personal AI assistant hoon.`,
} as const;

/** Detected language of a user message; the reply always matches the current message. */
export type ResponseLanguage = 'hindi' | 'hinglish' | 'english';

export type IdentityTopic = keyof typeof IDENTITY_RESPONSES;

export const IDENTITY_RESPONSES_BY_LANGUAGE: Readonly<
  Record<ResponseLanguage, Readonly<Record<IdentityTopic, string>>>
> = {
  hindi: {
    name: `मेरा नाम ${ASSISTANT_SPOKEN_NAME} है।`,
    creator: `मुझे ${CREATOR_NAME} ने बनाया है।`,
    identity: `मैं ${ASSISTANT_SPOKEN_NAME} हूँ। मुझे ${CREATOR_NAME} ने बनाया है। मैं उनका व्यक्तिगत AI सहायक हूँ।`,
  },
  hinglish: IDENTITY_RESPONSES,
  english: {
    name: `My name is ${ASSISTANT_SPOKEN_NAME}.`,
    creator: `I was created by ${CREATOR_NAME}.`,
    identity: `I am ${ASSISTANT_SPOKEN_NAME}. I was created by ${CREATOR_NAME}. I am their personal AI assistant.`,
  },
};

export const GREETING_RESPONSES_BY_LANGUAGE: Readonly<Record<ResponseLanguage, string>> = {
  hindi: `नमस्ते! मैं ${ASSISTANT_SPOKEN_NAME} हूँ, मैं बिल्कुल ठीक हूँ। आप कैसे हैं? मैं आपकी क्या मदद कर सकता हूँ?`,
  hinglish: `Namaste! Main ${ASSISTANT_SPOKEN_NAME} hoon, main bilkul theek hoon. Aap kaise hain? Main aapki kya madad kar sakta hoon?`,
  english: `Hello! I am ${ASSISTANT_SPOKEN_NAME}, and I am doing well. How are you? How can I help you today?`,
};

export interface IdentityPrompt {
  readonly topic: IdentityTopic;
  readonly english: string;
  readonly hindi: string;
}

export const IDENTITY_PROMPTS: readonly IdentityPrompt[] = [
  {
    topic: 'name',
    english: 'What is your name?',
    hindi: 'तुम्हारा नाम क्या है?',
  },
  {
    topic: 'creator',
    english: 'Who created you?',
    hindi: 'तुम्हें किसने बनाया है?',
  },
  {
    topic: 'identity',
    english: 'Who are you?',
    hindi: 'तुम कौन हो?',
  },
];

/** Returns the Asia/Kolkata local hour (0–23) for the given instant. */
export function getKolkataHour(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: GREETING_TIME_ZONE,
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const raw = parts.find((part) => part.type === 'hour')?.value ?? '0';
  return Number.parseInt(raw, 10) % 24;
}

export function getGreetingPeriod(
  hour: number,
  boundaries: GreetingBoundaries = DEFAULT_GREETING_BOUNDARIES,
): GreetingPeriod {
  if (hour >= boundaries.nightStart || hour < boundaries.morningStart) return 'night';
  if (hour >= boundaries.eveningStart) return 'evening';
  if (hour >= boundaries.afternoonStart) return 'afternoon';
  return 'morning';
}

export function getGreeting(
  date: Date = new Date(),
  boundaries: GreetingBoundaries = DEFAULT_GREETING_BOUNDARIES,
): string {
  return GREETINGS[getGreetingPeriod(getKolkataHour(date), boundaries)];
}

/** Case-, punctuation- and script-tolerant normalization for identity questions. */
export function normalizeQuestion(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Unicode-aware space boundaries: `\b` is ASCII-only and breaks on Devanagari.
const CREATOR_PATTERNS: readonly RegExp[] = [
  /(?:^|\s)(?:who|kaun|कौन)\s.*(?:created|made|built|banaya|banaaya|बनाया|बनाई)(?:\s|$)/,
  /(?:^|\s)(?:created|made|built)\s+(?:you|ai\s+(?:brdr|brother))(?:\s|$)/,
  /(?:^|\s)(?:kisne|किसने|किस\s+ने|kinhone|किन्होंने|निर्माता)(?:\s|$)/,
  /(?:^|\s)created\s+by(?:\s|$)/,
  /(?:^|\s)(?:your\s+creator|creator|निर्माता)(?:\s|$)/,
];

const NAME_PATTERNS: readonly RegExp[] = [
  /(?:^|\s)(?:what|kya|क्या)\s.*(?:name|naam|नाम)(?:\s|$)/,
  /(?:^|\s)(?:your|tumhara|tumhare|aapka|aapke|apna|apne|tera|तेरा|आपका|आपके|तुम्हारा|तुम्हारे|अपना|अपने)\s.*(?:name|naam|नाम)(?:\s|$)/,
  /(?:^|\s)(?:tell\s+me\s+(?:your\s+)?name|name\s+(?:please|batao|bataiye)|naam\s+(?:kya|batao|bataiye|batana)|नाम\s+(?:क्या|बताओ|बताइए|बताना))(?:\s|$)/,
  /^(?:name|naam|नाम)(?:\s|$)/,
];

const IDENTITY_PATTERNS: readonly RegExp[] = [
  /(?:^|\s)(?:who are you|what are you|kaun ho|kaun hai|kaun hoon|कौन हो|कौन हैं|कौन हूँ|कौन हूं)(?:\s|$)/,
  /(?:^|\s)(?:introduce yourself|apne\s+baa?re|अपने\s+बारे|parichay|परिचय)(?:\s|$)/,
  /(?:^|\s)ai\s+(?:brdr|brother)\s+(?:kaun|kya|who|what)(?:\s|$)/,
];

/** Romanized Hindi/Hinglish words that identify Hindi as the dominant language. */
const ROMAN_HINDI_WORDS = new Set([
  'aap', 'aapka', 'aapke', 'aapko', 'acha', 'achha', 'abhi', 'apna', 'apne', 'aur', 'badhiya',
  'bataiye', 'batao', 'bilkul', 'boliye', 'bolo', 'bhi', 'chahiye', 'dhanyavaad', 'hain', 'hai',
  'haan', 'han', 'ho', 'hoga', 'honge', 'hoon', 'hun', 'hum', 'ja', 'ji', 'kahan', 'kaise',
  'kaisa', 'kaisi', 'kal', 'karo', 'kaun', 'khush', 'kisne', 'kya', 'kyu', 'kyun', 'madad',
  'main', 'mein', 'mera', 'meri', 'mere', 'milke', 'mujhe', 'mujhko', 'naam', 'nahi', 'nahin',
  'namaskar', 'namaste', 'sab', 'sakta', 'sakti', 'samajh', 'shukriya', 'sunao',
  'sunie', 'suno', 'theek', 'tum', 'tumhara', 'tumhare', 'tumhe',
  'tumhen', 'unhone', 'unhonne', 'banaaya', 'banaya', 'banaye', 'banao', 'kaunsa',
]);

const ENGLISH_WORDS = new Set([
  'a', 'am', 'an', 'and', 'are', 'assistant', 'can', 'could', 'created', 'do', 'does', 'doing',
  'draft', 'evening', 'fine', 'for', 'good', 'hello', 'help', 'hey', 'how', 'i', 'in', 'is',
  'it', 'just', 'made', 'me', 'morning', 'my', 'name', 'night', 'of', 'okay', 'please', 'say',
  'tell', 'thank', 'thanks', 'the', 'their', 'this', 'today', 'to', 'well', 'what', 'when',
  'where', 'who', 'why', 'will', 'with', 'would', 'you', 'your', 'yourself',
]);

const DEVANAGARI_CHARS = /[\u0900-\u097F]/g;
const LATIN_WORDS = /[a-z]+/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Removes known proper names so they never skew per-message language detection. */
function withoutProperNames(text: string): string {
  let result = text;
  for (const name of [
    ASSISTANT_SPOKEN_NAME,
    ASSISTANT_SPOKEN_PRONUNCIATION,
    PRODUCT_NAME,
    CREATOR_NAME,
    'ai brdr',
    'ai brother',
    'sachin kumar ratour ji',
  ]) {
    result = result.replace(new RegExp(escapeRegExp(name), 'gi'), ' ');
  }
  return result;
}

/**
 * Detects the dominant language of one user message (never a sticky conversation default).
 * Devanagari script wins when present; otherwise Romanized Hindi vs English word signals decide.
 */
export function detectResponseLanguage(input: string): ResponseLanguage {
  const cleaned = withoutProperNames(input.normalize('NFKC'));
  const devanagariCount = (cleaned.match(DEVANAGARI_CHARS) ?? []).length;
  const latinWords = cleaned.toLowerCase().match(LATIN_WORDS) ?? [];

  let romanHindi = 0;
  let english = 0;
  let neutralLatin = 0;
  for (const word of latinWords) {
    if (ROMAN_HINDI_WORDS.has(word)) romanHindi += 1;
    else if (ENGLISH_WORDS.has(word)) english += 1;
    else if (word.length >= 3) neutralLatin += 1;
  }

  const hindiScore = devanagariCount * 2 + romanHindi * 3;
  const englishScore = english * 3 + neutralLatin;
  if (devanagariCount > 0 && hindiScore >= englishScore) return 'hindi';
  if (devanagariCount >= 3 && devanagariCount >= english * 2) return 'hindi';
  if (romanHindi > 0 && romanHindi >= english) return 'hinglish';
  return 'english';
}

/** Basic AI Brother questions handled alongside the existing identity responses. */
export type BasicQuestionId =
  | 'introduction'
  | 'whoAmI'
  | 'creator'
  | 'relationship'
  | 'capabilities'
  | 'understandsHindi'
  | 'understandsEnglish'
  | 'howAreYou'
  | 'personalAssistant'
  | 'purpose';

export type BasicQuestionResponses = Readonly<Record<ResponseLanguage, string>>;

export const BASIC_QUESTION_RESPONSES: Readonly<
  Record<BasicQuestionId, BasicQuestionResponses>
> = {
  introduction: {
    hindi: `मेरा नाम ${ASSISTANT_SPOKEN_NAME} है। मुझे ${OWNER_NAME} जी ने बनाया है। मैं उनका Personal AI Assistant हूँ। मैं उनके सवालों के जवाब देने, जानकारी खोजने, कोडिंग और कंप्यूटर से जुड़े कामों में मदद करता हूँ।`,
    hinglish: `Mera naam ${ASSISTANT_SPOKEN_NAME} hai. Mujhe ${OWNER_NAME} ji ne banaya hai. Main unka Personal AI Assistant hoon. Main unke sawalon ke jawab dene, jaankari khojne, coding aur computer se jude kaamon mein madad karta hoon.`,
    english: `My name is ${ASSISTANT_SPOKEN_NAME}. I was created by ${OWNER_NAME}. I am his personal AI assistant. I help with answering questions, research, coding, and computer-related tasks.`,
  },
  whoAmI: {
    hindi: `आप ${OWNER_NAME} जी हैं।`,
    hinglish: `Aap ${OWNER_NAME} ji hain.`,
    english: `You are ${OWNER_NAME}.`,
  },
  creator: {
    hindi: `मुझे ${OWNER_NAME} जी ने बनाया है।`,
    hinglish: `Mujhe ${OWNER_NAME} ji ne banaya hai.`,
    english: `I was created by ${OWNER_NAME}.`,
  },
  relationship: {
    hindi: `मैं आपका Personal AI Assistant हूँ और आपके कामों में मदद करने के लिए बनाया गया हूँ।`,
    hinglish: `Main aapka Personal AI Assistant hoon aur aapke kaamon mein madad karne ke liye banaya gaya hoon.`,
    english: `I am your personal AI assistant, here to help you with your tasks.`,
  },
  capabilities: {
    hindi: `मैं आपके सवालों के जवाब दे सकता हूँ, जानकारी खोजने, कोडिंग, रिसर्च और कंप्यूटर से जुड़े कामों में मदद कर सकता हूँ।`,
    hinglish: `Main aapke sawalon ke jawab de sakta hoon, jaankari khojne, coding, research aur computer se jude kaamon mein madad kar sakta hoon.`,
    english: `I can answer questions and help with research, coding, information gathering, and computer-related tasks.`,
  },
  understandsHindi: {
    hindi: `जी हाँ, मैं हिंदी और Hinglish समझ सकता हूँ और हिंदी में जवाब दे सकता हूँ।`,
    hinglish: `Ji haan, main Hindi aur Hinglish samajh sakta hoon aur Hindi mein jawab de sakta hoon.`,
    english: `Yes, I understand Hindi and Hinglish and can respond in Hindi.`,
  },
  understandsEnglish: {
    hindi: `जी हाँ, मैं English भी समझ सकता हूँ।`,
    hinglish: `Ji haan, main English bhi samajh sakta hoon.`,
    english: `Yes, I understand and communicate in English.`,
  },
  howAreYou: {
    hindi: `मैं बिल्कुल बढ़िया हूँ। आपका धन्यवाद!`,
    hinglish: `Main bilkul badhiya hoon. Aapka dhanyavaad!`,
    english: `I'm doing great. Thank you!`,
  },
  personalAssistant: {
    hindi: `जी हाँ, मैं आपका Personal AI Assistant हूँ।`,
    hinglish: `Ji haan, main aapka Personal AI Assistant hoon.`,
    english: `Yes, I am your personal AI assistant.`,
  },
  purpose: {
    hindi: `मेरा उद्देश्य आपके कामों को आसान बनाना और एक भरोसेमंद AI Assistant के रूप में आपकी मदद करना है।`,
    hinglish: `Mera uddeshya aapke kaamon ko aasan banana aur ek bharosemand AI Assistant ke roop mein aapki madad karna hai.`,
    english: `My purpose is to make your work easier and help you as a reliable AI assistant.`,
  },
};

const BASIC_QUESTION_PATTERNS: Readonly<
  Record<BasicQuestionId, readonly RegExp[]>
> = {
  introduction: [
    /(?:^|\s)(?:अपना\s+परिचय(?:\s+दो|\s+बताओ)?|परिचय\s+(?:दो|बताओ)|(?:give\s+(?:me\s+)?|your\s+)introduction)(?:\s|$)/,
  ],
  whoAmI: [
    /(?:^|\s)(?:मैं\s+कौन\s+हूँ|मैं\s+कौन\s+हूं|मुझे\s+बताओ\s+मैं\s+कौन\s+हूँ|मुझे\s+बताओ\s+मैं\s+कौन\s+हूं|main\s+kaun\s+hoon|who\s+am\s+i|tell\s+me\s+who\s+i\s+am)(?:\s|$)/,
  ],
  creator: [
    /(?:^|\s)(?:तुम्हें\s+किसने\s+बनाया|आपको\s+किसने\s+बनाया|tumhe\s+kisne\s+banaya|aapko\s+kisne\s+banaya|who\s+(?:created|made)\s+you)(?:\s|$)/,
  ],
  relationship: [
    /(?:^|\s)(?:तुम\s+मेरे\s+लिए\s+क्या\s+हो|आप\s+मेरे\s+लिए\s+क्या\s+हैं|tum\s+mere\s+liye\s+kya\s+ho|what\s+are\s+you\s+to\s+me)(?:\s|$)/,
  ],
  capabilities: [
    /(?:^|\s)(?:तुम\s+क्या\s+क्या\s+कर\s+सकते\s+हो|आप\s+क्या\s+कर\s+सकते\s+हैं|tum\s+kya\s+kya\s+kar\s+sakte\s+ho|what\s+can\s+you\s+do|what\s+can\s+you\s+help\s+with)(?:\s|$)/,
  ],
  understandsHindi: [
    /(?:^|\s)(?:क्या\s+तुम\s+हिंदी\s+समझते\s+हो|क्या\s+तुम\s+हिन्दी\s+समझते\s+हो|क्या\s+आप\s+हिंदी\s+समझते\s+हैं|kya\s+tum\s+hindi\s+samajhte\s+ho|do\s+you\s+understand\s+hindi|can\s+you\s+understand\s+hindi|do\s+you\s+speak\s+hindi)(?:\s|$)/,
  ],
  understandsEnglish: [
    /(?:^|\s)(?:क्या\s+तुम\s+english\s+समझते\s+हो|क्या\s+आप\s+english\s+समझते\s+हैं|kya\s+tum\s+english\s+samajhte\s+ho|do\s+you\s+understand\s+english|can\s+you\s+understand\s+english|do\s+you\s+speak\s+english)(?:\s|$)/,
  ],
  howAreYou: [
    /(?:^|\s)(?:तुम\s+कैसे\s+हो|आप\s+कैसे\s+हैं|tum\s+kaise\s+ho|aap\s+kaise\s+hain|how\s+are\s+you)(?:\s|$)/,
  ],
  personalAssistant: [
    /(?:^|\s)(?:क्या\s+तुम\s+मेरे\s+personal\s+assistant\s+हो|क्या\s+आप\s+मेरे\s+personal\s+assistant\s+हैं|kya\s+tum\s+mere\s+personal\s+assistant\s+ho|are\s+you\s+my\s+personal\s+assistant)(?:\s|$)/,
  ],
  purpose: [
    /(?:^|\s)(?:तुम्हारा\s+उद्देश्य\s+क्या\s+है|आपका\s+उद्देश्य\s+क्या\s+है|tumhara\s+uddeshya\s+kya\s+hai|what\s+is\s+your\s+purpose)(?:\s|$)/,
  ],
};

const GREETING_PATTERNS: readonly RegExp[] = [
  /(?:^|\s)(?:hello|hi|hey|namaste|namaskar|नमस्ते|नमस्कार)(?:\s|$)/,
  /(?:^|\s)(?:how\s+are\s+you|how\s+do\s+you\s+do|kaise\s+ho|kaise\s+hain|कैसे\s+हो|कैसे\s+हैं|कैसा\s+हो|कैसी\s+हो|ठीक\s+हो|सब\s+ठीक|theek\s+ho)(?:\s|$)/,
  /(?:^|\s)(?:good\s+(?:morning|afternoon|evening|night)|सुप्रभात|शुभ\s+संध्या|शुभ\s+रात्रि)(?:\s|$)/,
];

/**
 * Returns the fixed response for a supported basic, identity or greeting question in the
 * language detected from the current input (or an explicitly supplied language).
 */
export function getIdentityResponse(
  input: string,
  language: ResponseLanguage = detectResponseLanguage(input),
): string | null {
  const normalized = normalizeQuestion(input);
  if (!normalized) return null;

  for (const id of Object.keys(BASIC_QUESTION_PATTERNS) as BasicQuestionId[]) {
    if (BASIC_QUESTION_PATTERNS[id].some((pattern) => pattern.test(normalized))) {
      return BASIC_QUESTION_RESPONSES[id][language];
    }
  }

  const responses = IDENTITY_RESPONSES_BY_LANGUAGE[language];
  if (CREATOR_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return responses.creator;
  }
  if (NAME_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return responses.name;
  }
  if (IDENTITY_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return responses.identity;
  }
  if (GREETING_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return GREETING_RESPONSES_BY_LANGUAGE[language];
  }
  return null;
}
