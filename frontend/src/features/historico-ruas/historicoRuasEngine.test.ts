// Rodar (dentro de frontend): node --test src/features/historico-ruas/historicoRuasEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarHistorico, historicoParaCSV, comecouAntes } from './historicoRuasEngine.ts';

process.env.TZ = 'America/Sao_Paulo';
const H = 3_600_000;
const t = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
const iso = (m: number) => new Date(m).toISOString();
const proc = (id: string, extra: object) => ({
  id, numero_processo: id, cliente_id: 'KARCHER', cacamba: '9', material: 'MISTA', peso_kg: 600, rua: '2.01',
  molhado: false, status: 'FINALIZADO' as const, criado_em: iso(t(7, 8)), finalizado_em: iso(t(7, 11)), galpao: 'G2', ...extra,
});
const ses = (id: string, p: string, nome: string, ini: number, fim: number) => ({
  id, processo_id: p, rua: '2.01', operador_nome: nome, data_hora_inicio: iso(ini), data_hora_fim: iso(fim),
  desconto_almoco_min: 0, status: 'FINALIZADO' as const,
});
const processos = [
  proc('P1', {}),
  proc('P2', { finalizado_em: iso(t(5, 12)), criado_em: iso(t(5, 10)), galpao: 'G1', cliente_id: 'AMAZON GRU5' }),
  proc('P3', { status: 'EM_ANDAMENTO', finalizado_em: null }),
];
const alocacoes = [ses('a', 'P1', 'Ana', t(7, 8), t(7, 10)), ses('b', 'P1', 'Bia', t(7, 8), t(7, 9)), ses('c', 'P2', 'Caio', t(5, 10), t(5, 12))];

test('só finalizados, mais recente primeiro, com HH e kg/HH', () => {
  const h = montarHistorico(processos, alocacoes);
  assert.deepEqual(h.itens.map(i => i.processo.id), ['P1', 'P2']);
  assert.equal(h.itens[0].totalMinutosHH, 180);
  assert.equal(h.itens[0].kgPorHH, 200);
  // Tempo de rua = tempo com alguém trabalhando (8h–10h), não abertura → fim (8h–11h).
  assert.equal(h.itens[0].duracaoMin, 120);
  assert.equal(h.resumo.totalKg, 1200);
});

test('filtros de galpão, data e busca (inclui nome do colaborador)', () => {
  assert.deepEqual(montarHistorico(processos, alocacoes, { galpao: 'G1' }).itens.map(i => i.processo.id), ['P2']);
  assert.deepEqual(montarHistorico(processos, alocacoes, { de: '2026-12-06' }).itens.map(i => i.processo.id), ['P1']);
  assert.deepEqual(montarHistorico(processos, alocacoes, { ate: '2026-12-05' }).itens.map(i => i.processo.id), ['P2']);
  assert.deepEqual(montarHistorico(processos, alocacoes, { busca: 'caio' }).itens.map(i => i.processo.id), ['P2']);
  assert.deepEqual(montarHistorico(processos, alocacoes, { busca: 'amazon' }).itens.map(i => i.processo.id), ['P2']);
});

test('CSV com uma linha por colaborador e cabeçalho', () => {
  const csv = historicoParaCSV(montarHistorico(processos, alocacoes).itens);
  const linhas = csv.trim().split('\n');
  assert.equal(linhas.length, 1 + 3);
  assert.match(linhas[0], /Colaborador/);
  assert.match(csv, /Ana;Operador de Triagem;2h 00m;2;400/);
});

test('situação: abertos e todos (processo em andamento medido até agora, fora do resumo)', () => {
  const agoraMs = t(7, 10);
  const comAberto = [...alocacoes, { ...ses('d', 'P3', 'Davi', t(7, 8), t(7, 9)), data_hora_fim: null, status: 'TRABALHANDO' as const }];
  const ab = montarHistorico(processos, comAberto as never, { situacao: 'ABERTO', agoraMs });
  assert.deepEqual(ab.itens.map(i => i.processo.id), ['P3']);
  assert.equal(ab.itens[0].duracaoMin, 120);
  assert.equal(ab.resumo.ruas, 0);
  assert.equal(ab.resumo.abertos, 1);
  const todos = montarHistorico(processos, comAberto as never, { situacao: 'TODOS', agoraMs });
  assert.deepEqual(todos.itens.map(i => i.processo.id).sort(), ['P1', 'P2', 'P3']);
  assert.equal(todos.resumo.ruas, 2);
  assert.equal(todos.resumo.totalKg, 1200);
});

