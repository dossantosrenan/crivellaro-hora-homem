/**
 * dadosTeste.ts — regra única do que é "dado de teste" + limpeza da cópia local.
 *
 * Convenção: Nº Processo começando com "TESTE" (maiúsculas ou minúsculas).
 * O servidor apaga do banco; esta função apaga a cópia guardada no navegador,
 * senão a próxima sincronização mandaria os testes de volta para o banco.
 */
export const PREFIXO_TESTE = 'TESTE';

export const ehProcessoTeste = (numero: string | null | undefined) =>
  (numero ?? '').trim().toUpperCase().startsWith(PREFIXO_TESTE);

/** Chaves já usadas pelo app (não mudam). */
export const CHAVES_LOCAIS = {
  processos: 'crivellaro_hh_processos_v3',
  alocacoes: 'crivellaro_hh_alocacoes_v3',
  ruasFinalizadas: '@crivellaro:ruas_finalizadas_v1',
} as const;

interface Armazenamento {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function ler<T>(arm: Armazenamento, chave: string): T[] {
  try {
    const v = JSON.parse(arm.getItem(chave) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Conta e (opcionalmente) remove os dados de teste do armazenamento local. */
export function limparTestesLocais(arm: Armazenamento, aplicar: boolean) {
  const processos = ler<{ id: string; numero_processo: string }>(arm, CHAVES_LOCAIS.processos);
  const alocacoes = ler<{ processo_id: string }>(arm, CHAVES_LOCAIS.alocacoes);
  const ruas = ler<{ processoId: string }>(arm, CHAVES_LOCAIS.ruasFinalizadas);

  const idsTeste = new Set(processos.filter(p => ehProcessoTeste(p.numero_processo)).map(p => p.id));
  const resultado = {
    processos: idsTeste.size,
    sessoes: alocacoes.filter(a => idsTeste.has(a.processo_id)).length,
    ruasFinalizadas: ruas.filter(r => ehProcessoTeste(r.processoId)).length,
  };

  if (aplicar) {
    arm.setItem(CHAVES_LOCAIS.processos, JSON.stringify(processos.filter(p => !idsTeste.has(p.id))));
    arm.setItem(CHAVES_LOCAIS.alocacoes, JSON.stringify(alocacoes.filter(a => !idsTeste.has(a.processo_id))));
    arm.setItem(CHAVES_LOCAIS.ruasFinalizadas, JSON.stringify(ruas.filter(r => !ehProcessoTeste(r.processoId))));
  }
  return resultado;
}
