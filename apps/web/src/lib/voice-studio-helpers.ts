import type { AuditionLanguage, ResponseLanguage, TtsVoice } from '@ai-brdr/shared';

export const TTS_VOICE_DOCS_URL =
  'https://developers.openai.com/api/docs/guides/text-to-speech#voice-options';

export const STUDIO_COMPARISON_CRITERIA: readonly string[] = [
  'Softness',
  'Naturalness',
  'Pronunciation of AI brdr & Sachin Kumar Ratour ji',
  'Clarity',
  'Hindi–English fluency',
];

/** Approximate low/high cost per generated clip (USD), based on the ~$0.015/min average. */
const MIN_USD_PER_CLIP = 0.0015;
const MAX_USD_PER_CLIP = 0.005;

export function sampleKey(voice: TtsVoice, language: AuditionLanguage): string {
  return `${voice}:${language}`;
}

export function browserSampleKey(voiceURI: string, language: AuditionLanguage): string {
  return `browser:${voiceURI}:${language}`;
}

/** Hindi vs English language tags for locally spoken assistant replies. */
export function langTagsForText(text: string): readonly string[] {
  return /[\u0900-\u097F]/.test(text)
    ? ['hi-IN', 'hi']
    : ['en-IN', 'en-US', 'en-GB', 'en'];
}

/** Language tags derived from the detected user message / response language. */
export function langTagsForResponseLanguage(language: ResponseLanguage): readonly string[] {
  return language === 'english'
    ? ['en-IN', 'en-US', 'en-GB', 'en']
    : ['hi-IN', 'hi'];
}

/** Only audition a sentence on a voice whose language actually matches. */
export function voiceSupportsAuditionLanguage(lang: string, language: AuditionLanguage): boolean {
  const prefix = language === 'hindi' ? 'hi' : 'en';
  return lang.toLowerCase().startsWith(prefix);
}

/** Honest range: only OpenAI billing shows the exact amount for generated audio tokens. */
export function formatAuditionCostEstimate(sampleCount: number): string {
  if (sampleCount <= 0) return '$0.00';
  const low = sampleCount * MIN_USD_PER_CLIP;
  const high = sampleCount * MAX_USD_PER_CLIP;
  return `~$${low.toFixed(3)}–$${high.toFixed(2)}`;
}
