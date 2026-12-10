// Rodar (dentro de frontend): node --test src/features/bi-executivo/visaoGeralEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pareto, visaoGeral } from './visaoGeralEngine.ts';
import { montarHistorico } from '../historico-ruas/historicoRuasEngine.ts';

process.env.TZ = 'America/Sao_Paulo';
const t = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
const iso = (m: number) => new Date(m).toISOString();
const proc = (id: string, extra: object) => ({
  id, numero_processo: id, cliente_id: 'KARCHER', cacamba: '9', material: 'MISTA', peso_kg: 600, rua: '2.01',
  molhado: false, status: 'FINALIZADO' as const, criado_em: iso(t(7, 8)), finalizado_em: iso(t(7, 11)), galpao: 'G4', ...extra,
});
const ses = (id: string, p: string, nome: string, ini: number, fim: number) => ({
  id, processo_id: p, rua: '2.01', operador_nome: nome, data_hora_inicio: iso(ini), data_hora_fim: iso(fim),
  desconto_almoco_min: 0, status: 'FINALIZADO' as const,
});

test('pareto: ordena, % acumulado e marca os gargalos até 80%', () => {
  const p = pareto([{ nome: 'C', valor: 10 }, { nome: 'A', valor: 60 }, { nome: 'B', valor: 25 }, { nome: 'D', valor: 5 }]);
  assert.deepEqual(p.itens.map(i => i.nome), ['A', 'B', 'C', 'D']);
  assert.deepEqual(p.itens.map(i => i.acumulado), [60, 85, 95, 100]);
  assert.deepEqual(p.itens.map(i => i.gargalo), [true, true, false, false]);
  assert.equal(p.gargalos, 2);
  assert.equal(p.total, 100);
});

test('pareto: itens demais viram "Outros" no fim; vazio não quebra', () => {
  const muitos = Array.from({ length: 15 }, (_, i) => ({ nome: `R${i}`, valor: 15 - i }));
  const p = pareto(muitos, 12);
  assert.equal(p.itens.length, 12);
  assert.equal(p.itens[11].outros, true);
  assert.equal(p.itens[11].nome, 'Outros (4)');
  assert.equal(p.itens[11].acumulado, 100);
  assert.equal(p.categorias, 15);
  assert.deepEqual(pareto([]).itens, []);
});

test('visão geral: HH por cliente, colaborador e dia; kg só de finalizados', () => {
  const processos = [
    proc('P1', {}),
    proc('P2', { finalizado_em: iso(t(5, 12)), criado_em: iso(t(5, 10)), cliente_id: 'AMAZON', material: 'PAPELÃO', rua: '1.02' }),
    proc('P3', { status: 'EM_ANDAMENTO', finalizado_em: null, cliente_id: 'AMAZON' }),
  ];
  const alocacoes = [
    ses('a', 'P1', 'Ana', t(7, 8), t(7, 10)), ses('b', 'P1', 'Bia', t(7, 8), t(7, 9)), ses('c', 'P2', 'Caio', t(5, 10), t(5, 12)),
    { ...ses('d', 'P3', 'Ana', t(7, 8), t(7, 9)), data_hora_fim: null, status: 'ATIVO' as const },
  ];
  const agora = t(7, 10);
  const h = montarHistorico(processos, alocacoes as never, { situacao: 'TODOS', agoraMs: agora });
  const v = visaoGeral(h.itens, agora);
  assert.deepEqual(v.hh.cliente, [{ nome: 'AMAZON', valor: 240 }, { nome: 'KARCHER', valor: 180 }]);
  assert.equal(v.hh.colaborador.find(c => c.nome === 'Ana')?.valor, 240);
  assert.deepEqual(v.kgCliente, [{ nome: 'AMAZON', valor: 600 }, { nome: 'KARCHER', valor: 600 }]);
  assert.equal(v.abertos, 1);
  assert.equal(v.totalMinutos, 420);
  assert.deepEqual(v.porDia.map(d => [d.dia, d.processos, d.kg]), [['2026-12-05', 1, 600], ['2026-12-07', 2, 600]]);
});
