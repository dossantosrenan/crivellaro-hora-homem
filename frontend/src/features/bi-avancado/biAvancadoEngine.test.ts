// Rodar (dentro de frontend): node --test src/features/bi-avancado/biAvancadoEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relatorioBI, colaboradoresBIParaCSV, SEM_GALPAO, faixaDe } from './biAvancadoEngine.ts';

const D = '2026-12-07';
const t = (hhmm: string) => new Date(`${D}T${hhmm}:00`).toISOString();
const proc = (id: string, o: Record<string, unknown> = {}) => ({
  id, numero_processo: id, cliente_id: 'SOFTYS MATRIZ', cacamba: '1', material: 'PLÁSTICO', peso_kg: 0, rua: '2.01',
  molhado: false, status: 'EM_ANDAMENTO', criado_em: t('06:00'), finalizado_em: null, galpao: 'G1', ...o,
}) as any;
const sess = (id: string, processo_id: string, nome: string, ini: string, fim: string | null, o: Record<string, unknown> = {}) => ({
  id, processo_id, rua: '2.01', operador_nome: nome, data_hora_inicio: t(ini), data_hora_fim: fim ? t(fim) : null,
  desconto_almoco_min: 0, status: fim ? 'FINALIZADO' : 'ATIVO', ...o,
}) as any;

const processos = [
  proc('A', { status: 'FINALIZADO', finalizado_em: t('10:00'), peso_kg: 1200, rua: '2.01', material: 'PLÁSTICO' }),
  proc('B', { status: 'FINALIZADO', finalizado_em: t('12:00'), peso_kg: 600, rua: '2.07', galpao: null, material: 'PAPELÃO' }),
  proc('C', { rua: '2.12', galpao: 'G2' }),
];
const alocacoes = [
  // A: João 2h + Maria (prensa) 1h → 1200 kg / 3 HH
  sess('1', 'A', 'João', '08:00', '10:00'),
  sess('2', 'A', 'Maria (Operador de Prensa)', '08:00', '09:00'),
  // B: João 1h, com pausa sem motivo de 30 min no meio
  sess('3', 'B', 'João', '10:30', '11:00', { status: 'PAUSADO' }),
  sess('4', 'B', 'João', '11:30', '12:00'),
  // C: Pedro trabalhando agora desde 13h
  sess('5', 'C', 'Pedro (Empilhadeirista)', '13:00', null),
];
const base = { de: D, ate: D, agoraMs: new Date(`${D}T15:00:00`).getTime() };

test('KPIs gerais: HH, kg, kg/HH, ocupação e proatividade', () => {
  const r = relatorioBI(processos, alocacoes, base);
  assert.equal(r.kpis.minutos, 120 + 60 + 30 + 30 + 120);
  assert.equal(r.kpis.kg, 1800);
  assert.equal(r.kpis.kgPorHH, 450); // 1800 kg / 4 HH de processos finalizados
  assert.equal(r.kpis.processos, 3);
  assert.equal(r.kpis.processosFinalizados, 2);
  assert.equal(r.kpis.trabalhandoAgora, 1);
  assert.equal(r.kpis.minutosParado, 30);
  assert.equal(r.kpis.paradas, 1);
  assert.equal(r.kpis.pctParadasComMotivo, 0);
  assert.equal(r.kpis.baseEficiencia, 'MEDIA');
});

test('pizza por galpão mostra processo sem galpão separado (não vira G2)', () => {
  const r = relatorioBI(processos, alocacoes, base);
  const nomes = r.pizza.hhPorGalpao.map(f => f.nome);
  assert.ok(nomes.includes(SEM_GALPAO));
  assert.ok(nomes.includes('G1'));
  assert.ok(nomes.includes('G2'));
  const g = relatorioBI(processos, alocacoes, { ...base, galpao: SEM_GALPAO });
  assert.equal(g.kpis.kg, 600);
});

test('filtro de máquina Prensa pega só operador de prensa', () => {
  const r = relatorioBI(processos, alocacoes, { ...base, maquina: 'PRENSA' });
  assert.deepEqual(r.colaboradores.map(c => c.nome), ['Maria']);
  assert.equal(r.kpis.kg, 400); // 1/3 de 1200
  assert.equal(r.kpis.kgPorHH, 400);
});

test('filtros de rua, colaborador, turno e status', () => {
  assert.equal(relatorioBI(processos, alocacoes, { ...base, rua: '2.07' }).kpis.kg, 600);
  assert.equal(relatorioBI(processos, alocacoes, { ...base, colaborador: 'joão' }).colaboradores.length, 1);
  assert.equal(relatorioBI(processos, alocacoes, { ...base, turno: 'TARDE' }).colaboradores[0].nome, 'Pedro');
  assert.equal(relatorioBI(processos, alocacoes, { ...base, status: 'EM_ANDAMENTO' }).kpis.kg, 0);
});

test('rankings vêm do maior para o menor e meta define eficiência e faixa', () => {
  const r = relatorioBI(processos, alocacoes, { ...base, metaKgHH: 400 });
  const v = r.ranking.hhColaborador.map(x => x.valor);
  assert.deepEqual(v, [...v].sort((a, b) => b - a));
  assert.equal(r.kpis.baseEficiencia, 'META');
  assert.equal(r.kpis.eficiencia, 113); // 450 / 400
  const maria = r.colaboradores.find(c => c.nome === 'Maria')!;
  assert.equal(maria.eficiencia, 100);
  assert.equal(maria.faixa, 'ALTA');
  const gargalo = relatorioBI(processos, alocacoes, { ...base, metaKgHH: 1000, faixa: 'BAIXA' });
  assert.ok(gargalo.colaboradores.every(c => c.faixa === 'BAIXA'));
  assert.equal(faixaDe(80), 'MEDIA');
});

test('sessão aberta há mais de 12 h conta como hora esquecida', () => {
  const r = relatorioBI(processos, [sess('9', 'C', 'Ana', '01:00', null)], { ...base, agoraMs: new Date(`${D}T14:00:00`).getTime() });
  assert.equal(r.kpis.horasEsquecidas, 1);
});

test('CSV tem cabeçalho e uma linha por colaborador', () => {
  const r = relatorioBI(processos, alocacoes, base);
  const linhas = colaboradoresBIParaCSV(r.colaboradores).split('\n');
  assert.equal(linhas.length, 1 + r.colaboradores.length);
  assert.match(linhas[0], /Colaborador;Funções/);
});

test('kg por cliente + material do maior para o menor com % do total', () => {
  const r = relatorioBI(processos, alocacoes, base);
  assert.deepEqual(r.kgClienteMaterial.map(x => [x.material, x.kg, x.pct]), [['PLÁSTICO', 1200, 66.7], ['PAPELÃO', 600, 33.3]]);
});

test('filtros de processo e caçamba + horas por cliente, processo e caçamba', () => {
  const soA = relatorioBI(processos, alocacoes, { ...base, processo: '#a' });
  assert.equal(soA.kpis.kg, 1200);
  assert.deepEqual(soA.ranking.hhProcesso.map(x => x.nome), ['#A']);
  assert.equal(relatorioBI(processos, alocacoes, { ...base, cacamba: '9' }).kpis.minutos, 0);
  const tudo = relatorioBI(processos, alocacoes, base);
  assert.equal(tudo.ranking.hhCliente[0].nome, 'SOFTYS MATRIZ');
  assert.ok(tudo.ranking.hhCacamba.length >= 1);
  assert.deepEqual(tudo.opcoes.processos.sort(), ['A', 'B', 'C']);
});
