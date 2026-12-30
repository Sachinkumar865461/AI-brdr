import { describe, expect, it } from 'vitest';
import {
  browserSampleKey,
  formatAuditionCostEstimate,
  langTagsForResponseLanguage,
  langTagsForText,
  sampleKey,
  voiceSupportsAuditionLanguage,
} from './voice-studio-helpers';

describe('voice studio helpers', () => {
  it('builds stable sample keys', () => {
    expect(sampleKey('coral', 'hindi')).toBe('coral:hindi');
    expect(sampleKey('nova', 'english')).toBe('nova:english');
    expect(browserSampleKey('Zira', 'hindi')).toBe('browser:Zira:hindi');
  });

  it('reports zero cost for no samples and a small honest range for auditions', () => {
    expect(formatAuditionCostEstimate(0)).toBe('$0.00');
    expect(formatAuditionCostEstimate(2)).toBe('~$0.003–$0.01');
    expect(formatAuditionCostEstimate(26)).toBe('~$0.039–$0.13');
  });

  it('detects Hindi vs English for local speech', () => {
    expect(langTagsForText('Mera naam AI brdr hai.')).toEqual(['en-IN', 'en-US', 'en-GB', 'en']);
    expect(langTagsForText('नमस्ते, मेरा नाम AI brdr है।')).toEqual(['hi-IN', 'hi']);
  });

  it('maps detected response language to matching voice tags', () => {
    expect(langTagsForResponseLanguage('english')).toEqual(['en-IN', 'en-US', 'en-GB', 'en']);
    expect(langTagsForResponseLanguage('hindi')).toEqual(['hi-IN', 'hi']);
    expect(langTagsForResponseLanguage('hinglish')).toEqual(['hi-IN', 'hi']);
  });

  it('only allows audition on language-compatible browser voices', () => {
    expect(voiceSupportsAuditionLanguage('hi-IN', 'hindi')).toBe(true);
    expect(voiceSupportsAuditionLanguage('en-US', 'hindi')).toBe(false);
    expect(voiceSupportsAuditionLanguage('en-US', 'english')).toBe(true);
    expect(voiceSupportsAuditionLanguage('hi-IN', 'english')).toBe(false);
  });
});