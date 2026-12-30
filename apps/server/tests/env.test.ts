import { describe, expect, it } from 'vitest';
import { hasOpenAiKey, loadEnv, publicEnvSummary } from '../src/config/env.js';

describe('loadEnv', () => {
  it('applies safe local defaults', () => {
    const env = loadEnv({});
    expect(env.NODE_ENV).toBe('development');
    expect(env.HOST).toBe('127.0.0.1');
    expect(env.PORT).toBe(3001);
    expect(env.DATABASE_PATH).toBe('data/ai-brdr.db');
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173', 'http://127.0.0.1:5173']);
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(hasOpenAiKey(env)).toBe(false);
  });

  it('treats an empty API key as not configured', () => {
    const env = loadEnv({ OPENAI_API_KEY: '   ' });
    expect(hasOpenAiKey(env)).toBe(false);
    expect(JSON.stringify(publicEnvSummary(env))).not.toContain('OPENAI_API_KEY');
  });

  it('rejects wildcard CORS origins', () => {
    expect(() => loadEnv({ CORS_ORIGINS: '*' })).toThrow(/Wildcard CORS origin/);
  });

  it('rejects invalid port values', () => {
    expect(() => loadEnv({ PORT: '70000' })).toThrow(/Invalid environment configuration/);
  });

  it('never exposes secret values in the public summary', () => {
    const env = loadEnv({ OPENAI_API_KEY: 'test-only-placeholder' });
    expect(hasOpenAiKey(env)).toBe(true);
    expect(JSON.stringify(publicEnvSummary(env))).not.toContain('test-only-placeholder');
  });
});
