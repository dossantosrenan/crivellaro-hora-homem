// Rodar (dentro de frontend): node --test src/features/lancamento-manual/lancamentoManualEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarLancamento, rascunhoVazio, type RascunhoManual } from './lancamentoManualEngine.ts';

process.env.TZ = 'America/Sao_Paulo';
const AGORA = new Date(2026, 11, 8, 18, 0).getTime();
let n = 0;
const opts = { agoraMs: AGORA, gerarId: () => `id${++n}` };

const base = (extra: Partial<RascunhoManual> = {}): RascunhoManual => ({
  ...rascunhoVazio(1, '2026-12-08'),
  numeroProcesso: '215999', cacamba: '327', pesoKg: '4500', condicao: 'SECO', cliente: 'karcher', material: 'mista',
  galpao: 'G2', rua: '2.05/02',
  colaboradores: [{
    id: 'c1', nome: 'Ana', funcao: 'Operador de Triagem', inicio: '07:00', fim: '16:00',
    paradas: [
      { id: 'p1', motivo: 'Almoço / Refeição', inicio: '11:00', fim: '12:00' },
      { id: 'p2', motivo: 'Motivo Técnico', inicio: '14:00', fim: '14:30' },
    ],
  }],
  ...extra,
});

test('paradas dividem o dia em trechos; tempo parado não conta', () => {
  const r = montarLancamento(base(), opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.sessoes.length, 3);
  assert.deepEqual(r.sessoes.map(s => [s.status, s.motivo_parada]), [
    ['PAUSADO', 'Almoço / Refeição'], ['PAUSADO', 'Motivo Técnico'], ['FINALIZADO', null],
  ]);
  assert.equal(r.porColaborador[0].minutos, 9 * 60 - 90);
  assert.equal(r.porColaborador[0].minutosParado, 90);
  assert.equal(r.processo!.cliente_id, 'KARCHER');
  assert.equal(r.processo!.criado_em, new Date(2026, 11, 8, 7).toISOString());
  assert.equal(r.processo!.finalizado_em, new Date(2026, 11, 8, 16).toISOString());
});

test('função entra no nome como no app ao vivo', () => {
  const r = montarLancamento(base({ colaboradores: [{ id: 'c', nome: 'João', funcao: 'Empilhadeirista', inicio: '08:00', fim: '10:00', paradas: [] }] }), opts);
  assert.equal(r.sessoes[0].operador_nome, 'João (Empilhadeirista)');
  assert.equal(r.totalMinutos, 120);
});

test('turno que passa da meia-noite vai para o dia seguinte', () => {
  const r = montarLancamento(base({ data: '2026-12-07', colaboradores: [{ id: 'c', nome: 'Gil', funcao: 'Operador de Triagem', inicio: '22:00', fim: '02:00',
    paradas: [{ id: 'p', motivo: 'Intervalo / Café', inicio: '00:30', fim: '00:45' }] }] }), opts);
  assert.deepEqual(r.erros, []);
  assert.equal(r.porColaborador[0].minutos, 240 - 15);
  assert.equal(r.porColaborador[0].viraDia, true);
});

test('erros claros: parada fora do horário, sobreposta, sem motivo, futuro, campos vazios', () => {
  const fora = montarLancamento(base({ colaboradores: [{ id: 'c', nome: 'Ana', funcao: '', inicio: '07:00', fim: '10:00',
    paradas: [{ id: 'p', motivo: 'Almoço / Refeição', inicio: '11:00', fim: '12:00' }] }] }), opts);
  assert.match(fora.erros.join(), /fora do horário/);
  const sobre = montarLancamento(base({ colaboradores: [{ id: 'c', nome: 'Ana', funcao: '', inicio: '07:00', fim: '16:00',
    paradas: [{ id: 'a', motivo: 'X', inicio: '09:00', fim: '10:00' }, { id: 'b', motivo: 'Y', inicio: '09:30', fim: '10:30' }] }] }), opts);
  assert.match(sobre.erros.join(), /sobrepõe/);
  const semMotivo = montarLancamento(base({ colaboradores: [{ id: 'c', nome: 'Ana', funcao: '', inicio: '07:00', fim: '16:00',
    paradas: [{ id: 'a', motivo: '', inicio: '09:00', fim: '10:00' }] }] }), opts);
  assert.match(semMotivo.erros.join(), /motivo/);
  const futuro = montarLancamento(base({ colaboradores: [{ id: 'c', nome: 'Ana', funcao: '', inicio: '17:00', fim: '19:00', paradas: [] }] }), opts);
  assert.match(futuro.erros.join(), /ainda não aconteceu/);
  const vazio = montarLancamento(rascunhoVazio(2, '2026-12-08'), opts);
  assert.ok(vazio.erros.length >= 8);
  assert.equal(vazio.processo, null);
});

test('mesma pessoa com horários sobrepostos é recusada', () => {
  const c = { id: 'x', nome: 'Ana', funcao: '', inicio: '07:00', fim: '08:00', paradas: [] };
  const r = montarLancamento(base({ colaboradores: [c, { ...c, id: 'y', nome: ' ana ' }] }), opts);
  assert.match(r.erros.join(), /sobrepostos/);
});

test('rascunhos: vale o mais recente; posição limpa no servidor não volta', async () => {
  const { mesclarRascunhos } = await import('./lancamentoManualEngine.ts');
  const r = (slot: 1 | 2 | 3 | 4 | 5, quando: string, num = '') => ({ ...rascunhoVazio(slot, '2026-12-08'), numeroProcesso: num, atualizadoEm: quando });
  const m = mesclarRascunhos(
    { 1: r(1, '2026-12-08T10:00:00Z', 'local'), 2: r(2, '2026-12-08T09:00:00Z', 'velho'), 3: r(3, '2026-12-08T09:00:00Z'), 4: r(4, '2026-12-08T09:00:00Z', 'so-local') },
    {
      '1': { rascunho: r(1, '2026-12-08T09:00:00Z', 'servidor') },
      '2': { rascunho: r(2, '2026-12-08T11:00:00Z', 'novo') },
      '3': { limpoEm: '2026-12-08T10:00:00Z' },
    }
  );
  assert.equal(m.rascunhos[1]!.numeroProcesso, 'local');
  assert.equal(m.rascunhos[2]!.numeroProcesso, 'novo');
  assert.equal(m.rascunhos[3], undefined);
  assert.equal(m.rascunhos[4]!.numeroProcesso, 'so-local');
  assert.deepEqual(m.enviar, [1, 4]);
});

test('rascunho só aberto (sem nada digitado) não conta como em edição', async () => {
  const { rascunhoTemConteudo } = await import('./lancamentoManualEngine.ts');
  const vazio = { ...rascunhoVazio(1, '2026-12-08'), galpao: 'G2' };
  assert.equal(rascunhoTemConteudo(vazio), false);
  assert.equal(rascunhoTemConteudo(undefined), false);
  assert.equal(rascunhoTemConteudo({ ...vazio, cacamba: '327' }), true);
  assert.equal(rascunhoTemConteudo({ ...vazio, fotos: [{ id: 'f', categoria: 'CDR', observacao: '', capturadaEm: '' }] }), true);
});
