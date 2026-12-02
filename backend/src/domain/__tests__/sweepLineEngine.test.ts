import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calcularSweepLineHH } from '../sweepLineEngine.js';
import { calcularMetricasProdutividade } from '../productivityMetrics.js';

describe('SweepLineEngine', () => {
  it('calcula HH simples sem sobreposição e com dedução de almoço', () => {
    const res = calcularSweepLineHH([
      {
        id: 'ap1',
        colaboradorId: 'col1',
        inicio: new Date('2026-12-01T08:00:00Z'),
        fim: new Date('2026-12-01T17:00:00Z'),
        almocoDeduzidoMin: 60,
      },
    ]);
    assert.equal(res.ap1.hhBruto, 8);
    assert.equal(res.ap1.hhRateado, 8);
    assert.equal(res.ap1.sobreposicoes, 0);
  });

  it('rateia proporcionalmente quando operador atua em 2 ruas simultaneamente', () => {
    const res = calcularSweepLineHH([
      {
        id: 'ap1',
        colaboradorId: 'col1',
        inicio: new Date('2026-12-01T08:00:00Z'),
        fim: new Date('2026-12-01T10:00:00Z'),
      },
      {
        id: 'ap2',
        colaboradorId: 'col1',
        inicio: new Date('2026-12-01T08:00:00Z'),
        fim: new Date('2026-12-01T10:00:00Z'),
      },
    ]);
    assert.equal(res.ap1.hhBruto, 2);
    assert.equal(res.ap1.hhRateado, 1);
    assert.equal(res.ap2.hhRateado, 1);
    assert.equal(res.ap1.sobreposicoes, 2);
  });

  it('subtrai pausas explícitas antes do rateio', () => {
    const res = calcularSweepLineHH([
      {
        id: 'ap1',
        colaboradorId: 'col1',
        inicio: new Date('2026-12-01T08:00:00Z'),
        fim: new Date('2026-12-01T10:00:00Z'),
        pausas: [
          {
            inicio: new Date('2026-12-01T08:30:00Z'),
            fim: new Date('2026-12-01T09:00:00Z'),
          },
        ],
      },
    ]);
    assert.equal(res.ap1.hhBruto, 1.5);
    assert.equal(res.ap1.hhRateado, 1.5);
  });
});

describe('ProductivityMetrics', () => {
  it('calcula rendimento, esforço e faixa corretamente', () => {
    const m = calcularMetricasProdutividade(500, 2, 200);
    assert.equal(m.rendimento, 250);
    assert.equal(m.esforco, 0.004);
    assert.equal(m.aderenciaSLA, 125);
    assert.equal(m.faixa, 'ALTA');
  });
});
