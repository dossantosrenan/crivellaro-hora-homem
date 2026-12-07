/** Busca dos filtros: ignora acentos/maiúsculas; ordena início → início de palavra → contém. */
export type Opcao = readonly [valor: string, rotulo: string];

export const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Ordena: começa com o texto → alguma palavra começa com o texto → contém. Puro (testável). */
export function filtrarOpcoes(opcoes: readonly Opcao[], texto: string, max = 100): Opcao[] {
  const t = normalizar(texto);
  if (!t) return opcoes.slice(0, max);
  const inicio: Opcao[] = [], palavra: Opcao[] = [], contem: Opcao[] = [];
  for (const o of opcoes) {
    const r = normalizar(o[1]);
    if (r.startsWith(t)) inicio.push(o);
    else if (r.split(/[\s.\-()/]+/).some(p => p.startsWith(t))) palavra.push(o);
    else if (r.includes(t)) contem.push(o);
  }
  return [...inicio, ...palavra, ...contem].slice(0, max);
}

