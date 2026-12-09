/**
 * Clientes novos cadastrados pelo pessoal (aba "Clientes e colaboradores"),
 * somados à lista oficial do app. Lidos de /api/operations/cadastros-rapidos/clientes.
 */
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { CLIENTES_OFICIAIS } from '../../services/sessionAllocationEngine';
import { normalizarNomeCliente } from './clientes';

export interface ClienteCadastrado { id: string; nome: string; criadoPor: string; createdAt: string; }

const API = '/operations/cadastros-rapidos/clientes';
const EVENTO = 'crivellaro:clientes-atualizados';
let cache: Promise<ClienteCadastrado[]> | null = null;

function carregar(): Promise<ClienteCadastrado[]> {
  if (!cache) cache = api.get<ClienteCadastrado[]>(API).catch(() => { cache = null; return []; });
  return cache;
}

export function recarregarClientes() {
  cache = null;
  window.dispatchEvent(new Event(EVENTO));
}

export function useClientesCadastrados(): ClienteCadastrado[] {
  const [lista, setLista] = useState<ClienteCadastrado[]>([]);
  useEffect(() => {
    let vivo = true;
    const ler = () => { carregar().then(l => vivo && setLista(l)); };
    ler();
    window.addEventListener(EVENTO, ler);
    return () => { vivo = false; window.removeEventListener(EVENTO, ler); };
  }, []);
  return lista;
}

/** Oficiais + cadastrados, sem repetir, em ordem alfabética. */
export function useTodosClientes(): string[] {
  const cadastrados = useClientesCadastrados();
  return useMemo(() => {
    const vistos = new Map<string, string>();
    for (const c of [...CLIENTES_OFICIAIS, ...cadastrados.map(c => c.nome)]) {
      const n = normalizarNomeCliente(c);
      if (n && !vistos.has(n)) vistos.set(n, c);
    }
    return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [cadastrados]);
}
