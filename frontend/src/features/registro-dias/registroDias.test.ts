// Rodar (dentro de frontend): node --test src/features/registro-dias/registroDias.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparPorDia } from './registroDias.ts';

process.env.TZ = 'America/Sao_Paulo';
const t = (d: number, h: number, m: number, s = 0) => new Date(2026, 11, d, h, m, s).toISOString();

test('rua em dois dias: ontem Paulo, hoje Paulo volta e Renan entra', () => {
  const dias = agruparPorDia([
    { operador_nome: 'Paulo', data_hora_inicio: t(8, 12, 30), data_hora_fim: t(8, 14, 0), status: 'PAUSADO', motivo_parada: 'Café' },
    { operador_nome: 'Paulo', data_hora_inicio: t(8, 14, 15), data_hora_fim: t(8, 16, 11), status: 'FINALIZADO' },
    { operador_nome: 'Paulo', data_hora_inicio: t(9, 7, 0), data_hora_fim: null, status: 'ATIVO' },
    { operador_nome: 'Renan', data_hora_inicio: t(9, 11, 1, 30), data_hora_fim: t(9, 11, 20), status: 'PAUSADO', motivo_parada: 'Almoço / Refeição' },
  ], new Date(2026, 11, 9, 11, 30).getTime());
  assert.deepEqual(dias.map(d => d.dia), ['2026-12-08', '2026-12-09']);
  const [ontem, hoje] = dias;
  assert.equal(ontem.pessoas[0].situacao, 'SAIU');
  assert.equal(ontem.pessoas[0].paradas.length, 1);
  assert.equal(ontem.pessoas[0].paradas[0].motivo, 'Café');
  assert.equal(ontem.pessoas[0].minutos, 90 + 116);
  assert.equal(ontem.fimMs, new Date(t(8, 16, 11)).getTime());
  assert.equal(hoje.pessoas[0].nome, 'Paulo');
  assert.equal(hoje.pessoas[0].situacao, 'TRABALHANDO');
  assert.equal(hoje.pessoas[1].situacao, 'PAUSADO');
  assert.equal(hoje.pessoas[1].paradas[0].fimMs, null);
  assert.equal(hoje.fimMs, null);
});

test('volta no dia seguinte mostra quando parou antes; grafia diferente é a mesma pessoa', () => {
  const dias = agruparPorDia([
    { operador_nome: 'Paulo Fidélis', data_hora_inicio: t(8, 12, 30), data_hora_fim: t(8, 16, 11), status: 'PAUSADO', motivo_parada: 'Fim do expediente' },
    { operador_nome: 'paulo fidelis', data_hora_inicio: t(9, 7, 0), data_hora_fim: null, status: 'ATIVO' },
  ], new Date(2026, 11, 9, 8, 0).getTime());
  assert.equal(dias[0].pessoas[0].retornoDe, null);
  assert.equal(dias[1].pessoas[0].retornoDe!.paradaMs, new Date(t(8, 16, 11)).getTime());
  assert.equal(dias[1].pessoas[0].retornoDe!.motivo, 'Fim do expediente');
  // No dia 1 ele não fica "em pausa" para sempre: a parada fecha no retorno do dia seguinte.
  assert.equal(dias[0].pessoas[0].situacao, 'SAIU');
});
