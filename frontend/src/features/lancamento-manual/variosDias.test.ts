// Rodar (dentro de frontend): node --test src/features/lancamento-manual/variosDias.test.ts
// Rua que leva mais de um dia: Paulo trabalhou ontem, hoje entra outra pessoa (ou ele mesmo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  continuarEmOutroDia, montarLancamento, rascunhoVazio, tempoExecucaoMin, type ColaboradorManual, type RascunhoManual,
} from './lancamentoManualEngine.ts';

process.env.TZ = 'America/Sao_Paulo';
let n = 0;
const gid = () => `id${++n}`;
const AGORA = new Date(2026, 11, 9, 11, 30).getTime(); // 09/12 11:30
const opts = { agoraMs: AGORA, gerarId: gid };
const col = (nome: string, inicio: string, fim: string, extra: Partial<ColaboradorManual> = {}): ColaboradorManual =>
  ({ id: `${nome}-${inicio}`, nome, funcao: 'Operador de Triagem', inicio, fim, paradas: [], ...extra });
const base = (colaboradores: ColaboradorManual[]): RascunhoManual => ({
  ...rascunhoVazio(1, '2026-12-08'),
  numeroProcesso: '216058', cacamba: '349', pesoKg: '1880', condicao: 'MOLHADO', cliente: 'SASAS', material: 'MISTA', galpao: 'G2', rua: '2.05/02',
  colaboradores,
});

test('Paulo ontem (completo) + Renan hoje ainda trabalhando → processo aberto na rua', () => {
  const r = montarLancamento(base([
    col('Paulo Alves Fidelis', '12:30', '16:11'),
    col('Renan', '11:01', '', { dataInicio: '2026-12-09' }),
  ]), opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.processo!.status, 'EM_ANDAMENTO');
  assert.equal(r.processo!.finalizado_em, null);
  assert.equal(r.processo!.criado_em, new Date(2026, 11, 8, 12, 30).toISOString());
  assert.equal(r.processo!.execucao_iniciada_em, new Date(AGORA).toISOString());
  // Execução = 3h41 de ontem + 29 min de hoje (a noite não conta).
  assert.equal(r.processo!.tempo_execucao_ms, (221 + 29) * 60_000);
  const renan = r.sessoes.find(s => s.operador_nome === 'Renan')!;
  assert.equal(renan.status, 'ATIVO');
  assert.equal(renan.data_hora_fim, null);
  assert.deepEqual(r.dias, ['2026-12-08', '2026-12-09']);
  assert.equal(r.porColaborador.find(c => c.nome === 'Renan')!.minutos, 29);
});

test('mesma pessoa em dois dias (continuação) e processo finalizado no outro dia', () => {
  let rasc = base([col('Paulo', '12:30', '16:11')]);
  rasc = continuarEmOutroDia(rasc, rasc.colaboradores[0].id, '2026-12-09', gid);
  assert.equal(rasc.colaboradores.length, 2);
  assert.equal(rasc.colaboradores[1].nome, 'Paulo');
  rasc.colaboradores[1] = { ...rasc.colaboradores[1], inicio: '07:00:00', fim: '10:15:30' };
  const r = montarLancamento(rasc, opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.processo!.status, 'FINALIZADO');
  assert.equal(r.processo!.finalizado_em, new Date(2026, 11, 9, 10, 15, 30).toISOString());
  assert.equal(r.totalMinutos, 221 + 196); // 3h15m30s arredonda para 196
  assert.equal(tempoExecucaoMin(rasc, AGORA), 417);
});

test('entrada de ontem sem saída é recusada com orientação', () => {
  const r = montarLancamento(base([col('Paulo', '12:30', '')]), opts);
  assert.match(r.erros.join(), /Continuar em outro dia/);
});

test('saída em outro dia informada explicitamente', () => {
  const r = montarLancamento(base([col('Gil', '22:00', '02:00', { dataFim: '2026-12-09' })]), opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.porColaborador[0].minutos, 240);
  assert.equal(r.porColaborador[0].viraDia, true);
});

test('parada aberta de quem ainda está na rua → processo pausado', () => {
  const r = montarLancamento(base([
    col('Ana', '08:00', '', { dataInicio: '2026-12-09', paradas: [{ id: 'p', motivo: 'Motivo Técnico', inicio: '10:00', fim: '' }] }),
  ]), opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.processo!.status, 'PAUSADO');
  assert.equal(r.sessoes.length, 1);
  assert.equal(r.sessoes[0].status, 'PAUSADO');
  assert.equal(r.sessoes[0].motivo_parada, 'Motivo Técnico');
  assert.equal(r.processo!.pausado_em, new Date(2026, 11, 9, 10).toISOString());
});

