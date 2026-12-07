// Rodar (dentro de frontend): node --test src/features/horas-esquecidas/horasEsquecidasEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectarHorasEsquecidas, proximoFimDeTurno } from './horasEsquecidasEngine.ts';

process.env.TZ = 'America/Sao_Paulo';
const H = 3_600_000;
const local = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const s = (id: string, ini: number, extra: object = {}) => ({
  id, processo_id: 'p', rua: '2.03', operador_nome: id, data_hora_inicio: new Date(ini).toISOString(),
  data_hora_fim: null, desconto_almoco_min: 0, status: 'ATIVO' as const, ...extra,
});

test('esquecido de ontem 07:00 → fim sugerido ontem 17:00', () => {
  const r = detectarHorasEsquecidas([s('Ana', local(6, 7))], local(7, 11), { fimTurno: '17:00', limiteHoras: 12 });
  assert.equal(r.length, 1);
  assert.equal(new Date(r[0].fimSugerido).getTime(), local(6, 17));
});

test('quem está há menos de 12h não aparece (hora extra legítima)', () => {
  assert.equal(detectarHorasEsquecidas([s('Bia', local(7, 7))], local(7, 18)).length, 0);
});

test('começou depois do turno (18h) → limitado a início + 12h', () => {
  const r = detectarHorasEsquecidas([s('Caio', local(6, 18))], local(7, 11), { fimTurno: '17:00', limiteHoras: 12 });
  assert.equal(new Date(r[0].fimSugerido).getTime(), local(6, 18) + 12 * H);
});

test('ignora pausados/finalizados e quem já tem fim', () => {
  const r = detectarHorasEsquecidas([
    s('Dani', local(5, 7), { status: 'PAUSADO' }),
    s('Edu', local(5, 7), { data_hora_fim: new Date(local(5, 17)).toISOString() }),
  ], local(7, 11));
  assert.equal(r.length, 0);
});

test('proximoFimDeTurno no mesmo dia e no dia seguinte', () => {
  assert.equal(proximoFimDeTurno(local(7, 8), '17:00'), local(7, 17));
  assert.equal(proximoFimDeTurno(local(7, 17, 30), '17:00'), local(8, 17));
});
