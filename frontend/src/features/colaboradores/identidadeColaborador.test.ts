// Rodar (dentro de frontend): node --test src/features/colaboradores/identidadeColaborador.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaveColaborador, mesmaPessoa, nomeDoCadastro } from './identidadeColaborador.ts';

test('mesma pessoa com grafias diferentes e com função', () => {
  assert.ok(mesmaPessoa('Paulo Alves Fidelis', '  paulo  alves fidélis '));
  assert.ok(mesmaPessoa('Paulo Alves Fidelis', 'Paulo Alves Fidelis (Empilhadeirista)'));
  assert.ok(!mesmaPessoa('Paulo Alves', 'Paulo Alves Fidelis'));
  assert.equal(chaveColaborador('JOSÉ  (Tratorista)'), 'jose');
});

test('nome digitado vira a grafia do cadastro', () => {
  const cad = ['Paulo Alves Fidelis', 'Renet Delva'];
  assert.equal(nomeDoCadastro('paulo alves fidélis', cad), 'Paulo Alves Fidelis');
  assert.equal(nomeDoCadastro('renet delva (Empilhadeirista)', cad), 'Renet Delva');
  assert.equal(nomeDoCadastro('Fulano', cad), null);
  assert.equal(nomeDoCadastro('', cad), null);
});
