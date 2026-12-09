// Rodar (dentro de frontend): node --test src/features/detalhe-processo/detalheProcesso.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detalharProcesso, hms } from './detalheProcesso.ts';

const h = (hh: number, mm = 0, ss = 0) => new Date(2026, 11, 9, hh, mm, ss).toISOString();
const AGORA = new Date(2026, 11, 9, 10, 0, 30).getTime();

test('quem está trabalhando, quem está parado (com motivo) e tempos', () => {
  const r = detalharProcesso([
    { id: '1', colaborador: 'Renei', inicio: h(7), fim: h(8), almocoMin: 0, status: 'PAUSADO', motivo: 'Banheiro' },
    { id: '2', colaborador: 'Renei', inicio: h(8, 10), fim: null, almocoMin: 0, status: 'ATIVO' },
    { id: '3', colaborador: 'Guilherme (Empilhadeirista)', inicio: h(7), fim: h(9), almocoMin: 0, status: 'PAUSADO', motivo: 'Manutenção' },
  ], { agoraMs: AGORA });
  const renei = r.pessoas.find(p => p.nome === 'Renei')!;
  assert.equal(renei.situacao, 'TRABALHANDO');
  assert.equal(renei.trabalhadoMs, (60 + 110) * 60_000 + 30_000);
  assert.equal(renei.paradoMs, 10 * 60_000);
  assert.equal(renei.trechos[1].motivo, 'Banheiro');
  const gui = r.pessoas.find(p => p.nome === 'Guilherme')!;
  assert.equal(gui.funcao, 'Empilhadeirista');
  assert.equal(gui.situacao, 'PARADO');
  assert.equal(gui.motivoAtual, 'Manutenção');
  assert.equal(gui.paradoMs, 60 * 60_000 + 30_000);
  assert.equal(r.trabalhando, 1);
  assert.equal(r.parados, 1);
});

test('processo finalizado: nada fica trabalhando nem parado', () => {
  const fim = new Date(2026, 11, 9, 9).getTime();
  const r = detalharProcesso([{ id: '1', colaborador: 'Ana', inicio: h(7), fim: null, almocoMin: 30 }], { agoraMs: AGORA, fimProcessoMs: fim });
  assert.equal(r.pessoas[0].situacao, 'ENCERRADO');
  assert.equal(r.pessoas[0].trabalhadoMs, 90 * 60_000);
});

test('formata com segundos', () => {
  assert.equal(hms(3_909_000), '1h 05m 09s');
});
