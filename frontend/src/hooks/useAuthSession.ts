import { useState, useCallback, useEffect } from 'react';
import { api } from '../api/client';

export type GalpaoOption = string;
export type UserPerfil = 'Master' | 'Gerente' | 'Supervisor' | 'Operador' | 'Auditoria';

export interface UserAccount {
  id: string;
  nome: string;
  usuario: string;
  perfil: UserPerfil;
  ativo: boolean;
}

export interface AuthSession extends UserAccount {
  galpao: GalpaoOption;
  loggedInAt: string;
}

type UserInput = Omit<UserAccount, 'id'> & { id?: string; senha?: string };
const GALPAO_KEY = 'crivellaro_hh_active_galpao_v1';

/** "G2 - Piloto" (nome antigo) → "G2". Guarda só G1–G4 / áreas, sem o rótulo "Piloto". */
const limparGalpao = (g: string): GalpaoOption => (g === 'G2 - Piloto' ? 'G2' : g);

function getStoredGalpao(): GalpaoOption {
  return limparGalpao(localStorage.getItem(GALPAO_KEY) ?? 'G2');
}

export function useAuthSession() {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUsers = useCallback(async () => {
    const accounts = await api.get<UserAccount[]>('/auth/users');
    setUsers(accounts);
  }, []);

  useEffect(() => {
    let active = true;
    api.get<{ user: UserAccount }>('/auth/session')
      .then(async ({ user }) => {
        if (!active) return;
        setSession({ ...user, galpao: getStoredGalpao(), loggedInAt: new Date().toISOString() });
        if (user.perfil === 'Master') await refreshUsers();
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshUsers]);

  const login = useCallback(
    async (usuario: string, senha: string, galpao: GalpaoOption): Promise<{ ok: boolean; error?: string }> => {
      try {
        const { user } = await api.post<{ user: UserAccount }>('/auth/login', { usuario, senha });
        galpao = limparGalpao(galpao);
        localStorage.setItem(GALPAO_KEY, galpao);
        setSession({ ...user, galpao, loggedInAt: new Date().toISOString() });
        if (user.perfil === 'Master') await refreshUsers();
        return { ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha ao autenticar.';
        return {
          ok: false,
          error: message === 'Failed to fetch'
            ? 'Não foi possível conectar à API. O serviço público e o PostgreSQL precisam estar ativos.'
            : message,
        };
      }
    },
    [refreshUsers]
  );

  const updateGalpao = useCallback((escolhido: GalpaoOption) => {
    const galpao = limparGalpao(escolhido);
    localStorage.setItem(GALPAO_KEY, galpao);
    setSession(previous => previous ? { ...previous, galpao } : previous);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post<void>('/auth/logout', {});
    } finally {
      setSession(null);
      setUsers([]);
    }
  }, []);

  const upsertUser = useCallback(async (account: UserInput) => {
    const { id, ...data } = account;
    if (id) await api.put<UserAccount>(`/auth/users/${encodeURIComponent(id)}`, data);
    else await api.post<UserAccount>('/auth/users', data);
    await refreshUsers();
  }, [refreshUsers]);

  const deleteUser = useCallback(async (id: string) => {
    await api.del(`/auth/users/${encodeURIComponent(id)}`);
    await refreshUsers();
  }, [refreshUsers]);

  return { session, users, loading, login, updateGalpao, logout, upsertUser, deleteUser };
}