test('segundos são aceitos', () => {
  const r = montarLancamento(base([col('Ana', '07:00:15', '07:30:45')]), opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.sessoes[0].data_hora_inicio, new Date(2026, 11, 8, 7, 0, 15).toISOString());
});

test('parada com dia de retorno (parou ontem, voltou hoje) não conta a noite', () => {
  const r = montarLancamento(base([
    col('Ana', '13:00', '09:00', { dataFim: '2026-12-09', paradas: [{ id: 'p', motivo: 'Fim do expediente', inicio: '16:00', fim: '07:00', data: '2026-12-08', dataFim: '2026-12-09' }] }),
  ]), opts);
  // Vira duas entradas: 08/12 13:00–16:00 (fim do expediente) e 09/12 07:00–09:00.
  assert.deepEqual(r.erros, []);
  assert.equal(r.porColaborador.length, 1);
  assert.equal(r.porColaborador[0].minutos, 180 + 120);
  assert.equal(r.sessoes.length, 2);
  assert.equal(r.sessoes[0].status, 'PAUSADO');
  assert.equal(r.sessoes[0].motivo_parada, 'Fim do expediente');
  assert.equal(r.sessoes[1].data_hora_inicio, new Date(2026, 11, 9, 7).toISOString());
  assert.equal(r.processo!.status, 'FINALIZADO');
  const ok = montarLancamento(base([
    col('Ana', '13:00', '16:00', { paradas: [{ id: 'p', motivo: 'Almoço / Refeição', inicio: '14:00', fim: '14:30', dataFim: '2026-12-08' }] }),
  ]), opts);
  assert.deepEqual(ok.erros, []);
  assert.equal(ok.porColaborador[0].minutos, 150);
});

test('Fim de expediente ontem 16:11, retomou hoje 09:25:36 (caso do print) → aceito e continua aberto', () => {
  const r = montarLancamento(base([
    col('Paulo Alves Fidelis', '12:30', '16:11', {
      paradas: [{ id: 'p', motivo: 'Fim de expediente', inicio: '16:11:00', fim: '09:25:36', data: '2026-12-08', dataFim: '2026-12-09' }],
    }),
    col('renan', '08:01', '', { dataInicio: '2026-12-09' }),
  ]), opts);
  assert.deepEqual(r.erros, []);
  const paulo = r.porColaborador.find(c => c.nome.startsWith('Paulo'))!;
  // 12:30–16:11 ontem (221 min) + 09:25:36–11:30 hoje (124 min).
  assert.equal(paulo.minutos, 221 + 124);
  assert.equal(paulo.aberto, true);
  const sessoesPaulo = r.sessoes.filter(s => s.operador_nome.startsWith('Paulo'));
  assert.equal(sessoesPaulo.length, 2);
  assert.equal(sessoesPaulo[0].status, 'PAUSADO');
  assert.equal(sessoesPaulo[0].motivo_parada, 'Fim de expediente');
  assert.equal(sessoesPaulo[0].data_hora_fim, new Date(2026, 11, 8, 16, 11).toISOString());
  assert.equal(sessoesPaulo[1].status, 'ATIVO');
  assert.equal(sessoesPaulo[1].data_hora_inicio, new Date(2026, 11, 9, 9, 25, 36).toISOString());
  assert.equal(r.processo!.status, 'EM_ANDAMENTO');
});

test('Fim de expediente + linha de continuação já existente → não duplica a volta', () => {
  const r = montarLancamento(base([
    col('Paulo Alves Fidelis', '12:30', '16:11', {
      paradas: [{ id: 'p', motivo: 'Fim de expediente', inicio: '16:11', fim: '09:25', data: '2026-12-08', dataFim: '2026-12-09' }],
    }),
    col('Paulo Alves Fidelis', '09:25', '', { dataInicio: '2026-12-09' }),
  ]), opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.sessoes.length, 2);
  assert.equal(r.sessoes[0].motivo_parada, 'Fim de expediente');
});

test('pausado desde ontem (fim de expediente sem retorno) não dá erro de 16h', () => {
  const r = montarLancamento(base([
    col('Ana', '12:30', '', { paradas: [{ id: 'p', motivo: 'Fim de expediente', inicio: '16:11', fim: '', data: '2026-12-08' }] }),
  ]), opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.processo!.status, 'PAUSADO');
});

test('mesma pessoa com acento/caixa diferente em horários sobrepostos é recusada', () => {
  const r = montarLancamento(base([col('Paulo Fidélis', '12:30', '16:11'), { ...col('paulo fidelis', '15:00', '16:00'), id: 'x' }]), opts);
  assert.match(r.erros.join(), /sobrepostos/);
});
