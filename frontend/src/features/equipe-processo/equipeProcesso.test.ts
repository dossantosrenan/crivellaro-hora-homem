// Rodar (dentro de frontend): node --test src/features/equipe-processo/equipeProcesso.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumirEquipe, formatarHM } from './equipeProcesso.ts';

const h = (hh: number, mm = 0) => new Date(2026, 11, 8, hh, mm).toISOString();

test('agrupa por pessoa, soma subtotal e total do processo', () => {
  const r = resumirEquipe([
    { id: '1', colaborador: 'Ana', inicio: h(7), fim: h(9), almocoMin: 0, status: 'PAUSADO', motivo: 'Café' },
    { id: '2', colaborador: 'João (Empilhadeirista)', inicio: h(7, 30), fim: h(11), almocoMin: 0 },
    { id: '3', colaborador: 'Ana', inicio: h(9, 15), fim: h(12), almocoMin: 30 },
  ]);
  assert.deepEqual(r.pessoas.map(p => [p.nome, p.funcao, p.minutos]), [['Ana', 'Operador de Triagem', 120 + 135], ['João', 'Empilhadeirista', 210]]);
  assert.equal(r.totalMinutos, 465);
  assert.equal(formatarHM(r.totalMinutos), '7h 45m');
  assert.equal(r.pessoas[0].primeiraEntrada, h(7));
  assert.equal(r.pessoas[0].ultimaSaida, h(12));
  assert.equal(r.totalEntradas, 3);
});

test('quem ainda está trabalhando conta até agora e fica sem saída', () => {
  const r = resumirEquipe([{ id: '1', colaborador: 'Bia', inicio: h(8), fim: null, almocoMin: 0 }], new Date(2026, 11, 8, 10).getTime());
  assert.equal(r.pessoas[0].minutos, 120);
  assert.equal(r.pessoas[0].ultimaSaida, null);
});
