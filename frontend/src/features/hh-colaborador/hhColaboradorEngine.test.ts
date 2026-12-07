// Rodar (dentro de frontend): node --test src/features/hh-colaborador/hhColaboradorEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relatorioHHColaboradores, nomeBase, sessoesParaCSV, resumoParaCSV } from './hhColaboradorEngine.ts';

process.env.TZ = 'America/Sao_Paulo';
const t = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const iso = (x: number) => new Date(x).toISOString();
const proc = (id: string, extra: object = {}) => ({
  id, numero_processo: id, cliente_id: 'KARCHER', cacamba: '1', material: 'MISTA', peso_kg: 900, rua: '2.01', molhado: false,
  status: 'FINALIZADO' as const, criado_em: iso(t(7, 7)), finalizado_em: iso(t(7, 13)), galpao: 'G2', ...extra,
});
const ses = (id: string, p: string, nome: string, ini: number, fim: number | null, extra: object = {}) => ({
  id, processo_id: p, rua: '2.01', operador_nome: nome, data_hora_inicio: iso(ini), data_hora_fim: fim ? iso(fim) : null,
  desconto_almoco_min: 0, status: (fim ? 'FINALIZADO' : 'ATIVO') as any, ...extra,
});
const AGORA = t(7, 16);
const base = { de: '2026-12-07', ate: '2026-12-07', agoraMs: AGORA };

const processos = [proc('P1'), proc('P2', { rua: '2.05', status: 'EM_ANDAMENTO', finalizado_em: null, galpao: 'G1' })];
const alocacoes = [
  ses('1', 'P1', 'Ana', t(7, 7), t(7, 9), { status: 'PAUSADO', motivo_parada: 'Falta de material' }),
  ses('2', 'P1', 'Ana', t(7, 9, 30), t(7, 13)),             // voltou 30 min depois
  ses('3', 'P1', 'Bruno (Empilhadeirista)', t(7, 7), t(7, 10)),
  ses('4', 'P2', 'Ana', t(7, 14), null),                    // trabalhando agora na 2.05
];

test('soma horas da mesma pessoa em ruas diferentes e marca onde está agora', () => {
  const r = relatorioHHColaboradores(processos, alocacoes, base);
  const ana = r.colaboradores.find(c => c.nome === 'Ana')!;
  assert.equal(ana.minutos, 120 + 210 + 120);
  assert.deepEqual(ana.ruas, ['2.01', '2.05']);
  assert.equal(ana.trabalhandoAgora, '2.05');
  assert.equal(ana.processos, 2);
  assert.equal(r.colaboradores[0].nome, 'Ana'); // maior para o menor
});

test('tempo parado por motivo', () => {
  const ana = relatorioHHColaboradores(processos, alocacoes, base).colaboradores.find(c => c.nome === 'Ana')!;
  assert.deepEqual(ana.pausas, [{ motivo: 'Falta de material', minutos: 30, vezes: 1 }]);
});

test('kg rateado só de processo finalizado; função vem do nome', () => {
  const r = relatorioHHColaboradores(processos, alocacoes, base);
  const ana = r.colaboradores.find(c => c.nome === 'Ana')!;
  const bruno = r.colaboradores.find(c => c.nome === 'Bruno')!;
  assert.equal(ana.kgAtribuido, 582);   // 900 * 330 / 510
  assert.equal(bruno.kgAtribuido, 318); // 900 * 180 / 510
  assert.deepEqual(bruno.funcoes, ['Empilhadeirista']);
});

test('sessão que atravessa a meia-noite é dividida entre os dias', () => {
  const r = relatorioHHColaboradores([proc('P9', { status: 'EM_ANDAMENTO', finalizado_em: null })],
    [ses('n', 'P9', 'Caio', t(6, 22), t(7, 2))], { de: '2026-12-06', ate: '2026-12-07', agoraMs: AGORA });
  assert.deepEqual(r.colaboradores[0].porDia, [{ dia: '2026-12-06', minutos: 120 }, { dia: '2026-12-07', minutos: 120 }]);
  const soOntem = relatorioHHColaboradores([proc('P9', { status: 'EM_ANDAMENTO', finalizado_em: null })],
    [ses('n', 'P9', 'Caio', t(6, 22), t(7, 2))], { de: '2026-12-06', ate: '2026-12-06', agoraMs: AGORA });
  assert.equal(soOntem.colaboradores[0].minutos, 120);
});

test('filtro de galpão e busca; CSVs', () => {
  const g1 = relatorioHHColaboradores(processos, alocacoes, { ...base, galpao: 'G1' });
  assert.deepEqual(g1.colaboradores.map(c => [c.nome, c.minutos]), [['Ana', 120]]);
  assert.equal(relatorioHHColaboradores(processos, alocacoes, { ...base, busca: 'empilha' }).colaboradores.length, 1);
  assert.equal(nomeBase('João (Operador de Prensa)'), 'João');
  const r = relatorioHHColaboradores(processos, alocacoes, base).colaboradores;
  assert.equal(sessoesParaCSV(r).trim().split('\n').length, 1 + 4);
  assert.match(resumoParaCSV(r), /Ana;Operador de Triagem;7h 30m;7,5/);
});
