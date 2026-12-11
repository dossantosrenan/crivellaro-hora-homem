// Rodar (dentro de frontend): node --test src/features/start-ruas/inicioPeloStart.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inicioDaEntrada, startValeAgora } from './inicioPeloStart.ts';
import type { AlocacaoOperador } from '../../services/sessionAllocationEngine';

const START = '2026-12-10T10:00:00.000Z';
const AGORA = '2026-12-10T10:40:00.000Z';
const sessao = (p: Partial<AlocacaoOperador>): AlocacaoOperador => ({
  id: 'x', processo_id: 'p1', rua: '2.01/01', operador_nome: 'JOAO', data_hora_inicio: START,
  data_hora_fim: null, desconto_almoco_min: 0, status: 'ATIVO', ...p,
});

test('1ª entrada na rua com start conta desde o start', () => {
  assert.deepEqual(inicioDaEntrada('p1', 'Joao', [], START, AGORA), { inicio: START, peloStart: true });
});

test('sem start conta de agora', () => {
  assert.equal(inicioDaEntrada('p1', 'Joao', [], null, AGORA).inicio, AGORA);
});

test('reentrada no mesmo processo conta de agora', () => {
  const r = inicioDaEntrada('p1', 'JOÃO', [sessao({ status: 'PAUSADO', data_hora_fim: '2026-12-10T10:20:00.000Z' })], START, AGORA);
  assert.equal(r.peloStart, false);
});

test('ativo em outra rua conta de agora (não paga hora em dobro)', () => {
  const r = inicioDaEntrada('p1', 'Joao', [sessao({ processo_id: 'p2', rua: '2.05/01' })], START, AGORA);
  assert.equal(r.peloStart, false);
});

test('trabalhou em outra rua depois do start conta de agora', () => {
  const r = inicioDaEntrada('p1', 'Joao', [sessao({ processo_id: 'p2', status: 'PAUSADO', data_hora_inicio: '2026-12-10T09:00:00.000Z', data_hora_fim: '2026-12-10T10:10:00.000Z' })], START, AGORA);
  assert.equal(r.peloStart, false);
});

test('outra rua encerrada antes do start não atrapalha', () => {
  const r = inicioDaEntrada('p1', 'Joao', [sessao({ processo_id: 'p2', status: 'FINALIZADO', data_hora_inicio: '2026-12-09T09:00:00.000Z', data_hora_fim: '2026-12-09T17:00:00.000Z' })], START, AGORA);
  assert.equal(r.peloStart, true);
});

test('start no futuro conta de agora', () => {
  assert.equal(inicioDaEntrada('p1', 'Joao', [], '2026-12-10T11:00:00.000Z', AGORA).peloStart, false);
});

test('start pendurado de ontem não vale hoje (não puxa a noite)', () => {
  process.env.TZ = 'America/Sao_Paulo';
  const ontem = '2026-12-10T19:03:24.000Z'; // 10/12 16:03 em Brasília
  const hoje = '2026-12-11T10:06:42.000Z';  // 11/12 07:06 em Brasília
  assert.equal(startValeAgora(ontem, hoje), false);
  assert.equal(inicioDaEntrada('p1', 'Maria', [], ontem, hoje).peloStart, false);
  assert.equal(startValeAgora('2026-12-11T09:30:00.000Z', hoje), true);
});
