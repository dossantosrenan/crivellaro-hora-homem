// Rodar (dentro de frontend): node --test src/features/ruas/ruas.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUAS_PRODUCAO, normalizarRua, ruaMae, ehRuaValida, migrarRuasDivididas } from './ruas.ts';

test('24 posições: todas as ruas 2.01–2.12 com /01 e /02, em ordem', () => {
  assert.equal(RUAS_PRODUCAO.length, 24);
  assert.deepEqual(RUAS_PRODUCAO.slice(0, 4), ['2.01/01', '2.01/02', '2.02/01', '2.02/02']);
  assert.deepEqual(RUAS_PRODUCAO.slice(-2), ['2.12/01', '2.12/02']);
  assert.ok(!RUAS_PRODUCAO.includes('2.05'));
});

test('rua antiga vira /01; demais não mudam', () => {
  assert.equal(normalizarRua('2.11'), '2.11/01');
  assert.equal(normalizarRua('2.11/02'), '2.11/02');
  assert.equal(normalizarRua('2.05'), '2.05/01');
  assert.equal(normalizarRua('2.05/02'), '2.05/02');
  assert.equal(ruaMae('2.10/02'), '2.10');
  assert.ok(ehRuaValida('2.12') && ehRuaValida('2.12/02') && !ehRuaValida('2.13'));
});

test('migra só processos abertos e as sessões deles', () => {
  const p = [
    { id: 'a', rua: '2.11', status: 'EM_ANDAMENTO' },
    { id: 'b', rua: '2.12', status: 'FINALIZADO' },
    { id: 'c', rua: '2.03', status: 'PAUSADO' },
  ];
  const a = [{ processo_id: 'a', rua: '2.11' }, { processo_id: 'b', rua: '2.12' }];
  const r = migrarRuasDivididas(p, a);
  assert.equal(r.mudou, true);
  assert.deepEqual(r.processos.map(x => x.rua), ['2.11/01', '2.12', '2.03/01']);
  assert.deepEqual(r.alocacoes.map(x => x.rua), ['2.11/01', '2.12']);
  assert.equal(migrarRuasDivididas(r.processos, r.alocacoes).mudou, false);
});
