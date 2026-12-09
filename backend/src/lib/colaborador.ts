/**
 * Identidade do colaborador (igual ao frontend): "Paulo Fidélis", "paulo fidelis" e
 * "Paulo Fidelis (Empilhadeirista)" são a mesma pessoa.
 */
const SUFIXO_FUNCAO = /\s*\((?:Empilhadeirista|Tratorista|Operador de Prensa|Operador de Triagem)\)\s*$/i;

export function chaveColaborador(nome: string): string {
  return nome.replace(SUFIXO_FUNCAO, '').replace(/\s+/g, ' ').trim()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
