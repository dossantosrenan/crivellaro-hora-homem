// Rodar (dentro de frontend): node --test src/features/lancamento-manual/botoesInteligentes.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adicionarParadaEquipe, aplicarParadaAutomatica, aplicarParaEquipe, avisosLancamento, montarLancamento, operacaoPausada,
  rascunhoVazio, retomarOperacao, tempoExecucaoMin, type ColaboradorManual, type RascunhoManual,
} from './lancamentoManualEngine.ts';

process.env.TZ = 'America/Sao_Paulo';
let n = 0;
const gid = () => `id${++n}`;
const col = (nome: string, inicio: string, fim = '', extra: Partial<ColaboradorManual> = {}): ColaboradorManual =>
  ({ id: nome, nome, funcao: 'Operador de Triagem', inicio, fim, paradas: [], ...extra });
const base = (colaboradores: ColaboradorManual[]): RascunhoManual => ({
  ...rascunhoVazio(1, '2026-12-08'),
  numeroProcesso: '1', cacamba: '2', pesoKg: '100', condicao: 'SECO', cliente: 'KARCHER', material: 'MISTA', galpao: 'G2', rua: '2.05/02',
  colaboradores,
});
const as = (h: number, m: number) => new Date(2026, 11, 8, h, m).getTime();

test('15:45: antes do horário não para ninguém', () => {
  assert.equal(aplicarParadaAutomatica(base([col('Ana', '07:00')]), as(15, 44)), null);
});

test('15:45: para quem está com a hora aberta e fecha a parada aberta', () => {
  const r = base([
    col('Ana', '07:00', '', { paradas: [{ id: 'p', motivo: 'Motivo Técnico', inicio: '15:30', fim: '' }] }),
    col('Bia', '07:00', '12:00'),
    col('Caio', '16:00'),
  ]);
  const out = aplicarParadaAutomatica(r, as(15, 46))!;
  assert.equal(out.colaboradores[0].fim, '15:45');
  assert.equal(out.colaboradores[0].fimAutomatico, true);
  assert.equal(out.colaboradores[0].paradas[0].fim, '15:45');
  assert.equal(out.colaboradores[1].fim, '12:00'); // digitado: não mexe
  assert.equal(out.colaboradores[2].fim, '');     // começou depois das 15:45
  const l = montarLancamento(out, { agoraMs: as(18, 0), gerarId: gid });
  assert.ok(!l.erros.some(e => e.startsWith('Ana')));
});

test('15:45: processo de dia anterior também para', () => {
  const out = aplicarParadaAutomatica(base([col('Ana', '07:00')]), new Date(2026, 11, 9, 8).getTime())!;
  assert.equal(out.colaboradores[0].fim, '15:45');
});

test('Pausar e Retomar operação para a equipe', () => {
  const r = base([col('Ana', '07:00'), col('Bia', '07:00'), col('Caio', '07:00', '09:00'), col('Davi', '')]);
  const { rascunho: p, afetados } = adicionarParadaEquipe(r, { motivo: 'Motivo Técnico', inicio: '10:00', fim: '' }, gid);
  assert.equal(afetados, 2);
  assert.equal(operacaoPausada(p), true);
  assert.ok(montarLancamento({ ...p, colaboradores: p.colaboradores.map(c => ({ ...c, fim: c.fim || '15:00' })) },
    { agoraMs: as(18, 0), gerarId: gid }).erros.some(e => e.includes('ainda está aberta')));
  const ret = retomarOperacao(p, '10:20');
  assert.equal(operacaoPausada(ret), false);
  assert.equal(ret.colaboradores[0].paradas[0].fim, '10:20');
});

test('Lançar almoço não duplica', () => {
  const r = base([col('Ana', '07:00', '15:45')]);
  const a = adicionarParadaEquipe(r, { motivo: 'Almoço / Refeição', inicio: '11:00', fim: '12:00' }, gid).rascunho;
  const b = adicionarParadaEquipe(a, { motivo: 'Almoço / Refeição', inicio: '11:00', fim: '12:00' }, gid);
  assert.equal(b.afetados, 0);
  assert.equal(b.rascunho.colaboradores[0].paradas.length, 1);
});

test('Editar Tudo aplica horários à equipe', () => {
  const r = aplicarParaEquipe(base([col('Ana', '07:00'), col('Bia', '08:00')]), { inicio: '06:30', fim: '15:45' });
  assert.deepEqual(r.colaboradores.map(c => [c.inicio, c.fim]), [['06:30', '15:45'], ['06:30', '15:45']]);
});

test('Tempo de execução e aviso de fim após 15:45', () => {
  const r = base([col('Ana', '07:00', '09:00'), col('Bia', '08:00')]);
  assert.equal(tempoExecucaoMin(r, as(10, 0)), 180);
  assert.equal(tempoExecucaoMin(r, as(17, 0)), 8 * 60 + 45);
  assert.equal(avisosLancamento(base([col('Ana', '07:00', '16:30')])).length, 1);
  assert.equal(avisosLancamento(base([col('Ana', '07:00', '15:45')])).length, 0);
});
