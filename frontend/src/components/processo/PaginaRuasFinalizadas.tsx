import React, { useState, useMemo } from 'react';
import { ruaFinalizacaoService, RuaFinalizadaRecord } from '../../services/ruaFinalizacaoService';
import { GalpaoID } from '../../types/fechamentoRua';

interface PaginaRuasFinalizadasProps {
  isMaster: boolean; // Conectado à prop do usuário logado (ex: master)
}

export const PaginaRuasFinalizadas: React.FC<PaginaRuasFinalizadasProps> = ({ isMaster }) => {
  const [registros, setRegistros] = useState<RuaFinalizadaRecord[]>(() =>
    ruaFinalizacaoService.listarTodas()
  );
  const [filtroGalpao, setFiltroGalpao] = useState<'TODOS' | GalpaoID>('TODOS');
  const [editandoItem, setEditandoItem] = useState<RuaFinalizadaRecord | null>(null);

  // Estados do formulário de edição Master (sem horas)
  const [editRua, setEditRua] = useState('');
  const [editCacamba, setEditCacamba] = useState('');
  const [editCliente, setEditCliente] = useState('');
  const [editPeso, setEditPeso] = useState<number>(0);
  const [editNomes, setEditNomes] = useState<{ id: string; novoNome: string }[]>([]);

  const registrosFiltrados = useMemo(() => {
    if (filtroGalpao === 'TODOS') return registros;
    return registros.filter((r) => r.galpao === filtroGalpao);
  }, [registros, filtroGalpao]);

  // Métricas de produtividade por galpão
  const resumoProdutividade = useMemo(() => {
    const totalKg = registrosFiltrados.reduce((acc, r) => acc + r.pesoTotalKg, 0);
    const totalMin = registrosFiltrados.reduce((acc, r) => acc + r.totalHHMinutos, 0);
    const totalHoras = totalMin / 60;
    const kgPorHora = totalHoras > 0 ? totalKg / totalHoras : 0;
    return {
      qtdRuas: registrosFiltrados.length,
      totalKg,
      totalHoras,
      kgPorHora,
    };
  }, [registrosFiltrados]);

  const abrirEdicaoMaster = (item: RuaFinalizadaRecord) => {
    setEditandoItem(item);
    setEditRua(item.ruaCodigo);
    setEditCacamba(item.cacamba);
    setEditCliente(item.cliente);
    setEditPeso(item.pesoTotalKg);
    setEditNomes(item.colaboradores.map((c) => ({ id: c.id, novoNome: c.nome })));
  };

  const salvarEdicaoMaster = () => {
    if (!editandoItem) return;
    const novaLista = ruaFinalizacaoService.editarDadosCadastraisMaster(
      editandoItem.id,
      isMaster,
      {
        ruaCodigo: editRua,
        cacamba: editCacamba,
        cliente: editCliente,
        pesoTotalKg: editPeso,
        nomesColaboradores: editNomes,
      }
    );
    setRegistros(novaLista);
    setEditandoItem(null);
  };

  return (
    <div className="p-6 bg-slate-950 text-white min-h-screen">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-emerald-400">
            Histórico de Ruas Finalizadas & Produtividade por Galpão
          </h1>
          <p className="text-xs text-slate-400">
            Base auditada de processos encerrados • Horas bloqueadas contra alteração manual
          </p>
        </div>

        {/* Filtro de Galpão */}
        <div className="flex gap-2 bg-slate-900 p-1.5 rounded-xl border border-slate-800">
          {(['TODOS', 'G1', 'G2', 'G3', 'G4'] as const).map((g) => (
            <button
              key={g}
              onClick={() => setFiltroGalpao(g)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                filtroGalpao === g
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {g === 'TODOS' ? 'Todos Galpões' : `Galpão ${g}`}
            </button>
          ))}
        </div>
      </div>

      {/* Cards de Produtividade do Galpão Selecionado */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs text-slate-400 font-bold uppercase">Ruas Finalizadas</span>
          <p className="text-2xl font-black text-emerald-400 mt-1">{resumoProdutividade.qtdRuas}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs text-slate-400 font-bold uppercase">Peso Produzido</span>
          <p className="text-2xl font-black text-white mt-1">
            {resumoProdutividade.totalKg.toLocaleString('pt-BR')} kg
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs text-slate-400 font-bold uppercase">Total Horas-Homem</span>
          <p className="text-2xl font-black text-amber-400 mt-1">
            {resumoProdutividade.totalHoras.toFixed(1)} h
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
          <span className="text-xs text-slate-400 font-bold uppercase">Produtividade Média</span>
          <p className="text-2xl font-black text-cyan-400 mt-1">
            {resumoProdutividade.kgPorHora.toFixed(1)} kg/h
          </p>
        </div>
      </div>

      {/* Lista de Ruas Finalizadas */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-800 text-xs uppercase text-slate-300">
            <tr>
              <th className="p-3.5">Galpão / Rua</th>
              <th className="p-3.5">Processo / Caçamba</th>
              <th className="p-3.5">Cliente</th>
              <th className="p-3.5">Peso (kg)</th>
              <th className="p-3.5">HH Total (Travado)</th>
              <th className="p-3.5">Equipe Alocada</th>
              {isMaster && <th className="p-3.5 text-right">Autonomia Master</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {registrosFiltrados.map((item) => (
              <tr key={item.id} className="hover:bg-slate-800/50">
                <td className="p-3.5">
                  <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 text-xs font-bold mr-2">
                    {item.galpao}
                  </span>
                  <span className="font-bold">Rua {item.ruaCodigo}</span>
                </td>
                <td className="p-3.5">
                  <div className="font-semibold">#{item.processoId}</div>
                  <div className="text-xs text-slate-400">Caçamba {item.cacamba}</div>
                </td>
                <td className="p-3.5 font-medium">{item.cliente}</td>
                <td className="p-3.5 font-bold text-emerald-400">
                  {item.pesoTotalKg.toLocaleString('pt-BR')} kg
                </td>
                <td className="p-3.5 text-amber-300 font-mono text-xs">
                  🔒 {(item.totalHHMinutos / 60).toFixed(2)}h
                </td>
                <td className="p-3.5 text-xs text-slate-300">
                  {item.colaboradores.map((c) => `${c.nome} (${c.horasFormatadas})`).join(', ')}
                </td>
                {isMaster && (
                  <td className="p-3.5 text-right">
                    <button
                      onClick={() => abrirEdicaoMaster(item)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-amber-300"
                    >
                      ✏️ Editar Cadastro
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {registrosFiltrados.length === 0 && (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-500">
                  Nenhuma rua finalizada registrada para este filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Modal de Edição Restrita do Master (Horas Bloqueadas) */}
      {editandoItem && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6">
            <h3 className="text-lg font-bold text-amber-400 mb-1">
              Edição Master — Processo #{editandoItem.processoId}
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Você pode corrigir rua, caçamba, cliente, peso e nomes dos colaboradores. As horas
              apontadas permanecem bloqueadas para integridade da auditoria.
            </p>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Rua</label>
                <input
                  value={editRua}
                  onChange={(e) => setEditRua(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Caçamba</label>
                <input
                  value={editCacamba}
                  onChange={(e) => setEditCacamba(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Cliente</label>
                <input
                  value={editCliente}
                  onChange={(e) => setEditCliente(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Peso Total (kg)</label>
                <input
                  type="number"
                  value={editPeso}
                  onChange={(e) => setEditPeso(Number(e.target.value))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-xs text-slate-400 mb-2">
                Corrigir Nomes dos Colaboradores (Horas 🔒 Bloqueadas)
              </label>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {editandoItem.colaboradores.map((col, idx) => (
                  <div key={col.id} className="flex items-center gap-2">
                    <input
                      value={editNomes[idx]?.novoNome ?? col.nome}
                      onChange={(e) => {
                        const copia = [...editNomes];
                        copia[idx] = { id: col.id, novoNome: e.target.value };
                        setEditNomes(copia);
                      }}
                      className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                    />
                    <span className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs font-mono text-amber-400">
                      🔒 {col.horasFormatadas}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setEditandoItem(null)}
                className="px-4 py-2 rounded-lg bg-slate-700 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                onClick={salvarEdicaoMaster}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold"
              >
                Salvar Correções
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
