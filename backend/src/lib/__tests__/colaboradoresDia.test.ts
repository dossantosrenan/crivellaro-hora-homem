import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumirDia, type Trecho } from '../colaboradoresDia.js';

const h = (hm: string) => new Date(`2026-12-11T${hm}:00-03:00`);
const DATA = '2026-12-11';

test('transferência: hora continua no galpão novo sem buraco', () => {
  const trechos: Trecho[] = [
    { nome: 'João Silva', galpao: 'G2', inicio: h('06:25'), fim: h('10:00'), descontoMin: 0, tipo: 'RUA', onde: 'Rua 2.05', status: 'TRANSFERIDO', motivo: 'Transferido para G3' },
    { nome: 'joao silva', galpao: 'G3', inicio: h('10:00'), fim: null, descontoMin: 0, tipo: 'GALPAO', onde: 'No galpão', presencaId: 'p1' },
  ];
  const [p] = resumirDia(trechos, DATA, h('12:00'));
  assert.equal(p.galpao, 'G3');
  assert.equal(p.situacao, 'TRABALHANDO');
  assert.equal(p.porGalpao.G2, 215);
  assert.equal(p.porGalpao.G3, 120);
  assert.equal(p.minutos, 335);
  assert.equal(p.presencaId, 'p1');
});

test('presença aberta é cortada quando a pessoa entra numa rua (não conta em dobro)', () => {
  const trechos: Trecho[] = [
    { nome: 'Ana', galpao: 'G3', inicio: h('07:00'), fim: null, descontoMin: 0, tipo: 'GALPAO', onde: 'No galpão', presencaId: 'p1' },
    { nome: 'Ana (Empilhadeirista)', galpao: 'G3', inicio: h('08:00'), fim: null, descontoMin: 0, tipo: 'RUA', onde: 'Rua 3.01', status: 'ATIVO' },
  ];
  const [p] = resumirDia(trechos, DATA, h('09:00'));
  assert.equal(p.minutos, 120);
  assert.equal(p.onde, 'Rua 3.01');
  assert.equal(p.presencaId, null);
  assert.equal(p.nome, 'Ana');
});

test('parado mostra o motivo; presença esquecida de ontem não entra hoje', () => {
  const ontem = new Date('2026-12-10T07:00:00-03:00');
  const trechos: Trecho[] = [
    { nome: 'Beto', galpao: 'G1', inicio: h('06:30'), fim: h('11:00'), descontoMin: 0, tipo: 'GALPAO', onde: 'No galpão', motivo: 'Almoço' },
    { nome: 'Caio', galpao: 'G4', inicio: ontem, fim: null, descontoMin: 0, tipo: 'GALPAO', onde: 'No galpão' },
  ];
  const r = resumirDia(trechos, DATA, h('12:00'));
  assert.equal(r.length, 1);
  assert.equal(r[0].situacao, 'PARADO');
  assert.equal(r[0].motivo, 'Almoço');
  assert.equal(r[0].minutos, 270);
});

test('Monte parado agora conta como parado', () => {
  const trechos: Trecho[] = [
    { nome: 'Dani', galpao: 'G2', inicio: h('07:00'), fim: null, descontoMin: 0, tipo: 'MONTE', onde: 'Monte', status: 'PARADA', motivo: 'Almoço' },
  ];
  const [p] = resumirDia(trechos, DATA, h('08:00'));
  assert.equal(p.situacao, 'PARADO');
  assert.equal(p.minutos, 60);
});

test('hora não atravessa a noite: Umidade aberta desde ontem 16:03 não entra hoje', () => {
  const ontem = new Date('2026-12-10T16:03:00-03:00');
  const trechos: Trecho[] = [
    { nome: 'Adao Soares Gomes', galpao: 'G1', inicio: ontem, fim: null, descontoMin: 0, tipo: 'UMIDADE', onde: 'Umidade' },
  ];
  assert.equal(resumirDia(trechos, DATA, h('09:51')).length, 0);
  // No dia de ontem: conta só até 16:13 (10 min) e aparece parado por fim de expediente.
  const [p] = resumirDia(trechos, '2026-12-10', h('09:51'));
  assert.equal(p.minutos, 10);
  assert.equal(p.situacao, 'PARADO');
  assert.equal(p.motivo, 'Fim de expediente (automático)');
  assert.equal(p.trechos[0].cortadoNaNoite, true);
});
