import { useState, useCallback } from 'react';

export type GalpaoOption = 'G2 - Piloto' | 'G1' | 'G3' | 'G4';
export type UserPerfil = 'Master' | 'Supervisor' | 'Operador' | 'Auditoria';

export interface UserAccount {
  id: string;
  nome: string;
  usuario: string;
  senha: string;
  perfil: UserPerfil;
  ativo: boolean;
}

export interface AuthSession {
  id: string;
  nome: string;
  usuario: string;
  perfil: UserPerfil;
  galpao: GalpaoOption;
  loggedInAt: string;
}

const SESSION_KEY = 'crivellaro_hh_session_v2';
const USERS_KEY = 'crivellaro_hh_users_v2';

const DEFAULT_USERS: UserAccount[] = [
  {
    id: 'usr-master',
    nome: 'Renan Santos (Master)',
    usuario: 'master',
    senha: '123',
    perfil: 'Master',
    ativo: true,
  },
  {
    id: 'usr-sup',
    nome: 'Supervisor Pátio',
    usuario: 'supervisor',
    senha: '123',
    perfil: 'Supervisor',
    ativo: true,
  },
  {
    id: 'usr-op',
    nome: 'Operador Padrão',
    usuario: 'operador',
    senha: '123',
    perfil: 'Operador',
    ativo: true,
  },
];

function loadUsers(): UserAccount[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) {
      localStorage.setItem(USERS_KEY, JSON.stringify(DEFAULT_USERS));
      return DEFAULT_USERS;
    }
    const parsed = JSON.parse(raw) as UserAccount[];
    return parsed.length > 0 ? parsed : DEFAULT_USERS;
  } catch {
    return DEFAULT_USERS;
  }
}

export function useAuthSession() {
  const [users, setUsers] = useState<UserAccount[]>(loadUsers);
  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  });

  const saveUsers = useCallback((nextUsers: UserAccount[]) => {
    localStorage.setItem(USERS_KEY, JSON.stringify(nextUsers));
    setUsers(nextUsers);
  }, []);

  const login = useCallback(
    (usuario: string, senha: string, galpao: GalpaoOption): { ok: boolean; error?: string } => {
      const cleanUser = usuario.trim().toLowerCase();
      const found = users.find((u) => u.usuario.toLowerCase() === cleanUser);

      if (!found) {
        return { ok: false, error: 'Usuário não encontrado.' };
      }
      if (!found.ativo) {
        return { ok: false, error: 'Usuário inativo. Contate o Master.' };
      }
      if (found.senha !== senha) {
        return { ok: false, error: 'Senha incorreta.' };
      }

      const next: AuthSession = {
        id: found.id,
        nome: found.nome,
        usuario: found.usuario,
        perfil: found.perfil,
        galpao,
        loggedInAt: new Date().toISOString(),
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      setSession(next);
      return { ok: true };
    },
    [users]
  );

  const updateGalpao = useCallback((galpao: GalpaoOption) => {
    setSession((prev) => {
      if (!prev) return prev;
      const next = { ...prev, galpao };
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
  }, []);

  const upsertUser = useCallback(
    (account: Omit<UserAccount, 'id'> & { id?: string }) => {
      if (account.id) {
        const next = users.map((u) => (u.id === account.id ? { ...u, ...account, id: u.id } : u));
        saveUsers(next);
        if (session?.id === account.id) {
          const updatedSession: AuthSession = {
            ...session,
            nome: account.nome,
            usuario: account.usuario,
            perfil: account.perfil,
          };
          localStorage.setItem(SESSION_KEY, JSON.stringify(updatedSession));
          setSession(updatedSession);
        }
      } else {
        const newAccount: UserAccount = {
          ...account,
          id: `usr-${Date.now()}`,
        };
        saveUsers([...users, newAccount]);
      }
    },
    [users, saveUsers, session]
  );

  return { session, users, login, updateGalpao, logout, upsertUser };
}