test('dia do processo: finalizado = dia do fim; aberto = hoje; marca quem começou antes', async () => {
  const { diaDoProcesso, comecouAntes } = await import('./historicoRuasEngine.ts');
  const agoraMs = t(9, 10);
  const virou = proc('V', { criado_em: iso(t(7, 22)), finalizado_em: iso(t(8, 3)) });
  assert.equal(diaDoProcesso(virou as never, agoraMs), '2026-12-08');
  assert.equal(comecouAntes(virou as never, agoraMs), '2026-12-07');
  const aberto = proc('A', { status: 'EM_ANDAMENTO', finalizado_em: null, criado_em: iso(t(8, 15)) });
  assert.equal(diaDoProcesso(aberto as never, agoraMs), '2026-12-09');
  assert.equal(comecouAntes(proc('P1', {}) as never, agoraMs), null);
  const h = montarHistorico([aberto] as never, [], { situacao: 'TODOS', de: '2026-12-09', ate: '2026-12-09', agoraMs });
  assert.equal(h.itens.length, 1);
});

test('tempo de rua não conta a noite: start 10/12 16:03, 1 pessoa 7 min, fim 11/12 07:13', () => {
  const m = (d: number, h: number, min: number) => new Date(2026, 11, d, h, min).getTime();
  const p = proc('N1', { criado_em: iso(m(10, 16, 3)), finalizado_em: iso(m(11, 7, 13)), peso_kg: 1320 });
  const s1 = ses('n', 'N1', 'Ana', m(11, 7, 6), m(11, 7, 13));
  const h = montarHistorico([p], [s1]);
  assert.equal(h.itens[0].totalMinutosHH, 7);
  assert.equal(h.itens[0].duracaoMin, 7);
});

test('tempo de rua une pessoas que trabalharam juntas e tira o intervalo sem ninguém', () => {
  const p = proc('U1', { criado_em: iso(t(7, 6)), finalizado_em: iso(t(8, 10)) });
  const h = montarHistorico([p], [
    ses('u1', 'U1', 'Ana', t(7, 8), t(7, 12)),
    ses('u2', 'U1', 'Bia', t(7, 10), t(7, 14)),
    ses('u3', 'U1', 'Ana', t(8, 7), t(8, 9)),
  ]);
  assert.equal(h.itens[0].duracaoMin, 8 * 60); // 8h–14h (6h) + 7h–9h do dia seguinte (2h)
});

test('sem nenhuma entrada, tempo de rua cai no relógio (dados antigos não zeram)', () => {
  const h = montarHistorico([proc('V1', {})], []);
  assert.equal(h.itens[0].duracaoMin, 180);
});

test('start pendurado de ontem: "começou" e tempo de rua usam a 1ª entrada real (#215919)', () => {
  const m = (d: number, h: number, min: number) => new Date(2026, 11, d, h, min).getTime();
  const p = proc('S1', { criado_em: iso(m(10, 16, 3)), finalizado_em: iso(m(11, 7, 13)) });
  const al = [ses('s', 'S1', 'Maria', m(11, 7, 6), m(11, 7, 13))];
  assert.equal(comecouAntes(p, m(11, 9, 0), al), null);
  assert.equal(comecouAntes(p, m(11, 9, 0), []), '2026-12-10'); // sem entradas, fica a abertura
});

test('processo que passou mesmo a noite com gente trabalhando continua "começou ontem"', () => {
  const m = (d: number, h: number, min: number) => new Date(2026, 11, d, h, min).getTime();
  const p = proc('S2', { criado_em: iso(m(10, 15, 0)), finalizado_em: iso(m(11, 8, 0)) });
  const al = [ses('s1', 'S2', 'Ana', m(10, 15, 0), m(10, 16, 13)), ses('s2', 'S2', 'Ana', m(11, 6, 25), m(11, 8, 0))];
  assert.equal(comecouAntes(p, m(11, 9, 0), al), '2026-12-10');
});
