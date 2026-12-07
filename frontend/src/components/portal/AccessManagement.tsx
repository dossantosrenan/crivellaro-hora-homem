import React, { useState } from 'react';
import { UserPlus, Edit3, Check, X, Shield, Trash2 } from 'lucide-react';
import { UserAccount, UserPerfil } from '../../hooks/useAuthSession';
import { DESCRICAO_PERFIL, ehPerfilCampo } from '../../features/acessos/permissoes';
import { CampoSenha } from './CampoSenha';

interface AccessManagementProps {
  users: UserAccount[];
  onSaveUser: (account: Omit<UserAccount, 'id'> & { id?: string; senha?: string }) => Promise<void>;
  /** Opcional: exclusão de acesso (somente Master). */
  onDeleteUser?: (id: string) => Promise<void>;
  /** Id do usuário logado — ele não pode excluir a si mesmo. */
  currentUserId?: string;
}

const PERFIS: UserPerfil[] = ['Operador', 'Supervisor', 'Gerente', 'Auditoria', 'Master'];

export const AccessManagement: React.FC<AccessManagementProps> = ({ users, onSaveUser, onDeleteUser, currentUserId }) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    if (!onDeleteUser) return;
    setDeletingId(id);
    try {
      await onDeleteUser(id);
      if (editingId === id) setEditingId(null);
      setError('');
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Não foi possível excluir o usuário.');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const [editingId, setEditingId] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [perfil, setPerfil] = useState<UserPerfil>('Operador');
  const [ativo, setAtivo] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState('');

  const startEdit = (u: UserAccount) => {
    setShowNew(false);
    setEditingId(u.id);
    setNome(u.nome);
    setUsuario(u.usuario);
    setSenha('');
    setPerfil(u.perfil);
    setAtivo(u.ativo);
  };

  const startNew = () => {
    setEditingId(null);
    setShowNew(true);
    setNome('');
    setUsuario('');
    setSenha('');
    setPerfil('Operador');
    setAtivo(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim() || !usuario.trim()) return;
    const minimoSenha = ehPerfilCampo(perfil) ? 6 : 12;
    if ((!editingId || senha) && senha.trim().length < minimoSenha) {
      setError(`A senha deve ter pelo menos ${minimoSenha} caracteres.`);
      return;
    }
    try {
      await onSaveUser({
        id: editingId ?? undefined,
        nome: nome.trim(),
        usuario: usuario.trim(),
        ...(senha.trim() ? { senha: senha.trim() } : {}),
        perfil,
        ativo,
      });
      setEditingId(null);
      setShowNew(false);
      setSenha('');
      setError('');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar o usuário.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0B3B2D] flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#059669]" />
            Gestão de Acessos (Master)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Crie usuários, edite nomes, altere senhas e gerencie perfis de acesso.
          </p>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold transition-colors"
        >
          <UserPlus className="w-4 h-4" />
          Novo Usuário
        </button>
      </div>

      {(showNew || editingId) && (
        <form onSubmit={handleSave} className="bg-white rounded-2xl border border-emerald-200 p-6 space-y-4">
          <div className="text-sm font-bold text-[#0B3B2D]">
            {editingId ? 'Editar Usuário' : 'Cadastrar Novo Usuário'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Nome Completo</label>
              <input
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Usuário / Login</label>
              <input
                type="text"
                value={usuario}
                onChange={(e) => setUsuario(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Senha</label>
              <CampoSenha
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
                required={!editingId}
                minLength={editingId ? 0 : ehPerfilCampo(perfil) ? 6 : 12}
                autoComplete="new-password"
                placeholder={editingId ? 'Vazio mantém a senha atual' : ehPerfilCampo(perfil) ? 'Mínimo de 6 caracteres' : 'Mínimo de 12 caracteres'}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Perfil</label>
              <select
                value={perfil}
                onChange={(e) => setPerfil(e.target.value as UserPerfil)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
              >
                {PERFIS.map((p) => (
                  <option key={p} value={p}>
                    {p === 'Supervisor' ? 'Supervisor / Líder' : p}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">{DESCRICAO_PERFIL[perfil]}</p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Status</label>
              <select
                value={ativo ? 'ATIVO' : 'INATIVO'}
                onChange={(e) => setAtivo(e.target.value === 'ATIVO')}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
              >
                <option value="ATIVO">Ativo</option>
                <option value="INATIVO">Inativo</option>
              </select>
            </div>
          </div>
          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setShowNew(false);
              }}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              <X className="w-4 h-4" /> Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold"
            >
              <Check className="w-4 h-4" /> Salvar
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {error && !(showNew || editingId) && (
          <p className="m-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Usuário</th>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-bold text-[#0B3B2D]">{u.nome}</td>
                  <td className="px-4 py-3 font-mono text-slate-600">{u.usuario}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold">
                      {u.perfil}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold ${
                        u.ativo ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {u.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-900 font-semibold"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Editar
                      </button>
                      {onDeleteUser && u.id !== currentUserId && (
                        confirmDeleteId === u.id ? (
                          <>
                            <span className="text-[11px] font-semibold text-red-700">Excluir {u.usuario}?</span>
                            <button
                              type="button"
                              disabled={deletingId === u.id}
                              onClick={() => handleDelete(u.id)}
                              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold disabled:opacity-50"
                            >
                              {deletingId === u.id ? 'Excluindo...' : 'Sim, excluir'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold"
                            >
                              Não
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(u.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Excluir
                          </button>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
