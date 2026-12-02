import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  UserX,
  Building2,
  Briefcase,
  Search,
  MapPin,
  Clock,
  Gauge,
  X,
  CheckCircle2,
  AlertTriangle,
  Eye,
} from 'lucide-react';
import { api } from '../../api/client';
import { Apontamento, Colaborador, Rua } from '../../types';

type TipoVinculo = 'CLT' | 'AGENCIA';

interface MetadataEstendida {
  vinculos: Record<string, TipoVinculo>;
  capacidadesRuas: Record<string, number>;
}

interface DrilldownData {
  colaborador: Colaborador & { vinculo: TipoVinculo };
  resumo: {
    totalHH: number;
    totalProducao: number;
    rendimento: number;
    esforco: number;
    totalApontamentos: number;
  };
  ruasAtuadas: Array<{
    codigo: string;
    nome: string;
    hhRateado: number;
    quantidade: number;
    count: number;
  }>;
  historico: Apontamento[];
}

export const GestaoAvancadaView: React.FC = () => {
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [ruas, setRuas] = useState<Rua[]>([]);
  const [meta, setMeta] = useState<MetadataEstendida>({
    vinculos: {},
    capacidadesRuas: {},
  });

  // Filtros cruzados de vínculo e status
  const [filtroVinculo, setFiltroVinculo] = useState<'TODOS' | TipoVinculo>('TODOS');
  const [filtroStatus, setFiltroStatus] = useState<'ATIVOS' | 'INATIVOS' | 'TODOS'>('ATIVOS');
  const [filtroRua, setFiltroRua] = useState<string>('TODAS');
  const [busca, setBusca] = useState('');

  // Drill-down
  const [drilldown, setDrilldown] = useState<DrilldownData | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const carregar = useCallback(async () => {
    const [c, r, m] = await Promise.all([
      api.get<Colaborador[]>('/colaboradores?incluirInativos=true'),
      api.get<Rua[]>('/ruas'),
      api.get<MetadataEstendida>('/avancado/metadata'),
    ]);
    setColaboradores(c);
    setRuas(r);
    setMeta(m);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const alterarVinculo = async (id: string, vinculo: TipoVinculo) => {
    try {
      await api.put(`/avancado/colaboradores/${id}/vinculo`, { vinculo });
      setMeta((prev) => ({
        ...prev,
        vinculos: { ...prev.vinculos, [id]: vinculo },
      }));
      setFeedback({ type: 'ok', msg: `Vínculo atualizado para ${vinculo}.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Erro ao atualizar vínculo',
      });
    }
  };

  const desligar = async (colab: Colaborador) => {
    if (
      !window.confirm(
        `Confirmar desligamento de ${colab.nome}? Alocações em andamento serão encerradas imediatamente e o histórico será preservado.`
      )
    ) {
      return;
    }
    try {
      const res = await api.post<{ alocacoesEncerradas: number }>(
        `/avancado/colaboradores/${colab.id}/desligar`,
        {}
      );
      setFeedback({
        type: 'ok',
        msg: `${colab.nome} desligado. ${res.alocacoesEncerradas} alocação(ões) encerrada(s).`,
      });
      await carregar();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Erro ao desligar colaborador',
      });
    }
  };

  const abrirDrilldown = async (id: string) => {
    try {
      const res = await api.get<DrilldownData>(
        `/avancado/colaboradores/${id}/drilldown`
      );
      setDrilldown(res);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Erro ao carregar drill-down',
      });
    }
  };

  const atualizarCapacidadeRua = async (ruaId: string, capacidadeMax: number) => {
    if (capacidadeMax < 1) return;
    await api.put(`/avancado/ruas/${ruaId}/capacidade`, { capacidadeMax });
    setMeta((prev) => ({
      ...prev,
      capacidadesRuas: { ...prev.capacidadesRuas, [ruaId]: capacidadeMax },
    }));
    setFeedback({ type: 'ok', msg: 'Capacidade máxima da rua atualizada.' });
  };

  const filtrados = useMemo(() => {
    return colaboradores.filter((c) => {
      const vinculo = meta.vinculos[c.id] ?? 'CLT';
      if (filtroVinculo !== 'TODOS' && vinculo !== filtroVinculo) return false;
      if (filtroStatus === 'ATIVOS' && !c.ativo) return false;
      if (filtroStatus === 'INATIVOS' && c.ativo) return false;
      if (
        busca &&
        !c.nome.toLowerCase().includes(busca.toLowerCase()) &&
        !c.matricula.toLowerCase().includes(busca.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [colaboradores, meta.vinculos, filtroVinculo, filtroStatus, busca]);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`flex items-center gap-2 p-3 rounded-xl text-sm font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Barra de Filtros Cruzados: Vínculo, Status e Ruas */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#153254] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#10B981]" />
            Gestão de Vínculos, Desligamento &amp; Capacidade
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar nome ou matrícula..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-xl"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 items-center text-xs">
          <span className="font-semibold text-slate-500 uppercase mr-1">Vínculo:</span>
          {(['TODOS', 'CLT', 'AGENCIA'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setFiltroVinculo(v)}
              className={`px-3 py-1.5 rounded-full font-semibold transition-colors ${
                filtroVinculo === v
                  ? 'bg-[#153254] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {v === 'TODOS' ? 'Todos' : v === 'CLT' ? 'CLT Direto' : 'Agência / Terceiro'}
            </button>
          ))}

          <span className="font-semibold text-slate-500 uppercase ml-3 mr-1">Status:</span>
          {(['ATIVOS', 'INATIVOS', 'TODOS'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setFiltroStatus(s)}
              className={`px-3 py-1.5 rounded-full font-semibold transition-colors ${
                filtroStatus === s
                  ? 'bg-[#10B981] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {s === 'ATIVOS' ? 'Ativos' : s === 'INATIVOS' ? 'Desligados' : 'Todos'}
            </button>
          ))}
        </div>

        {/* Pills interativas de Ruas */}
        <div className="flex flex-wrap gap-1.5 items-center text-xs pt-2 border-t border-slate-100">
          <span className="font-semibold text-slate-500 uppercase mr-1">Ruas:</span>
          <button
            onClick={() => setFiltroRua('TODAS')}
            className={`px-2.5 py-1 rounded-lg font-medium ${
              filtroRua === 'TODAS'
                ? 'bg-[#153254] text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            Todas
          </button>
          {ruas.map((r) => (
            <button
              key={r.id}
              onClick={() => setFiltroRua(r.id)}
              className={`px-2.5 py-1 rounded-lg font-medium ${
                filtroRua === r.id
                  ? 'bg-[#153254] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {r.codigo} (Máx: {meta.capacidadesRuas[r.id] ?? 6})
            </button>
          ))}
        </div>
      </div>

      {/* Tabela de Colaboradores com Vínculo, Drill-down e Desligamento */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Colaborador</th>
                <th className="px-4 py-3">Cargo / Turno</th>
                <th className="px-4 py-3">Vínculo</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtrados.map((c) => {
                const vinculo = meta.vinculos[c.id] ?? 'CLT';
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#0F172A]">{c.nome}</div>
                      <div className="text-[11px] text-slate-400">{c.matricula}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {c.cargo} • {c.turno}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={vinculo}
                        onChange={(e) =>
                          alterarVinculo(c.id, e.target.value as TipoVinculo)
                        }
                        disabled={!c.ativo}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                      >
                        <option value="CLT">CLT Crivellaro</option>
                        <option value="AGENCIA">Agência</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          c.ativo
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {c.ativo ? 'Ativo' : 'Desligado'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        onClick={() => abrirDrilldown(c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-[#153254] font-semibold hover:bg-slate-200"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Drill-down
                      </button>
                      {c.ativo && (
                        <button
                          onClick={() => desligar(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 text-[#EF4444] font-semibold hover:bg-red-100"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          Desligar
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Capacidade Máxima das Ruas */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-bold text-[#153254] mb-3 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#10B981]" />
          Capacidade Máxima de Operadores por Rua
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {ruas.map((r) => (
            <div
              key={r.id}
              className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col gap-1.5"
            >
              <div className="text-xs font-bold text-[#153254]">Rua {r.codigo}</div>
              <div className="text-[11px] text-slate-500 truncate">{r.setor}</div>
              <input
                type="number"
                min={1}
                max={50}
                defaultValue={meta.capacidadesRuas[r.id] ?? 6}
                onBlur={(e) =>
                  atualizarCapacidadeRua(r.id, Number(e.target.value) || 6)
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Modal Drill-down do Colaborador */}
      {drilldown && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#153254]">
                  {drilldown.colaborador.nome}
                </h3>
                <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                  <span>{drilldown.colaborador.matricula}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#153254]">
                    {drilldown.colaborador.vinculo === 'CLT' ? (
                      <Building2 className="w-3.5 h-3.5" />
                    ) : (
                      <Briefcase className="w-3.5 h-3.5" />
                    )}
                    {drilldown.colaborador.vinculo}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setDrilldown(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> HH Rateado
                </div>
                <div className="text-lg font-extrabold text-[#153254]">
                  {drilldown.resumo.totalHH} h
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Produção</div>
                <div className="text-lg font-extrabold text-[#10B981]">
                  {drilldown.resumo.totalProducao}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Gauge className="w-3 h-3" /> Rendimento
                </div>
                <div className="text-lg font-extrabold text-[#0F172A]">
                  {drilldown.resumo.rendimento}/HH
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Esforço</div>
                <div className="text-lg font-extrabold text-[#F59E0B]">
                  {drilldown.resumo.esforco} HH/u
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-600 uppercase mb-2">
                Ruas Atuadas
              </h4>
              <div className="flex flex-wrap gap-2">
                {drilldown.ruasAtuadas.map((r) => (
                  <div
                    key={r.codigo}
                    className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#153254] text-xs font-semibold"
                  >
                    Rua {r.codigo}: {Math.round(r.hhRateado * 100) / 100}h ({r.count}x)
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-600 uppercase mb-2">
                Histórico Recente de Alocações
              </h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {drilldown.historico.map((h) => (
                  <div
                    key={h.id}
                    className="flex justify-between items-center p-2 rounded-lg bg-slate-50 text-xs border border-slate-100"
                  >
                    <div>
                      <span className="font-bold text-[#153254]">
                        Rua {h.rua.codigo}
                      </span>{' '}
                      • {h.atividade.nome}
                    </div>
                    <div className="text-slate-500">
                      {h.hhRateado}h • {h.quantidade} {h.atividade.unidadeMedida}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
