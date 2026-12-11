// Rodar (dentro de frontend): node --test src/lib/jornada.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.TZ = 'America/Sao_Paulo';
const { fimEfetivo, limitarEntradasAJornada, pararHorasDeOutroDia, minutosSemNoite, MOTIVO_FIM_AUTOMATICO } = await import('./jornada.ts');
const { calcularPreviaFechamento } = await import('../features/finalizar-rua/fechamentoRuaEngine.ts');
const { minutosLiquidos } = await import('../features/monte-umidade/monteUmidadeEngine.ts');

const m = (d: number, h: number, min = 0) => new Date(2026, 11, d, h, min).getTime();
const iso = (t: number) => new Date(t).toISOString();
const ses = (id: string, nome: string, ini: number, fim: number | null) => ({
  id, processo_id: 'P', rua: '2.01/01', operador_nome: nome, data_hora_inicio: iso(ini),
  data_hora_fim: fim === null ? null : iso(fim), desconto_almoco_min: 0, status: (fim === null ? 'ATIVO' : 'FINALIZADO') as 'ATIVO',
});

test('hora no mesmo dia (inclusive hora extra) não muda', () => {
  assert.equal(fimEfetivo(m(10, 7), m(10, 17, 30)), m(10, 17, 30));
});

test('hora que passou a noite conta só até 16:13 do dia em que começou', () => {
  assert.equal(fimEfetivo(m(10, 13), m(11, 7, 15)), m(10, 16, 13));
});

test('#216135: 5 pessoas esquecidas abertas da tarde até 07:15 do outro dia não viram 78h', () => {
  const al = ['A', 'B', 'C', 'D', 'E'].map((n, i) => ses(n, n, m(10, 15, 18), m(11, 7, 15)));
  const proc = { id: 'P', numero_processo: '216135', status: 'FINALIZADO', criado_em: iso(m(10, 15, 18)), finalizado_em: iso(m(11, 7, 15)), peso_kg: 1950 } as never;
  const r = calcularPreviaFechamento(proc, al as never, 1950, m(11, 7, 15));
  assert.equal(r.totalMinutosHH, 5 * 55); // 15:18 → 16:13 = 55 min cada
  assert.equal(r.tempoRuaMin, 55);
});

test('trava que grava: só para entradas ABERTAS de outro dia, com motivo automático', () => {
  const al = [ses('a', 'Ana', m(10, 8), null), ses('b', 'Bia', m(10, 8), m(11, 7)), ses('c', 'Caio', m(11, 6, 30), null)];
  const r = pararHorasDeOutroDia(al, m(11, 9));
  assert.equal(r[0].data_hora_fim, iso(m(10, 16, 13)));
  assert.equal(r[0].status, 'PAUSADO');
  assert.equal(r[0].motivo_parada, MOTIVO_FIM_AUTOMATICO);
  assert.equal(r[1], al[1]); // encerrada: não mexe no dado
  assert.equal(r[2], al[2]); // de hoje: segue aberta
  assert.equal(pararHorasDeOutroDia([al[2]], m(11, 9))[0], al[2]);
});

test('leitura para cálculo: encerrada em outro dia é limitada; nada muda se não passou a noite', () => {
  const al = [ses('b', 'Bia', m(10, 8), m(11, 7))];
  assert.equal(limitarEntradasAJornada(al, m(11, 9))[0].data_hora_fim, iso(m(10, 16, 13)));
  const ok = [ses('c', 'Caio', m(11, 6, 30), m(11, 15))];
  assert.equal(limitarEntradasAJornada(ok, m(11, 16)), ok);
});

test('Monte/Umidade: com parada de fim de expediente conta certo; sem parada não conta a noite', () => {
  const com = { inicio: iso(m(10, 14)), fim: iso(m(11, 8)), almocoMin: 0,
    paradas: [{ motivo: 'Fim de expediente', inicio: iso(m(10, 16, 13)), fim: iso(m(11, 6, 25)) }] };
  assert.equal(Math.round(minutosLiquidos(com)!), 133 + 95);
  const sem = { inicio: iso(m(10, 14)), fim: iso(m(11, 8)), almocoMin: 0, paradas: [] };
  assert.equal(Math.round(minutosLiquidos(sem)!), 133);
  assert.equal(Math.round(minutosSemNoite([[m(10, 14), m(10, 15)]])), 60);
});
