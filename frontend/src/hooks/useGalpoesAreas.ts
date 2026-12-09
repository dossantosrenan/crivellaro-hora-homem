import { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';

/**
 * Lista de galpões / áreas — guardada no banco, igual para todos os aparelhos.
 * (Antes cada celular guardava a sua: um galpão criado num aparelho não aparecia nos outros.)
 *
 * A cópia local serve só para abrir rápido e para quando o sistema está fora do ar.
 */
const GALPOES_KEY = 'crivellaro_hh_galpoes_v1';
const DEFAULT_GALPOES = ['G1', 'G2', 'G3', 'G4'];
const ROTA = '/operations/cadastros-rapidos/galpoes';

interface GalpaoCadastro { id: string; nome: string }

function lerCopiaLocal(): string[] {
  try {
    const raw = localStorage.getItem(GALPOES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as string[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(g => (g === 'G2 - Piloto' ? 'G2' : g));
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_GALPOES;
}

const mesmoNome = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function useGalpoesAreas() {
  const [galpoes, setGalpoes] = useState<string[]>(lerCopiaLocal);

  useEffect(() => {
    let ativo = true;
    (async () => {
      let lista = await api.get<GalpaoCadastro[]>(ROTA);
      // Galpões criados neste aparelho antes da lista ir para o banco: sobem uma vez só.
      const soNoAparelho = lerCopiaLocal().filter(g => !lista.some(c => mesmoNome(c.nome, g)));
      if (soNoAparelho.length) {
        for (const nome of soNoAparelho) await api.post(ROTA, { nome }).catch(() => undefined);
        lista = await api.get<GalpaoCadastro[]>(ROTA);
      }
      if (ativo && lista.length) setGalpoes(lista.map(c => c.nome));
    })().catch(() => undefined); // sem conexão: fica a cópia local
    return () => { ativo = false; };
  }, []);

  useEffect(() => {
    localStorage.setItem(GALPOES_KEY, JSON.stringify(galpoes));
  }, [galpoes]);

  const addGalpaoArea = useCallback(async (nome: string): Promise<string | null> => {
    const clean = nome.replace(/\s+/g, ' ').trim();
    if (!clean) return null;
    try {
      const criado = await api.post<GalpaoCadastro>(ROTA, { nome: clean });
      setGalpoes(prev => (prev.some(g => mesmoNome(g, criado.nome)) ? prev : [...prev, criado.nome]));
      return criado.nome;
    } catch (erro) {
      window.alert(erro instanceof Error ? erro.message : 'Não foi possível salvar o galpão. Tente de novo.');
      return null;
    }
  }, []);

  return { galpoes, addGalpaoArea };
}
