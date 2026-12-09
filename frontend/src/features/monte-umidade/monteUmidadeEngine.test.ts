// Rodar (dentro de frontend): node --test src/features/monte-umidade/monteUmidadeEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horaHomem, kgPorHH, minutosLiquidos, resumirPor, totais } from './monteUmidadeEngine.ts';
import type { RegistroMonteUmidade } from './monteUmidadeEngine.ts';

const base = (p: Partial<RegistroMonteUmidade>): RegistroMonteUmidade => ({
  id: 'x', cliente: 'UNILEVER VINHEDO', numeroProcesso: '215669', cacamba: '023', material: 'PAPELÃO', pesoKg: 4250,
  rua: '2.02/01', molhado: false, operador1: 'A', operador2: 'B', inicio: '2026-12-03T10:00:00.000Z',
  fim: '2026-12-03T13:00:00.000Z', almocoMin: 60, galpao: null, observacao: null, criadoPor: 'u', atualizadoPor: null,
  createdAt: '', updatedAt: '', ...p,
});

test('tempo líquido desconta o almoço; HH = horas × operadores', () => {
  const r = base({});
  assert.equal(minutosLiquidos(r), 120);
  assert.equal(horaHomem(r), 4);
  assert.equal(kgPorHH(r), 1062.5);
});

test('sem fim fica em aberto (sem HH)', () => {
  const r = base({ fim: null });
  assert.equal(minutosLiquidos(r), null);
  assert.equal(horaHomem(r), null);
  assert.equal(totais([r]).emAberto, 1);
});

test('resumo por cliente soma peso e percentual, como na planilha', () => {
  const lista = [base({ pesoKg: 3000 }), base({ pesoKg: 1000, cliente: 'Karcher', molhado: true })];
  const res = resumirPor(lista, 'cliente');
  assert.deepEqual(res.map(l => [l.chave, l.qtd, l.pesoKg, l.pct]), [['UNILEVER VINHEDO', 1, 3000, 0.75], ['KARCHER', 1, 1000, 0.25]]);
  const t = totais(lista);
  assert.equal(t.pesoKg, 4000);
  assert.equal(t.molhados, 1);
});

test('vários operadores: HH conta todos; registro antigo usa operador1/operador2', async () => {
  const { operadoresDe } = await import('./monteUmidadeEngine.ts');
  const r = base({ operadores: ['A', 'B', 'C'], operador1: 'A', operador2: 'B' });
  assert.equal(horaHomem(r), 6);
  assert.deepEqual(operadoresDe(base({ operadores: [] })), ['A', 'B']);
});

test('lista de materiais sem repetidos', async () => {
  const { MATERIAIS_MONTE } = await import('./materiaisMonte.ts');
  assert.equal(new Set(MATERIAIS_MONTE).size, MATERIAIS_MONTE.length);
  assert.equal(MATERIAIS_MONTE[0], 'PAPELÃO');
});
