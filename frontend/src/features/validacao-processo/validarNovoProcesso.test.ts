// Rodar (dentro de frontend): node --test src/features/validacao-processo/validarNovoProcesso.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarNovoProcesso, temErros } from './validarNovoProcesso.ts';

const ok = { numeroProcesso: '215318', cacamba: '327', pesoKg: '4500', condicao: 'SECO' as const, cliente: 'AMAZON GRU5', material: 'MISTA', galpao: 'G2' };
const clientes = ['AMAZON GRU5', 'KARCHER'];

test('formulário completo passa', () => {
  assert.equal(temErros(validarNovoProcesso(ok, [], clientes)), false);
});

test('todos os campos vazios geram erro', () => {
  const e = validarNovoProcesso({ numeroProcesso: '', cacamba: ' ', pesoKg: '', condicao: '', cliente: '', material: '', galpao: '' }, [], clientes);
  assert.deepEqual(Object.keys(e).sort(), ['cacamba', 'cliente', 'condicao', 'galpao', 'material', 'numeroProcesso', 'pesoKg']);
});

test('peso zero ou negativo é recusado; vírgula aceita', () => {
  assert.ok(validarNovoProcesso({ ...ok, pesoKg: '0' }, [], clientes).pesoKg);
  assert.ok(!validarNovoProcesso({ ...ok, pesoKg: '4500,5' }, [], clientes).pesoKg);
});

test('caçamba e processo já abertos em outra rua são bloqueados', () => {
  const e = validarNovoProcesso(ok, [{ numero_processo: '215318', cacamba: '327', rua: '2.05' }], clientes);
  assert.match(e.numeroProcesso!, /2\.05/);
  assert.match(e.cacamba!, /2\.05/);
});

test('cliente fora da lista oficial é recusado', () => {
  assert.ok(validarNovoProcesso({ ...ok, cliente: 'XYZ' }, [], clientes).cliente);
});

test('nº de processo já finalizado não pode repetir (maiúsc./espaços não importam)', () => {
  const todos = [{ numero_processo: 'ab-215318', cacamba: '1', rua: '2.03', status: 'FINALIZADO' }];
  const e = validarNovoProcesso({ ...ok, numeroProcesso: ' AB-215318 ' }, [], clientes, todos);
  assert.match(e.numeroProcesso ?? '', /já existe/);
  assert.ok(!validarNovoProcesso(ok, [], clientes, todos).numeroProcesso);
});
