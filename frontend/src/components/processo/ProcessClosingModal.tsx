import React from 'react';
import { X, Clock, Users, Scale, CheckCircle2, TrendingUp, Award } from 'lucide-react';
import { ProcessClosingReport } from '../../services/sessionAllocationEngine';

interface ProcessClosingModalProps {
  report: ProcessClosingReport | null;
  onClose: () => void;
}

export const ProcessClosingModal: React.FC<ProcessClosingModalProps> = ({ report, onClose }) => {
  if (!report) return null;

  const { processo, duracao_formatada, total_hh_formatado, total_colaboradores, colaboradores } = report;
  const maiorParticipacao = colaboradores[0];
  const produtividadeKgPorHH = report.total_hh_min > 0
    ? processo.peso_kg / (report.total_hh_min / 60)
    : 0;
  const produtividadeFormatada = produtividadeKgPorHH.toLocaleString('pt-BR', {
    maximumFractionDigits: 1,
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-950 border border-emerald-500/35 rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 bg-emerald-950/50 border-b border-emerald-500/20 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-black text-white">
                Fechamento do Processo #{processo.numero_processo} • Caçamba {processo.cacamba}
              </h3>
              <p className="text-xs text-emerald-300">
                {processo.cliente_id} • Rua {processo.rua} • {processo.material} ({processo.peso_kg} kg)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Cards */}
        <div className="p-6 space-y-5 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase">
                <span>Duração vs. HH Investida</span>
                <Clock className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl font-black text-white mt-1.5">{total_hh_formatado} HH</p>
              <p className="text-xs text-slate-400 mt-0.5">Duração relógio: {duracao_formatada}</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase">
                <span>Maior HH individual</span>
                <Award className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-lg font-black text-white mt-1.5 truncate">
                {maiorParticipacao?.operador_nome ?? 'Sem colaboradores'}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {maiorParticipacao
                  ? `${maiorParticipacao.horas_formatadas} • ${maiorParticipacao.percentual_tempo}% das HH`
                  : 'Nenhuma sessão registrada'}
              </p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase">
                <span>Colaboradores no Processo</span>
                <Users className="w-4 h-4 text-sky-400" />
              </div>
              <p className="text-xl font-black text-white mt-1.5">{total_colaboradores} pessoa(s)</p>
              <p className="text-xs text-slate-400 mt-0.5">Rateio proporcional por minuto</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase">
                <span>Peso Total Processado</span>
                <Scale className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-xl font-black text-white mt-1.5">{processo.peso_kg.toLocaleString('pt-BR')} kg</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {processo.molhado ? 'Material Molhado' : 'Material Seco'}
              </p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase">
                <span>Produtividade da rua</span>
                <TrendingUp className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl font-black text-white mt-1.5">{produtividadeFormatada} kg/HH</p>
              <p className="text-xs text-slate-400 mt-0.5">Produção total por hora-homem investida</p>
            </div>
          </div>

          {/* Detailed Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-300 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Colaborador</th>
                  <th className="px-4 py-3 text-center">Sessões</th>
                  <th className="px-4 py-3">Motivos de Parada</th>
                  <th className="px-4 py-3 text-right">HH Individual</th>
                  <th className="px-4 py-3 text-right">% Tempo</th>
                  <th className="px-4 py-3 text-right">Kg no Rateio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-950/60">
                {colaboradores.map(c => (
                  <tr key={c.operador_nome} className="hover:bg-slate-900/40">
                    <td className="px-4 py-3 font-bold text-white">{c.operador_nome}</td>
                    <td className="px-4 py-3 text-center text-slate-300">{c.sessoes}</td>
                    <td className="px-4 py-3 text-slate-400">
                      {c.motivos_parada.length > 0 ? c.motivos_parada.join(', ') : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-300">
                      {c.horas_formatadas}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-300">{c.percentual_tempo}%</td>
                    <td className="px-4 py-3 text-right font-black text-amber-300">
                      {c.kg_atribuido.toLocaleString('pt-BR')} kg
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">
            Os kg por colaborador são rateados proporcionalmente às HH; não representam medição individual de produção.
          </p>
        </div>
      </div>
    </div>
  );
};
