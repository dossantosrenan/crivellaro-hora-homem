// Rodar (dentro de frontend): node --test src/features/clientes/clientes.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientesConhecidos, normalizarNomeCliente, resolverCliente } from './clientes.ts';

test('normaliza nome digitado', () => {
  assert.equal(normalizarNomeCliente('  acme   ltda '), 'ACME LTDA');
});

test('extras já usados entram na lista, sem repetir oficiais', () => {
  const r = clientesConhecidos(['KARCHER', 'AMAZON GRU5'], [
    { cliente_id: 'KARCHER' }, { cliente_id: 'zeta comercio' }, { cliente_id: 'ACME' }, { cliente_id: ' acme ' },
  ]);
  assert.deepEqual(r.extras, ['ACME', 'ZETA COMERCIO']);
  assert.deepEqual(r.oficiais, ['KARCHER', 'AMAZON GRU5']);
});

test('nome digitado que já existe usa o cadastrado', () => {
  assert.equal(resolverCliente(' karcher', ['KARCHER']), 'KARCHER');
  assert.equal(resolverCliente('nova empresa', ['KARCHER']), 'NOVA EMPRESA');
});
