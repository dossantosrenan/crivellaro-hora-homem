import React, { useState, useEffect, useCallback } from 'react';
import {
  Filter,
  X,
  TrendingUp,
  TrendingDown,
  Clock,
  Package,
  Gauge,
  Award,
  Sliders,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../../api/client';
import {
  AnalyticsDashboard,
  Atividade,
  Colaborador,
  Maquina,
  Rua,
} from '../../types';
import { useCrossFilters } from '../../hooks/useCrossFilters';

interface DashboardViewProps {
  onEmAndamentoChange?: (count: number) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onEmAndamentoChange,
}) => {
  const {
    filters,
    setFilter,
    clearFilters,
    toQueryString,
    hasActiveFilters,
  } = useCrossFilters();

  const [data, setData] = useState<AnalyticsDashboard | null>(null);
  const [ruas, setRuas] = useState<Rua[]>([]);
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [atividades, setAtividades] = useState<Atividade[]>([]);

  // Simulador de cenário
  const [simOperadores, setSimOperadores] = useState(10);
  const [simHorasDia, setSimHorasDia] = useState(8);
  const [simEficienciaPct, setSimEficienciaPct] = useState(100);

  const carregarFiltros = useCallback(async () => {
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

  const carregarAnalytics = useCallback(async () => {
    const qs = toQueryString();
    const res = await api.get<AnalyticsDashboard>(`/analytics/dashboard${qs}`);
    setData(res);
    onEmAndamentoChange?.(res.kpis.emAndamento);
  }, [toQueryString, onEmAndamentoChange]);

  useEffect(() => {
    carregarFiltros();
  }, [carregarFiltros]);

  useEffect(() => {
    carregarAnalytics();
  }, [carregarAnalytics]);

  const kpis = data?.kpis;
  const hhSimulado = simOperadores * simHorasDia;
  const prodSimulada = Math.round(
    hhSimulado * (kpis?.rendimentoMedio || 200) * (simEficienciaPct / 100)
  );

  return (
    <div className="space-y-6">
      {/* Barra de Filtros Cruzados */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#153254]">
            <Filter className="w-4 h-4 text-[#10B981]" />
            Filtros Cruzados (Cross-Filtering)
          </div>
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="text-xs font-semibold text-[#EF4444] hover:underline flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Limpar Filtros
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
          <input
            type="date"
            value={filters.dataInicio}
            onChange={(e) => setFilter('dataInicio', e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white"
            title="Data Início"
          />
          <input
            type="date"
            value={filters.dataFim}
            onChange={(e) => setFilter('dataFim', e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white"
            title="Data Fim"
          />
          <select
            value={filters.ruaId}
            onChange={(e) => setFilter('ruaId', e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white"
          >
            <option value="">Todas as Ruas</option>
            {ruas.map((r) => (
              <option key={r.id} value={r.id}>
                Rua {r.codigo}
              </option>
            ))}
          </select>
          <select
            value={filters.maquinaId}
            onChange={(e) => setFilter('maquinaId', e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white"
          >
            <option value="">Todas Máquinas</option>
            {maquinas.map((m) => (
              <option key={m.id} value={m.id}>
                {m.codigo} - {m.tipo}
              </option>
            ))}
          </select>
          <select
            value={filters.colaboradorId}
            onChange={(e) => setFilter('colaboradorId', e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white"
          >
            <option value="">Todos Colaboradores</option>
            {colaboradores.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          <select
            value={filters.atividadeId}
            onChange={(e) => setFilter('atividadeId', e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white"
          >
            <option value="">Todas Atividades</option>
            {atividades.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
          <select
            value={filters.faixa}
            onChange={(e) => setFilter('faixa', e.target.value as typeof filters.faixa)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white"
          >
            <option value="">Todas Faixas SLA</option>
            <option value="ALTA">Alta (&ge; 100%)</option>
            <option value="MEDIA">Média (75% - 99%)</option>
            <option value="BAIXA">Gargalo (&lt; 75%)</option>
          </select>
        </div>
      </div>

      {/* KPIs Executivos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>HH Rateado (Sweep-Line)</span>
            <Clock className="w-4 h-4 text-[#153254]" />
          </div>
          <div className="text-2xl font-extrabold text-[#153254] mt-2">
            {kpis?.totalHHRateado.toLocaleString('pt-BR') ?? '0'} h
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Bruto: {kpis?.totalHHBruto.toLocaleString('pt-BR') ?? '0'} h •{' '}
            {kpis?.totalApontamentos ?? 0} processos
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Produção Total</span>
            <Package className="w-4 h-4 text-[#10B981]" />
          </div>
          <div className="text-2xl font-extrabold text-[#0F172A] mt-2">
            {kpis?.totalProducao.toLocaleString('pt-BR') ?? '0'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Volume consolidado (kg / unid)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Rendimento Médio</span>
            <Gauge className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <div className="text-2xl font-extrabold text-[#0F172A] mt-2">
            {kpis?.rendimentoMedio.toLocaleString('pt-BR') ?? '0'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Unidades ou kg por HH rateado
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Aderência SLA Média</span>
            <Award className="w-4 h-4 text-[#10B981]" />
          </div>
          <div
            className={`text-2xl font-extrabold mt-2 ${
              (kpis?.aderenciaSLAMedia ?? 0) >= 100
                ? 'text-[#10B981]'
                : (kpis?.aderenciaSLAMedia ?? 0) >= 75
                ? 'text-[#F59E0B]'
                : 'text-[#EF4444]'
            }`}
          >
            {kpis?.aderenciaSLAMedia ?? 0}%
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Meta institucional: &ge; 100%
          </div>
        </div>
      </div>

      {/* Gráfico de Evolução Diária */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-bold text-[#153254] mb-4">
          Evolução Diária de Horas-Homem (HH Rateado)
        </h3>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data?.evolucaoDiaria ?? []}>
              <defs>
                <linearGradient id="hhGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#153254" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#153254" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="data" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="hhRateado"
                name="HH Rateado"
                stroke="#153254"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#hhGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top 10 Mais Produtivos & Top 10 Menos Produtivos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-[#153254] flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-[#10B981]" />
            Top 10 Mais Produtivos (Clique para filtrar)
          </h3>
          <div className="space-y-2">
            {(data?.top10MaisProdutivos ?? []).map((c, idx) => (
              <button
                key={c.colaboradorId}
                onClick={() => setFilter('colaboradorId', c.colaboradorId)}
                className={`w-full text-left flex items-center justify-between p-2.5 rounded-xl border text-xs transition-colors ${
                  filters.colaboradorId === c.colaboradorId
                    ? 'bg-emerald-50 border-[#10B981]'
                    : 'bg-slate-50 border-slate-100 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#153254] text-white text-[10px] font-bold flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="font-bold text-[#0F172A]">{c.nome}</div>
                    <div className="text-[11px] text-slate-400">
                      {c.hhRateado}h • {c.apontamentos} apont.
                    </div>
                  </div>
                </div>
                <span className="font-extrabold text-[#10B981]">
                  {c.aderenciaSLA}%
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-[#153254] flex items-center gap-2 mb-3">
            <TrendingDown className="w-4 h-4 text-[#EF4444]" />
            Top 10 Menos Produtivos / Gargalos
          </h3>
          <div className="space-y-2">
            {(data?.top10MenosProdutivos ?? []).map((c, idx) => (
              <button
                key={c.colaboradorId}
                onClick={() => setFilter('colaboradorId', c.colaboradorId)}
                className={`w-full text-left flex items-center justify-between p-2.5 rounded-xl border text-xs transition-colors ${
                  filters.colaboradorId === c.colaboradorId
                    ? 'bg-red-50 border-[#EF4444]'
                    : 'bg-slate-50 border-slate-100 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="font-bold text-[#0F172A]">{c.nome}</div>
                    <div className="text-[11px] text-slate-400">
                      {c.hhRateado}h • {c.apontamentos} apont.
                    </div>
                  </div>
                </div>
                <span
                  className={`font-extrabold ${
                    c.aderenciaSLA < 75 ? 'text-[#EF4444]' : 'text-[#F59E0B]'
                  }`}
                >
                  {c.aderenciaSLA}%
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Ranking de Ruas & Simulador de Capacidade */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-[#153254] mb-3">
            Ranking de Ruas (Clique para filtrar)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2">Rua</th>
                  <th className="px-3 py-2">Setor</th>
                  <th className="px-3 py-2 text-right">HH Rateado</th>
                  <th className="px-3 py-2 text-right">SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.rankingRuas ?? []).map((r) => (
                  <tr
                    key={r.ruaId}
                    onClick={() => setFilter('ruaId', r.ruaId)}
                    className={`cursor-pointer hover:bg-slate-50 ${
                      filters.ruaId === r.ruaId ? 'bg-blue-50/70' : ''
                    }`}
                  >
                    <td className="px-3 py-2 font-bold text-[#153254]">
                      Rua {r.codigo}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{r.setor}</td>
                    <td className="px-3 py-2 text-right font-semibold">
                      {r.hhRateado} h
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-bold ${
                        r.aderenciaSLA >= 100
                          ? 'text-[#10B981]'
                          : r.aderenciaSLA >= 75
                          ? 'text-[#F59E0B]'
                          : 'text-[#EF4444]'
                      }`}
                    >
                      {r.aderenciaSLA}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Simulador de Cenário */}
        <div className="lg:col-span-5 bg-[#153254] text-white rounded-2xl p-5 shadow-sm space-y-4">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#10B981]" />
            Simulador de Capacidade &amp; Turno
          </h3>
          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span>Operadores no Turno</span>
                <span className="font-bold text-[#10B981]">{simOperadores}</span>
              </div>
              <input
                type="range"
                min={1}
                max={40}
                value={simOperadores}
                onChange={(e) => setSimOperadores(Number(e.target.value))}
                className="w-full accent-[#10B981]"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span>Horas Líquidas / Dia</span>
                <span className="font-bold text-[#10B981]">{simHorasDia} h</span>
              </div>
              <input
                type="range"
                min={4}
                max={12}
                value={simHorasDia}
                onChange={(e) => setSimHorasDia(Number(e.target.value))}
                className="w-full accent-[#10B981]"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span>Meta de Eficiência</span>
                <span className="font-bold text-[#10B981]">{simEficienciaPct}%</span>
              </div>
              <input
                type="range"
                min={60}
                max={140}
                step={5}
                value={simEficienciaPct}
                onChange={(e) => setSimEficienciaPct(Number(e.target.value))}
                className="w-full accent-[#10B981]"
              />
            </div>
          </div>
          <div className="pt-3 border-t border-white/15 grid grid-cols-2 gap-3">
            <div className="bg-white/10 rounded-xl p-3">
              <div className="text-[11px] text-slate-300">HH Disponível</div>
              <div className="text-xl font-extrabold text-white">{hhSimulado} h</div>
            </div>
            <div className="bg-white/10 rounded-xl p-3">
              <div className="text-[11px] text-slate-300">Produção Projetada</div>
              <div className="text-xl font-extrabold text-[#10B981]">
                {prodSimulada.toLocaleString('pt-BR')}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* % Participação Individual */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h3 className="text-sm font-bold text-[#153254] mb-3">
          % Participação Individual no HH Rateado
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(data?.participacaoIndividual ?? []).slice(0, 12).map((c) => (
            <div
              key={c.colaboradorId}
              className="p-3 rounded-xl border border-slate-100 bg-slate-50"
            >
              <div className="flex justify-between text-xs font-bold text-[#0F172A]">
                <span className="truncate">{c.nome}</span>
                <span className="text-[#153254]">{c.participacaoPct}%</span>
              </div>
              <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                <div
                  className="bg-[#10B981] h-full rounded-full"
                  style={{ width: `${Math.min(100, c.participacaoPct * 4)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
