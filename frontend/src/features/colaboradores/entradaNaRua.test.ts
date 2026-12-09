// Rodar (dentro de frontend): node --test src/features/colaboradores/entradaNaRua.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registrarEntradaNaRua } from './entradaNaRua.ts';

const s = (id: string, processo_id: string, rua: string, nome: string, ini: string, fim: string | null, status: string, motivo?: string) =>
  ({ id, processo_id, rua, operador_nome: nome, data_hora_inicio: ini, data_hora_fim: fim, desconto_almoco_min: 0, status, motivo_parada: motivo }) as any;

test('saiu para o almoço na 2.01 e volta na 2.05: some da pausa da 2.01, horas ficam', () => {
  const prev = [s('a', 'p1', '2.01/01', 'Paulo Alves', '2026-12-09T10:00:00Z', '2026-12-09T15:00:00Z', 'PAUSADO', 'Almoço / Refeição')];
  const nova = s('n', 'p2', '2.05/01', 'paulo alves', '2026-12-09T16:00:00Z', null, 'ATIVO');
  const r = registrarEntradaNaRua(prev, nova, true, '2026-12-09T16:00:00Z');
  const antiga = r.find(x => x.id === 'a');
  assert.equal(antiga.status, 'TRANSFERIDO');
  assert.equal(antiga.data_hora_fim, '2026-12-09T15:00:00Z');
  assert.match(antiga.motivo_parada, /Almoço.*Rua 2\.05/);
  assert.equal(r[0].id, 'n');
});

test('ativo em outra rua com grafia diferente é transferido (não duplica)', () => {
  const prev = [s('a', 'p1', '2.01/01', 'Renet Delva', '2026-12-09T10:00:00Z', null, 'ATIVO')];
  const r = registrarEntradaNaRua(prev, s('n', 'p2', '2.05/01', 'RENET DELVA (Empilhadeirista)', '2026-12-09T11:00:00Z', null, 'ATIVO'), true, '2026-12-09T11:00:00Z');
  assert.equal(r.filter(x => x.status === 'ATIVO').length, 1);
  assert.equal(r.find(x => x.id === 'a').data_hora_fim, '2026-12-09T11:00:00Z');
});

test('pausa na MESMA rua continua (é retomada, não transferência)', () => {
  const prev = [s('a', 'p1', '2.01/01', 'Ana', '2026-12-09T10:00:00Z', '2026-12-09T11:00:00Z', 'PAUSADO', 'Almoço / Refeição')];
  const r = registrarEntradaNaRua(prev, s('n', 'p1', '2.01/01', 'Ana', '2026-12-09T12:00:00Z', null, 'ATIVO'), true, '2026-12-09T12:00:00Z');
  assert.equal(r.find(x => x.id === 'a').status, 'PAUSADO');
});
