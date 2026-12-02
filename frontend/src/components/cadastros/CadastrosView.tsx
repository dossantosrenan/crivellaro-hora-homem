import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Edit2, MapPin, Wrench, Users, ListChecks } from 'lucide-react';
import { api } from '../../api/client';
import { Atividade, Colaborador, Maquina, Rua } from '../../types';

type SubTab = 'ruas' | 'maquinas' | 'colaboradores' | 'atividades';

export const CadastrosView: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('ruas');
  const [ruas, setRuas] = useState<Rua[]>([]);
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [atividades, setAtividades] = useState<Atividade[]>([]);

  // Form states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [f1, setF1] = useState('');
  const [f2, setF2] = useState('');
  const [f3, setF3] = useState('');
  const [f4, setF4] = useState('MANHA');

  const carregar = useCallback(async () => {
    const [r, m, c, a] = await Promise.all([
      api.get<Rua[]>('/ruas'),
      api.get<Maquina[]>('/maquinas'),
      api.get<Colaborador[]>('/colaboradores'),
      api.get<Atividade[]>('/atividades'),
    ]);
    setRuas(r);
    setMaquinas(m);
    setColaboradores(c);
    setAtividades(a);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const resetForm = () => {
    setEditingId(null);
    setF1('');
    setF2('');
    setF3('');
    setF4(subTab === 'colaboradores' ? 'MANHA' : subTab === 'atividades' ? 'KG' : '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const endpoint = `/${subTab}`;
    let payload: Record<string, unknown> = {};

    if (subTab === 'ruas') {
      payload = { codigo: f1, nome: f2, setor: f3 };
    } else if (subTab === 'maquinas') {
      payload = { codigo: f1, nome: f2, tipo: f3 };
    } else if (subTab === 'colaboradores') {
      payload = { matricula: f1, nome: f2, cargo: f3, turno: f4 || 'MANHA' };
    } else {
      payload = {
        codigo: f1,
        nome: f2,
        unidadeMedida: f4 || 'KG',
        metaPorHH: Number(f3) || 100,
      };
    }

    if (editingId) {
      await api.put(`${endpoint}/${editingId}`, payload);
    } else {
      await api.post(endpoint, payload);
    }
    resetForm();
    await carregar();
  };

  const handleDelete = async (id: string) => {
    await api.del(`/${subTab}/${id}`);
    await carregar();
  };

  const tabs: Array<{ id: SubTab; label: string; icon: React.ReactNode }> = [
    { id: 'ruas', label: `Ruas (${ruas.length})`, icon: <MapPin className="w-4 h-4" /> },
    { id: 'maquinas', label: `Máquinas (${maquinas.length})`, icon: <Wrench className="w-4 h-4" /> },
    { id: 'colaboradores', label: `Colaboradores (${colaboradores.length})`, icon: <Users className="w-4 h-4" /> },
    { id: 'atividades', label: `Atividades (${atividades.length})`, icon: <ListChecks className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSubTab(t.id);
              setEditingId(null);
              setF1('');
              setF2('');
              setF3('');
              setF4(t.id === 'colaboradores' ? 'MANHA' : t.id === 'atividades' ? 'KG' : '');
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              subTab === t.id
                ? 'bg-[#153254] text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Formulário */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit"
        >
          <h3 className="font-bold text-[#153254] flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#10B981]" />
            {editingId ? 'Editar Registro' : 'Novo Registro'}
          </h3>

          <input
            type="text"
            required
            value={f1}
            onChange={(e) => setF1(e.target.value)}
            placeholder={
              subTab === 'colaboradores' ? 'Matrícula (ex: CRV-1035)' : 'Código (ex: 2.11)'
            }
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
          />
          <input
            type="text"
            required
            value={f2}
            onChange={(e) => setF2(e.target.value)}
            placeholder="Nome completo / Descrição"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
          />
          <input
            type={subTab === 'atividades' ? 'number' : 'text'}
            required
            value={f3}
            onChange={(e) => setF3(e.target.value)}
            placeholder={
              subTab === 'ruas'
                ? 'Setor (ex: Triagem)'
                : subTab === 'maquinas'
                ? 'Tipo (ex: Prensa)'
                : subTab === 'colaboradores'
                ? 'Cargo'
                : 'Meta SLA por HH (ex: 200)'
            }
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
          />

          {subTab === 'colaboradores' && (
            <select
              value={f4}
              onChange={(e) => setF4(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            >
              <option value="MANHA">Turno Manhã</option>
              <option value="TARDE">Turno Tarde</option>
              <option value="NOITE">Turno Noite</option>
            </select>
          )}

          {subTab === 'atividades' && (
            <select
              value={f4}
              onChange={(e) => setF4(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            >
              <option value="KG">Quilogramas (KG)</option>
              <option value="UNID">Unidades (UNID)</option>
            </select>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              className="flex-1 py-2.5 bg-[#10B981] text-white font-bold text-sm rounded-xl hover:bg-emerald-600"
            >
              {editingId ? 'Salvar Alterações' : 'Cadastrar'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-2 text-sm text-slate-500 hover:bg-slate-100 rounded-xl"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>

        {/* Tabela */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Código / Matrícula</th>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">Detalhe</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subTab === 'ruas' &&
                  ruas.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-[#153254]">{r.codigo}</td>
                      <td className="px-4 py-3">{r.nome}</td>
                      <td className="px-4 py-3 text-slate-500">{r.setor}</td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          onClick={() => {
                            setEditingId(r.id);
                            setF1(r.codigo);
                            setF2(r.nome);
                            setF3(r.setor);
                          }}
                          className="text-slate-400 hover:text-[#153254]"
                        >
                          <Edit2 className="w-4 h-4 inline" />
                        </button>
                        <button
                          onClick={() => handleDelete(r.id)}
                          className="text-slate-400 hover:text-[#EF4444]"
                          title="Soft-Delete"
                        >
                          <Trash2 className="w-4 h-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}

                {subTab === 'maquinas' &&
                  maquinas.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-[#153254]">{m.codigo}</td>
                      <td className="px-4 py-3">{m.nome}</td>
                      <td className="px-4 py-3 text-slate-500">{m.tipo}</td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          onClick={() => {
                            setEditingId(m.id);
                            setF1(m.codigo);
                            setF2(m.nome);
                            setF3(m.tipo);
                          }}
                          className="text-slate-400 hover:text-[#153254]"
                        >
                          <Edit2 className="w-4 h-4 inline" />
                        </button>
                        <button
                          onClick={() => handleDelete(m.id)}
                          className="text-slate-400 hover:text-[#EF4444]"
                        >
                          <Trash2 className="w-4 h-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}

                {subTab === 'colaboradores' &&
                  colaboradores.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-[#153254]">{c.matricula}</td>
                      <td className="px-4 py-3">{c.nome}</td>
                      <td className="px-4 py-3 text-slate-500">
                        {c.cargo} • {c.turno}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          onClick={() => {
                            setEditingId(c.id);
                            setF1(c.matricula);
                            setF2(c.nome);
                            setF3(c.cargo);
                            setF4(c.turno);
                          }}
                          className="text-slate-400 hover:text-[#153254]"
                        >
                          <Edit2 className="w-4 h-4 inline" />
                        </button>
                        <button
                          onClick={() => handleDelete(c.id)}
                          className="text-slate-400 hover:text-[#EF4444]"
                        >
                          <Trash2 className="w-4 h-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}

                {subTab === 'atividades' &&
                  atividades.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-[#153254]">{a.codigo}</td>
                      <td className="px-4 py-3">{a.nome}</td>
                      <td className="px-4 py-3 text-slate-500">
                        Meta: {a.metaPorHH} {a.unidadeMedida}/HH
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          onClick={() => {
                            setEditingId(a.id);
                            setF1(a.codigo);
                            setF2(a.nome);
                            setF3(String(a.metaPorHH));
                            setF4(a.unidadeMedida);
                          }}
                          className="text-slate-400 hover:text-[#153254]"
                        >
                          <Edit2 className="w-4 h-4 inline" />
                        </button>
                        <button
                          onClick={() => handleDelete(a.id)}
                          className="text-slate-400 hover:text-[#EF4444]"
                        >
                          <Trash2 className="w-4 h-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
