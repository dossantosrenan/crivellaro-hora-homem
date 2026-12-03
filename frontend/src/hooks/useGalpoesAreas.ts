import { useState, useEffect, useCallback } from 'react';

const GALPOES_KEY = 'crivellaro_hh_galpoes_v1';
const DEFAULT_GALPOES = ['G1', 'G2', 'G3', 'G4'];

export function useGalpoesAreas() {
  const [galpoes, setGalpoes] = useState<string[]>(() => {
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
  });

  useEffect(() => {
    localStorage.setItem(GALPOES_KEY, JSON.stringify(galpoes));
  }, [galpoes]);

  const addGalpaoArea = useCallback((nome: string) => {
    const clean = nome.trim();
    if (!clean) return;
    setGalpoes(prev => (prev.includes(clean) ? prev : [...prev, clean]));
  }, []);

  return { galpoes, addGalpaoArea };
}
