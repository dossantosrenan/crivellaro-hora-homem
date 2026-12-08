/**
 * clientes.ts — lista de clientes do formulário de processo.
 *
 * Oficiais (27) + clientes digitados em "Outro cliente" que já foram usados em
 * algum processo. Como o processo vai para o banco central, o cliente novo passa
 * a aparecer na lista de TODOS os aparelhos — sem tabela nova no banco.
 */
export const OUTRO_CLIENTE = '__OUTRO__';

/** "  acme   ltda " → "ACME LTDA". */
export function normalizarNomeCliente(nome: string): string {
  return nome.replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 80);
}

/** Oficiais primeiro; depois os extras já usados, em ordem alfabética, sem repetir. */
export function clientesConhecidos(oficiais: readonly string[], processos: { cliente_id: string }[]) {
  const oficiaisSet = new Set(oficiais.map(normalizarNomeCliente));
  const extras = new Set<string>();
  for (const p of processos) {
    const n = normalizarNomeCliente(p.cliente_id ?? '');
    if (n && !oficiaisSet.has(n)) extras.add(n);
  }
  return { oficiais: [...oficiais], extras: [...extras].sort((a, b) => a.localeCompare(b, 'pt-BR')) };
}

/** Se o nome digitado já existe (ignorando maiúsculas/espaços), usa o nome existente. */
export function resolverCliente(digitado: string, conhecidos: string[]): string {
  const n = normalizarNomeCliente(digitado);
  return conhecidos.find(c => normalizarNomeCliente(c) === n) ?? n;
}
