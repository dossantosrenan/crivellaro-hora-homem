// Rodar (dentro de frontend): node --test src/features/bi-avancado/filtroBuscaEngine.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filtrarOpcoes } from './filtroBuscaEngine.ts';

const nomes = ['Adriana Souza', 'José Carlos', 'Maria José', 'Joana Dark', 'Ana Paula'].map(n => [n, n] as const);

test('primeira letra mostra quem começa com ela primeiro', () => {
  assert.deepEqual(filtrarOpcoes(nomes, 'j').map(o => o[1]), ['José Carlos', 'Joana Dark', 'Maria José']);
});
test('ignora acento e maiúscula', () => {
  assert.deepEqual(filtrarOpcoes(nomes, 'JOSE').map(o => o[1]), ['José Carlos', 'Maria José']);
});
test('contém no meio entra por último; vazio mostra tudo', () => {
  assert.deepEqual(filtrarOpcoes(nomes, 'ana').map(o => o[1]), ['Ana Paula', 'Adriana Souza', 'Joana Dark']);
  assert.equal(filtrarOpcoes(nomes, '').length, 5);
});
