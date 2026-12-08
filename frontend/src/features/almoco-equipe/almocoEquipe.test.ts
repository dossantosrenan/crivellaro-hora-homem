// Rodar (dentro de frontend): node --test src/features/almoco-equipe/almocoEquipe.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularAlmocoEquipe } from './almocoEquipe.ts';

const h = (hh: number, mm = 0) => new Date(2026, 11, 8, hh, mm).toISOString();
const AGORA = new Date(2026, 11, 8, 14, 30).getTime();
const s = (id: string, nome: string, ini: string, fim: string | null, almoco = 0) => ({
  id, processo_id: 'p', rua: '2.03/01', operador_nome: nome, data_hora_inicio: ini, data_hora_fim: fim,
  desconto_almoco_min: almoco, status: (fim ? 'PAUSADO' : 'ATIVO') as any,
});
const janela = { inicio: h(11), fim: h(12) };

test('quem trabalhou direto leva o desconto do almoço inteiro', () => {
  const r = calcularAlmocoEquipe([s('1', 'Rosinei', h(6, 30), null), s('2', 'Jeice', h(6, 30), null)], janela, { agoraMs: AGORA });
  assert.equal(r.erro, null);
  assert.deepEqual(r.pessoas.map(p => [p.nome, p.minutos, p.situacao]), [['Jeice', 60, 'LANCAR'], ['Rosinei', 60, 'LANCAR']]);
  assert.deepEqual(r.pessoas[0].ajustes, [{ alocacaoId: '2', descontoMin: 60 }]);
});

test('quem chegou no meio do almoço leva só a parte trabalhada', () => {
  const r = calcularAlmocoEquipe([s('1', 'Najara', h(11, 30), null)], janela, { agoraMs: AGORA });
  assert.equal(r.pessoas[0].minutos, 30);
});

test('quem já tinha parado no almoço não leva desconto duplicado', () => {
  const r = calcularAlmocoEquipe([s('1', 'Valentina', h(7), h(11)), s('2', 'Valentina', h(12), null)], janela, { agoraMs: AGORA });
  assert.equal(r.pessoas[0].situacao, 'JA_PARADO');
  assert.equal(r.pessoas[0].minutos, 0);
});

test('almoço já lançado não muda, a não ser que peça para substituir', () => {
  const al = [s('1', 'Ana', h(7), null, 45)];
  assert.equal(calcularAlmocoEquipe(al, janela, { agoraMs: AGORA }).pessoas[0].situacao, 'JA_TEM_ALMOCO');
  const sub = calcularAlmocoEquipe(al, janela, { agoraMs: AGORA, substituir: true });
  assert.deepEqual(sub.pessoas[0].ajustes, [{ alocacaoId: '1', descontoMin: 60 }]);
});

test('horários inválidos ou almoço que ainda não terminou', () => {
  assert.match(calcularAlmocoEquipe([], { inicio: h(12), fim: h(11) }, { agoraMs: AGORA }).erro!, /depois do início/);
  assert.match(calcularAlmocoEquipe([], { inicio: h(14), fim: h(15) }, { agoraMs: AGORA }).erro!, /Pausar Operação/);
  assert.match(calcularAlmocoEquipe([], { inicio: h(8), fim: h(12) }, { agoraMs: AGORA }).erro!, /3 horas/);
});
