/**
 * funcoesOperacionais.tsx — lista ÚNICA de funções e galpões usada em todas as telas.
 * Para incluir uma função nova, basta adicioná-la em FUNCOES_OPERACIONAIS.
 *
 * A função é gravada junto ao nome, como o sistema já fazia: "João (Empilhadeirista)".
 * Operador de Triagem é a função padrão e fica só com o nome.
 */
export const FUNCAO_PADRAO = 'Operador de Triagem';

export const FUNCOES_OPERACIONAIS = [
  'Operador de Triagem',
  'Operador de Prensa',
  'Empilhadeirista',
  'Tratorista',
] as const;

export type FuncaoOperacional = (typeof FUNCOES_OPERACIONAIS)[number];

export const GALPOES = ['G1', 'G2', 'G3', 'G4'] as const;
export type Galpao = (typeof GALPOES)[number];

/** "João" + "Empilhadeirista" → "João (Empilhadeirista)". */
export function rotuloComFuncao(nome: string, funcao: string): string {
  const limpo = nome.trim();
  return funcao === FUNCAO_PADRAO ? limpo : `${limpo} (${funcao})`;
}

/** Lê a função a partir do nome gravado. */
export function funcaoDoNome(nome: string): FuncaoOperacional {
  const m = /\(([^)]+)\)\s*$/.exec(nome);
  const achada = FUNCOES_OPERACIONAIS.find(f => f.toLowerCase() === m?.[1].trim().toLowerCase());
  return achada ?? FUNCAO_PADRAO;
}

/** "G2 - Piloto" → "G2". Qualquer outra coisa → G2 (galpão piloto). */
export function galpaoValido(valor?: string | null): Galpao {
  const m = /G([1-4])/i.exec(valor ?? '');
  return (m ? `G${m[1]}` : 'G2') as Galpao;
}
