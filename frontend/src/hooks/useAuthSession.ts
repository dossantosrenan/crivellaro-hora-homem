import { useState, useCallback } from 'react';

export type GalpaoOption = 'G2 - Piloto' | 'G1' | 'G3' | 'G4';

export interface AuthSession {
  usuario: string;
  perfil: 'Supervisor' | 'Operador' | 'Auditoria';
  galpao: GalpaoOption;
  loggedInAt: string;
}

const STORAGE_KEY = 'crivellaro_hh_session_v2';

export function useAuthSession() {
  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  });

  const login = useCallback((usuario: string, galpao: GalpaoOption, perfil: AuthSession['perfil'] = 'Supervisor') => {
    const next: AuthSession = {
      usuario: usuario.trim() || 'Operador Crivellaro',
      perfil,
      galpao,
      loggedInAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setSession(next);
  }, []);

  const updateGalpao = useCallback((galpao: GalpaoOption) => {
    setSession((prev) => {
      if (!prev) return prev;
      const next = { ...prev, galpao };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
  }, []);

  return { session, login, updateGalpao, logout };
}
