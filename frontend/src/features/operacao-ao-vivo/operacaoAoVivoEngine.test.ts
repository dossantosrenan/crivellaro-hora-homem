// Rodar (dentro de frontend): node --test src/features/operacao-ao-vivo/operacaoAoVivoEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularOperacaoAoVivo, minutosNaJanela, agruparOutros } from './operacaoAoVivoEngine.ts';
import { funcaoDoNome, rotuloComFuncao, galpaoValido } from '../funcoes/funcoesOperacionais.ts';

process.env.TZ = 'America/Sao_Paulo';
const H = 3_600_000;
const agora = new Date(2026, 11, 7, 14, 0).getTime();
const iso = (m: number) => new Date(m).toISOString();
const proc = (id: string, rua: string, extra: object = {}) => ({
  id, numero_processo: id, cliente_id: 'AMAZON GRU5', cacamba: '1', material: 'MISTA', peso_kg: 0, rua,
  molhado: false, status: 'EM_ANDAMENTO' as const, criado_em: iso(agora - 3 * H), finalizado_em: null,
  tempo_execucao_ms: 0, execucao_iniciada_em: iso(agora - 3 * H), pausado_em: null, galpao: 'G2', ...extra,
});
const ses = (id: string, p: string, rua: string, nome: string, ini: number, fim: number | null, status: any = fim ? 'FINALIZADO' : 'ATIVO') => ({
  id, processo_id: p, rua, operador_nome: nome, data_hora_inicio: iso(ini), data_hora_fim: fim ? iso(fim) : null,
  desconto_almoco_min: 0, status,
});

const dados = () => ({
  processos: [
    proc('A', '2.01'),
    proc('B', '2.05', { status: 'PAUSADO', execucao_iniciada_em: null, tempo_execucao_ms: H }),
    proc('C', '2.03', { status: 'FINALIZADO', peso_kg: 900, criado_em: iso(agora - 6 * H), finalizado_em: iso(agora - 1 * H) }),
    proc('D', '2.09', { galpao: 'G1' }),
  ],
  alocacoes: [
    ses('1', 'A', '2.01', 'Ana', agora - 2 * H, null),
    ses('2', 'A', '2.01', 'Bruno (Empilhadeirista)', agora - 1 * H, null),
    ses('3', 'B', '2.05', 'Caio', agora - 3 * H, agora - 2 * H, 'PAUSADO'),
    ses('4', 'C', '2.03', 'Dani', agora - 6 * H, agora - 1 * H),
    ses('5', 'C', '2.03', 'Edu', agora - 6 * H, agora - 5 * H),
    ses('6', 'D', '2.09', 'Fabi', agora - 1 * H, null),
  ],
});

test('estado das ruas e pessoas agora (galpão G2)', () => {
  const d = dados();
  const r = calcularOperacaoAoVivo(d.processos, d.alocacoes, { agoraMs: agora, galpao: 'G2' });
  assert.equal(r.kpis.ruasExecutando, 1);
  assert.equal(r.kpis.ruasPausadas, 1);
  assert.equal(r.kpis.ruasLivres, 22);
  assert.equal(r.kpis.pessoasTrabalhando, 2);
  assert.equal(r.kpis.pessoasPausa, 1);
  assert.equal(r.ruas.find(x => x.rua === '2.01/01')!.abertaHaMin, 180);
  assert.equal(r.ruas.find(x => x.rua === '2.05/01')!.execucaoMin, 60);
  assert.deepEqual(r.funcoesAgora.map(f => f.nome).sort(), ['Empilhadeirista', 'Operador de Triagem']);
});

test('sem filtro de galpão inclui todos', () => {
  const d = dados();
  assert.equal(calcularOperacaoAoVivo(d.processos, d.alocacoes, { agoraMs: agora }).kpis.pessoasTrabalhando, 3);
});

test('produtividade: kg rateado por HH e ranking do maior para o menor', () => {
  const d = dados();
  const r = calcularOperacaoAoVivo(d.processos, d.alocacoes, { agoraMs: agora, galpao: 'G2' });
  assert.equal(r.kpis.kgPeriodo, 900);
  assert.equal(r.kpis.kgPorHH, 150); // 900 kg / 6 HH
  assert.deepEqual(r.rankingColaboradores.map(c => c.nome), ['Dani', 'Edu']);
  assert.equal(r.rankingColaboradores[0].kg, 750);
});

test('HH só dentro do período (hoje)', () => {
  const ontem = agora - 20 * H;
  const m = minutosNaJanela(ses('x', 'A', '2.01', 'X', ontem, agora) as any, new Date(2026, 11, 7).getTime(), agora);
  assert.equal(Math.round(m), 14 * 60);
});

test('agrupa fatias pequenas em Outros e funções pelo nome', () => {
  const f = agruparOutros([1, 2, 3, 4, 5, 6, 7].map(v => ({ nome: String(v), valor: 8 - v })), 4);
  assert.equal(f.length, 4);
  assert.equal(f[3].nome, 'Outros');
  assert.equal(funcaoDoNome('João (Operador de Prensa)'), 'Operador de Prensa');
  assert.equal(funcaoDoNome('Maria'), 'Operador de Triagem');
  assert.equal(rotuloComFuncao(' João ', 'Tratorista'), 'João (Tratorista)');
  assert.equal(galpaoValido('G2 - Piloto'), 'G2');
});

test('processo antigo gravado como "2.11" aparece na posição 2.11/01', () => {
  const r = calcularOperacaoAoVivo([proc('X', '2.11')], [ses('9', 'X', '2.11', 'Gil', agora - H, null)], { agoraMs: agora });
  const rua = r.ruas.find(x => x.rua === '2.11/01')!;
  assert.equal(rua.estado, 'EXECUTANDO');
  assert.equal(rua.pessoasAtivas, 1);
  assert.equal(r.ruas.length, 24);
});
