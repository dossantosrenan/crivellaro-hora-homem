/**
 * Materiais: lista padrão (materiaisMonte.ts) + materiais novos cadastrados pelo pessoal
 * (aba Cadastros ou ao lançar uma execução). Lidos de /api/operations/cadastros-rapidos/materiais.
 */
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { MATERIAIS_MONTE } from './materiaisMonte';

export interface MaterialCadastrado { id: string; nome: string; criadoPor: string; createdAt: string; }

const API = '/operations/cadastros-rapidos/materiais';
const EVENTO = 'crivellaro:materiais-atualizados';
let cache: Promise<MaterialCadastrado[]> | null = null;

function carregar(): Promise<MaterialCadastrado[]> {
  if (!cache) cache = api.get<MaterialCadastrado[]>(API).catch(() => { cache = null; return []; });
  return cache;
}

export function recarregarMateriais() {
  cache = null;
  window.dispatchEvent(new Event(EVENTO));
}

export function useMateriaisCadastrados(): MaterialCadastrado[] {
  const [lista, setLista] = useState<MaterialCadastrado[]>([]);
  useEffect(() => {
    let vivo = true;
    const ler = () => { carregar().then(l => vivo && setLista(l)); };
    ler();
    window.addEventListener(EVENTO, ler);
    return () => { vivo = false; window.removeEventListener(EVENTO, ler); };
  }, []);
  return lista;
}

export const normalizarMaterial = (s: string) => s.replace(/\s+/g, ' ').trim().toUpperCase();

/** Padrão (mais usados primeiro) + cadastrados, sem repetir. */
export function useTodosMateriais(): string[] {
  const cadastrados = useMateriaisCadastrados();
  return useMemo(() => {
    const vistos = new Set(MATERIAIS_MONTE.map(normalizarMaterial));
    const extras = cadastrados.map(m => m.nome).filter(n => !vistos.has(normalizarMaterial(n)));
    return [...MATERIAIS_MONTE, ...extras.sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [cadastrados]);
}
