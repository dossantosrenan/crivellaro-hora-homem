// Rodar: node --test src/features/finalizar-rua/fechamentoRuaEngine.test.ts   (Node 22.18+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPreviaFechamento, normalizarGalpao } from './fechamentoRuaEngine.ts';

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 7, 11, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const proc = {
  id: 'p1', numero_processo: '215506', cliente_id: 'AMAZON GRU5', cacamba: '001', material: 'MISTA',
  peso_kg: 0, rua: '2.03', molhado: false, status: 'EM_ANDAMENTO' as const, criado_em: iso(T0), finalizado_em: null,
};
const s = (id: string, nome: string, ini: number, fim: number | null, almoco = 0, status: any = fim ? 'PAUSADO' : 'ATIVO') => ({
  id, processo_id: 'p1', rua: '2.03', operador_nome: nome, data_hora_inicio: iso(ini),
  data_hora_fim: fim == null ? null : iso(fim), desconto_almoco_min: almoco, status,
});

test('agrupa sessões da mesma pessoa e desconta almoço', () => {
  const p = calcularPreviaFechamento(proc, [
    s('a1', 'Ana', T0, T0 + 4 * H), s('a2', ' ana ', T0 + 5 * H, null, 60), s('b1', 'Bruno', T0, null),
  ], 4500, T0 + 8 * H);
  assert.equal(p.colaboradores.length, 2);
  assert.equal(p.colaboradores.find(c => c.nome === 'Ana')!.minutosLiquidos, 6 * 60);
  assert.equal(p.totalMinutosHH, 14 * 60);
  assert.equal(p.podeFinalizar, true);
});

test('sessões duplicadas/sobrepostas não contam em dobro', () => {
  const p = calcularPreviaFechamento(proc, [s('x1', 'Carla', T0, T0 + 2 * H), s('x2', 'Carla', T0 + 1 * H, T0 + 3 * H)], 100, T0 + 5 * H);
  assert.equal(p.totalMinutosHH, 180);
});

test('bloqueia sem peso e quando já finalizado', () => {
  assert.equal(calcularPreviaFechamento(proc, [], 0, T0).podeFinalizar, false);
  assert.equal(calcularPreviaFechamento({ ...proc, status: 'FINALIZADO' }, [], 10, T0).podeFinalizar, false);
  assert.equal(calcularPreviaFechamento(null, [], 10, T0).podeFinalizar, false);
});

test('alerta hora esquecida (68h do print)', () => {
  const p = calcularPreviaFechamento(proc, [s('b1', 'Bruno', T0, null)], 100, T0 + 68 * H);
  assert.ok(p.alertas.some(a => a.tipo === 'SESSAO_SUSPEITA'));
});

test('rateio de kg e kg/HH', () => {
  const p = calcularPreviaFechamento(proc, [s('a', 'Ana', T0, T0 + 1 * H), s('b', 'Bruno', T0, T0 + 3 * H)], 400, T0 + 4 * H);
  assert.equal(p.kgPorHH, 100);
  assert.equal(p.colaboradores.find(c => c.nome === 'Bruno')!.producaoKg, 300);
});

test('ignora sessões de outros processos e função pelo nome', () => {
  const outra = { ...s('o', 'Zé tratorista', T0, null), processo_id: 'p2' };
  const p = calcularPreviaFechamento(proc, [outra, s('e', 'Joao Empilhadeirista', T0, T0 + H)], 10, T0 + 2 * H);
  assert.equal(p.colaboradores.length, 1);
  assert.equal(p.colaboradores[0].funcao, 'EMPILHADERISTA');
  assert.equal(normalizarGalpao('G2 - Piloto'), 'G2');
});
