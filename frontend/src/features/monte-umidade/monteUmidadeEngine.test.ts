// Rodar (dentro de frontend): node --test src/features/monte-umidade/monteUmidadeEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horaHomem, kgPorHH, minutosLiquidos, qtdCacambas, resumirPor, resumoPorDia, totais } from './monteUmidadeEngine.ts';
import type { ExecucaoMU, ProcessoMU } from './monteUmidadeEngine.ts';

process.env.TZ = 'America/Sao_Paulo';

const proc = (p: Partial<ProcessoMU>): ProcessoMU => ({
  cliente: 'UNILEVER VINHEDO', numeroProcesso: '215669', cacamba: '023', material: 'PAPELÃO', pesoKg: 1000, rua: '', condicao: 'SECO', ...p,
});
const exec = (e: Partial<ExecucaoMU>): ExecucaoMU => ({
  id: 'x', tipo: 'MONTE', inicio: '2026-12-03T11:00:00.000Z', fim: '2026-12-03T14:00:00.000Z', almocoMin: 60,
  operadores: ['A', 'B (Tratorista)'], galpao: null, observacao: null, criadoPor: 'u', atualizadoPor: null, createdAt: '', updatedAt: '',
  processos: [proc({}), proc({ cacamba: '23', numeroProcesso: '2' }), proc({ cacamba: '368', numeroProcesso: '3', condicao: 'MOLHADO' })], ...e,
});

test('execução: tempo líquido sem almoço, HH = horas × equipe, kg/HH do peso de todos os processos', () => {
  const e = exec({});
  assert.equal(minutosLiquidos(e), 120);
  assert.equal(horaHomem(e), 4);
  assert.equal(kgPorHH(e), 750);
  assert.equal(qtdCacambas(e.processos), 2); // 023 e 23 são a mesma caçamba
});

test('sem fim fica em aberto (sem HH)', () => {
  const t = totais([exec({ fim: null })]);
  assert.equal(t.emAberto, 1);
  assert.equal(t.hh, 0);
  assert.equal(t.processos, 3);
});

test('resumo por dia soma execuções, processos, caçambas, horas e HH', () => {
  const dias = resumoPorDia([
    exec({}),
    exec({ id: 'y', inicio: '2026-12-03T17:00:00.000Z', fim: '2026-12-03T19:00:00.000Z', almocoMin: 0, operadores: ['C'], processos: [proc({ cacamba: '999' })] }),
    exec({ id: 'z', inicio: '2026-12-04T11:00:00.000Z' }),
  ]);
  assert.equal(dias.length, 2);
  assert.deepEqual(
    [dias[0].dia, dias[0].execucoes, dias[0].processos, dias[0].cacambas, dias[0].minutos, dias[0].hh, dias[0].pesoKg],
    ['2026-12-03', 2, 4, 3, 240, 6, 4000],
  );
});

test('resumo por condição', () => {
  const r = resumirPor([exec({})], 'condicao');
  assert.deepEqual(r.map(l => [l.chave, l.qtd]), [['Seco', 2], ['Molhado', 1]]);
});

test('lista de materiais sem repetidos', async () => {
  const { MATERIAIS_MONTE } = await import('./materiaisMonte.ts');
  assert.equal(new Set(MATERIAIS_MONTE).size, MATERIAIS_MONTE.length);
});
