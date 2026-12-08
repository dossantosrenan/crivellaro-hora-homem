/**
 * ruas.ts — lista ÚNICA das ruas de produção.
 *
 * Todas as ruas (2.01 a 2.12) recebem duas caçambas ao mesmo tempo. Para não
 * misturar processos, cada uma tem duas posições: /01 e /02 (24 posições).
 *
 * Processos antigos gravados sem posição (ex.: "2.05") são tratados como
 * "2.05/01" — ver normalizarRua().
 */
/** Ruas sem divisão (hoje nenhuma — todas têm duas posições). */
export const RUAS_SIMPLES = [] as const;
export const RUAS_DIVIDIDAS = ['2.01', '2.02', '2.03', '2.04', '2.05', '2.06', '2.07', '2.08', '2.09', '2.10', '2.11', '2.12'] as const;
export const POSICOES = ['01', '02'] as const;

export const RUAS_PRODUCAO: string[] = [
  ...RUAS_SIMPLES,
  ...RUAS_DIVIDIDAS.flatMap(r => POSICOES.map(p => `${r}/${p}`)),
];

/** "2.11" (antigo, sem posição) → "2.11/01". Rua já com posição volta igual. */
export function normalizarRua(rua: string | null | undefined): string {
  const r = (rua ?? '').trim();
  return (RUAS_DIVIDIDAS as readonly string[]).includes(r) ? `${r}/01` : r;
}

/** Rua "mãe": "2.11/02" → "2.11". */
export const ruaMae = (rua: string) => normalizarRua(rua).split('/')[0];

export const ehRuaValida = (rua: string) => RUAS_PRODUCAO.includes(normalizarRua(rua));

/**
 * Migração automática: processos ABERTOS gravados sem posição ("2.11")
 * passam para a posição /01 ("2.11/01"), junto com as sessões deles.
 * Finalizados ficam como estão (histórico).
 */
export function migrarRuasDivididas<
  P extends { id: string; rua: string; status: string },
  A extends { processo_id: string; rua: string }
>(processos: P[], alocacoes: A[]): { processos: P[]; alocacoes: A[]; mudou: boolean } {
  const migrados = new Map<string, string>();
  const novosP = processos.map(p => {
    const nova = normalizarRua(p.rua);
    if (p.status === 'FINALIZADO' || nova === p.rua) return p;
    migrados.set(p.id, nova);
    return { ...p, rua: nova };
  });
  if (migrados.size === 0) return { processos, alocacoes, mudou: false };
  const novosA = alocacoes.map(a => (migrados.has(a.processo_id) ? { ...a, rua: migrados.get(a.processo_id)! } : a));
  return { processos: novosP, alocacoes: novosA, mudou: true };
}
