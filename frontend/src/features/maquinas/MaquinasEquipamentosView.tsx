import React, { useState } from 'react';
import { Wrench, Plus, UserPlus, Truck, CheckCircle2 } from 'lucide-react';
import {
  useMaquinasGalpao,
  MaquinaStatus,
  FuncaoEspecial,
} from './useMaquinasGalpao';
import { RUAS_PRODUCAO } from '../../services/sessionAllocationEngine';
import { LISTA_COLABORADORES_ID } from '../colaboradores/ColaboradoresSugestoes';

interface MaquinasEquipamentosViewProps {
  galpaoAtivo: string;
}

export const MaquinasEquipamentosView: React.FC<MaquinasEquipamentosViewProps> = ({
  galpaoAtivo,
}) => {
  const {
    maquinasDoGalpao,
    apontamentosDoGalpao,
    addMaquina,
    updateMaquinaStatus,
    vincularOperadorMaquina,
    iniciarApontamentoEspecial,
    finalizarApontamentoEspecial,
  } = useMaquinasGalpao(galpaoAtivo);

  const [nomeMaq, setNomeMaq] = useState('');
  const [tipoMaq, setTipoMaq] = useState('Prensa');
  const [statusMaq, setStatusMaq] = useState<MaquinaStatus>('Disponível');
  const [operadorInputs, setOperadorInputs] = useState<Record<string, string>>({});

  // Empilhadeirista / Tratorista state
  const [funcao, setFuncao] = useState<FuncaoEspecial>('Empilhadeirista');
  const [operadorEsp, setOperadorEsp] = useState('');
  const [alocacaoEsp, setAlocacaoEsp] = useState('Apoio Geral');

  const handleAddMaquina = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeMaq.trim()) return;
    addMaquina(nomeMaq, tipoMaq, statusMaq);
    setNomeMaq('');
  };

  const handleIniciarEspecial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!operadorEsp.trim()) return;
    iniciarApontamentoEspecial(funcao, operadorEsp, alocacaoEsp);
    setOperadorEsp('');
  };

  return (
    <div className="space-y-6">
      {/* 1. Gestão de Máquinas por Galpão */}
      <div className="bg-slate-900/90 border border-emerald-500/25 rounded-2xl p-5 space-y-5 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Wrench className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-black text-white">
              Máquinas e Equipamentos — Galpão {galpaoAtivo}
            </h2>
          </div>
          <span className="text-xs font-bold text-emerald-300">
            {maquinasDoGalpao.length} máquina(s) cadastrada(s)
          </span>
        </div>

        {/* Add Machine Form */}
        <form onSubmit={handleAddMaquina} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            value={nomeMaq}
            onChange={e => setNomeMaq(e.target.value)}
            placeholder="Nome (ex: Prensa 03)"
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
          />
          <select
            value={tipoMaq}
            onChange={e => setTipoMaq(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
          >
            <option value="Prensa">Prensa</option>
            <option value="Esteira">Esteira</option>
            <option value="Empilhadeira">Empilhadeira</option>
            <option value="Trator">Trator</option>
            <option value="Moinho">Moinho</option>
          </select>
          <select
            value={statusMaq}
            onChange={e => setStatusMaq(e.target.value as MaquinaStatus)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
          >
            <option value="Disponível">Disponível</option>
            <option value="Em Operação">Em Operação</option>
            <option value="Manutenção">Manutenção</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>Cadastrar Máquina</span>
          </button>
        </form>

        {/* Machines Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {maquinasDoGalpao.map(m => (
            <div
              key={m.id}
              className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-white">{m.nome}</h3>
                  <p className="text-xs text-slate-400">{m.tipo} • Galpão {m.galpao}</p>
                </div>
                <select
                  value={m.status}
                  onChange={e => updateMaquinaStatus(m.id, e.target.value as MaquinaStatus)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-emerald-300"
                >
                  <option value="Disponível">Disponível</option>
                  <option value="Em Operação">Em Operação</option>
                  <option value="Manutenção">Manutenção</option>
                </select>
              </div>

              {/* Operadores ("Rapazes da Prensa") */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase text-slate-400">
                  Operadores Alocados ({m.operadores.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {m.operadores.map(op => (
                    <span
                      key={op}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold text-emerald-200"
                    >
                      {op}
                    </span>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={operadorInputs[m.id] || ''}
                    onChange={e =>
                      setOperadorInputs(prev => ({ ...prev, [m.id]: e.target.value }))
                    }
                    placeholder="Vincular operador..."
                    className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      vincularOperadorMaquina(m.id, operadorInputs[m.id] || '');
                      setOperadorInputs(prev => ({ ...prev, [m.id]: '' }));
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Vincular</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Empilhadeiristas & Tratoristas */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
          <Truck className="w-5 h-5 text-amber-400" />
          <h2 className="text-base font-black text-white">
            Apontamento de Empilhadeiristas & Tratoristas
          </h2>
        </div>

        <form onSubmit={handleIniciarEspecial} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <select
            value={funcao}
            onChange={e => {
              const f = e.target.value as FuncaoEspecial;
              setFuncao(f);
              setAlocacaoEsp(f === 'Tratorista' ? 'Pátio Externo' : 'Apoio Geral');
            }}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
          >
            <option value="Empilhadeirista">Empilhadeirista</option>
            <option value="Tratorista">Tratorista</option>
          </select>

          <input
            type="text"
            value={operadorEsp}
            onChange={e => setOperadorEsp(e.target.value)}
            placeholder="Nome do operador..."
            list={LISTA_COLABORADORES_ID}
            autoComplete="off"
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
          />

          <select
            value={alocacaoEsp}
            onChange={e => setAlocacaoEsp(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
          >
            <option value="Apoio Geral">Apoio Geral (Rateio Turno)</option>
            <option value="Pátio Externo">Pátio Externo (Mov. Caçambas)</option>
            {RUAS_PRODUCAO.map(r => (
              <option key={r} value={`Rua ${r}`}>
                Rua {r}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            <Plus className="w-4 h-4" />
            <span>Iniciar Jornada</span>
          </button>
        </form>

        <div className="space-y-2">
          {apontamentosDoGalpao.map(a => (
            <div
              key={a.id}
              className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-xs font-black text-white">
                  {a.operador_nome} • <span className="text-amber-300">{a.funcao}</span>
                </p>
                <p className="text-[11px] text-slate-400">
                  Alocação: {a.alocacao} • Início:{' '}
                  {new Date(a.inicio).toLocaleTimeString('pt-BR')}
                  {a.fim ? ` • Fim: ${new Date(a.fim).toLocaleTimeString('pt-BR')}` : ''}
                </p>
              </div>
              {a.status === 'ATIVO' ? (
                <button
                  type="button"
                  onClick={() => finalizarApontamentoEspecial(a.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Finalizar</span>
                </button>
              ) : (
                <span className="text-[11px] font-bold text-slate-400">Finalizado</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
