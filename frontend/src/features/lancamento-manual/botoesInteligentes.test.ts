// Rodar (dentro de frontend): node --test src/features/lancamento-manual/botoesInteligentes.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adicionarParadaEquipe, aplicarParaEquipe, montarLancamento, operacaoPausada,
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
  const r = base([col('Ana', '07:00', '15:00')]);
  const a = adicionarParadaEquipe(r, { motivo: 'Almoço / Refeição', inicio: '11:00', fim: '12:00' }, gid).rascunho;
  const b = adicionarParadaEquipe(a, { motivo: 'Almoço / Refeição', inicio: '11:00', fim: '12:00' }, gid);
  assert.equal(b.afetados, 0);
  assert.equal(b.rascunho.colaboradores[0].paradas.length, 1);
});

test('Editar Tudo aplica horários à equipe', () => {
  const r = aplicarParaEquipe(base([col('Ana', '07:00'), col('Bia', '08:00')]), { inicio: '06:30', fim: '15:00' });
  assert.deepEqual(r.colaboradores.map(c => [c.inicio, c.fim]), [['06:30', '15:00'], ['06:30', '15:00']]);
});

test('Tempo de execução conta até agora enquanto alguém trabalha', () => {
  const r = base([col('Ana', '07:00', '09:00'), col('Bia', '08:00')]);
  assert.equal(tempoExecucaoMin(r, as(10, 0)), 180);
  assert.equal(tempoExecucaoMin(r, as(17, 0)), 10 * 60);
  assert.equal(tempoExecucaoMin(base([col('Ana', '07:00', '09:00')]), as(17, 0)), 120);
});
