import { migration001Initial, type Migration } from './001_initial.js';

export type { Migration };
export const MIGRATIONS: readonly Migration[] = [migration001Initial];
