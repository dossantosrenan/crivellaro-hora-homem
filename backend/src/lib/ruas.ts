/**
 * Ruas de produção (espelho de frontend/src/features/ruas/ruas.ts).
 * Todas as ruas (2.01 a 2.12) têm duas posições: /01 e /02.
 */
export const RUAS_SIMPLES: string[] = [];
export const RUAS_DIVIDIDAS = ['2.01', '2.02', '2.03', '2.04', '2.05', '2.06', '2.07', '2.08', '2.09', '2.10', '2.11', '2.12'];
export const RUAS_PRODUCAO = [...RUAS_SIMPLES, ...RUAS_DIVIDIDAS.flatMap(r => [`${r}/01`, `${r}/02`])];
