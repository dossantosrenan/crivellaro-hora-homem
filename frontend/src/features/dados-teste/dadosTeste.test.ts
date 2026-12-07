// Rodar (dentro de frontend): node --test src/features/dados-teste/dadosTeste.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ehProcessoTeste, limparTestesLocais, CHAVES_LOCAIS } from './dadosTeste.ts';

const memoria = (dados: Record<string, unknown>) => {
  const m = new Map(Object.entries(dados).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

test('reconhece processos de teste', () => {
  assert.ok(ehProcessoTeste('TESTE-01'));
  assert.ok(ehProcessoTeste(' teste 2'));
  assert.ok(!ehProcessoTeste('215318'));
  assert.ok(!ehProcessoTeste('ATESTE'));
});

test('remove só os testes da cópia local', () => {
  const arm = memoria({
    [CHAVES_LOCAIS.processos]: [{ id: 'a', numero_processo: 'TESTE-1' }, { id: 'b', numero_processo: '215318' }],
    [CHAVES_LOCAIS.alocacoes]: [{ processo_id: 'a' }, { processo_id: 'a' }, { processo_id: 'b' }],
    [CHAVES_LOCAIS.ruasFinalizadas]: [{ processoId: 'TESTE-1' }, { processoId: '215318' }],
  });
  assert.deepEqual(limparTestesLocais(arm, false), { processos: 1, sessoes: 2, ruasFinalizadas: 1 });
  limparTestesLocais(arm, true);
  assert.deepEqual(JSON.parse(arm.getItem(CHAVES_LOCAIS.processos)!), [{ id: 'b', numero_processo: '215318' }]);
  assert.equal(JSON.parse(arm.getItem(CHAVES_LOCAIS.alocacoes)!).length, 1);
  assert.equal(JSON.parse(arm.getItem(CHAVES_LOCAIS.ruasFinalizadas)!).length, 1);
});

test('armazenamento vazio ou corrompido não quebra', () => {
  const arm = memoria({ [CHAVES_LOCAIS.processos]: 'xx' });
  assert.deepEqual(limparTestesLocais(arm, true), { processos: 0, sessoes: 0, ruasFinalizadas: 0 });
});
