/**
 * identidadeColaborador.ts — a MESMA pessoa nunca vira duas.
 *
 * "Paulo Alves Fidelis", "paulo  alves fidélis" e "Paulo Alves Fidelis (Empilhadeirista)"
 * são a mesma pessoa: a chave ignora maiúsculas, acentos, espaços repetidos e a função.
 * Com a lista da aba Colaboradores, o nome digitado vira a grafia do cadastro.
 * Puro e testável: node --test src/features/colaboradores/
 */

const SUFIXO_FUNCAO = /\s*\((?:Empilhadeirista|Tratorista|Operador de Prensa|Operador de Triagem)\)\s*$/i;

/** Nome sem a função: "João (Empilhadeirista)" → "João". */
export function nomeSemFuncao(nome: string): string {
  return nome.replace(SUFIXO_FUNCAO, '').replace(/\s+/g, ' ').trim();
}

/** Chave de identidade da pessoa (sem função, acento, caixa ou espaço extra). */
export function chaveColaborador(nome: string): string {
  return nomeSemFuncao(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Mesma pessoa? */
export const mesmaPessoa = (a: string, b: string) => chaveColaborador(a) === chaveColaborador(b);

/**
 * Grafia oficial do cadastro para o nome digitado (null se não está cadastrado).
 * Aceita a função junto ("joao (Empilhadeirista)") e devolve só o nome cadastrado.
 */
export function nomeDoCadastro(digitado: string, cadastrados: readonly string[]): string | null {
  const k = chaveColaborador(digitado);
  if (!k) return null;
  return cadastrados.find(c => chaveColaborador(c) === k) ?? null;
}
