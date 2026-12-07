// Rodar (dentro de frontend): node --test src/features/sincronizacao/mesclarSnapshot.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mesclarSnapshot } from './mesclarSnapshot.ts';

const P = (id: string, status = 'EM_ANDAMENTO', o: Record<string, unknown> = {}) =>
  ({ id, status, rua: '2.01', finalizado_em: status === 'FINALIZADO' ? '2026-12-07T20:00:00.000Z' : null, ...o }) as any;
const A = (id: string, processo_id: string, fim: string | null = null) =>
  ({ id, processo_id, data_hora_fim: fim, status: fim ? 'FINALIZADO' : 'ATIVO' }) as any;

test('rua finalizada no aparelho e aberta no banco continua finalizada (mesmo sem pendência)', () => {
  const r = mesclarSnapshot({ processos: [P('x')], alocacoes: [A('s', 'x')] }, [P('x', 'FINALIZADO')], [A('s', 'x', '2026-12-07T20:00:00.000Z')], false);
  assert.equal(r.processos[0].status, 'FINALIZADO');
  assert.ok(r.alocacoes[0].data_hora_fim);
  assert.equal(r.precisaEnviar, true);
});

test('sem pendência e sem finalização, vale o banco', () => {
  const r = mesclarSnapshot({ processos: [P('x', 'EM_ANDAMENTO', { galpao: 'G1' })], alocacoes: [] }, [P('x', 'EM_ANDAMENTO', { galpao: null })], [], false);
  assert.equal(r.processos[0].galpao, 'G1');
  assert.equal(r.precisaEnviar, false);
});

test('com pendência, vale o aparelho', () => {
  const r = mesclarSnapshot({ processos: [P('x', 'EM_ANDAMENTO', { galpao: null })], alocacoes: [] }, [P('x', 'EM_ANDAMENTO', { galpao: 'G2' })], [], true);
  assert.equal(r.processos[0].galpao, 'G2');
  assert.equal(r.precisaEnviar, true);
});

test('finalizado no banco sempre vence e descarta sessões novas do aparelho', () => {
  const r = mesclarSnapshot({ processos: [P('x', 'FINALIZADO', { peso_kg: 900 })], alocacoes: [] }, [P('x', 'EM_ANDAMENTO', { peso_kg: 1 })], [A('nova', 'x')], true);
  assert.equal(r.processos[0].peso_kg, 900);
  assert.equal(r.alocacoes.length, 0);
});

test('excluídos não voltam e itens só do aparelho são mantidos', () => {
  const r = mesclarSnapshot({ processos: [], alocacoes: [], excluidos: { processos: ['del'], sessoes: [] } },
    [P('del'), P('novo')], [A('s1', 'del'), A('s2', 'novo')], false);
  assert.deepEqual(r.processos.map(p => p.id), ['novo']);
  assert.deepEqual(r.alocacoes.map(a => a.id), ['s2']);
});
