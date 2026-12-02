import React, { useState } from 'react';
import {
  Play,
  CheckCircle2,
  Truck,
  Clock,
  Scale,
  Users,
  Loader2,
  BarChart3,
  PlusCircle,
} from 'lucide-react';
import { GalpaoOption } from '../../hooks/useAuthSession';

interface CacambaProcessoFormProps {
  galpao: GalpaoOption;
  autor: string;
  onOpenDashboard?: () => void;
}

interface ProcessoResumo {
  processo: string;
  cacamba: string;
  cliente: string;
  material: string;
  pesoKg: number;
  rua: string;
  hhTotal: number;
  rendimentoKgHH: number;
  operadores: string[];
}

function calcDiffHours(dateStr: string, start: string, end: string): number {
  if (!dateStr || !start || !end) return 0;
  const s = new Date(`${dateStr}T${start.length === 5 ? `${start}:00` : start}`);
  const e = new Date(`${dateStr}T${end.length === 5 ? `${end}:00` : end}`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 0;
  return Math.max(0, (e.getTime() - s.getTime()) / 3_600_000);
}

export const CacambaProcessoForm: React.FC<CacambaProcessoFormProps> = ({
  galpao,
  autor,
  onOpenDashboard,
}) => {
  const today = new Date().toISOString().slice(0, 10);

  const [cliente, setCliente] = useState('');
  const [processo, setProcesso] = useState('');
  const [cacamba, setCacamba] = useState('');
  const [material, setMaterial] = useState('');
  const [pesoKg, setPesoKg] = useState('');
  const [rua, setRua] = useState('2.10');
  const [molhado, setMolhado] = useState(false);
  const [operador1, setOperador1] = useState('');
  const [operador2, setOperador2] = useState('');
  const [dataInicio, setDataInicio] = useState(today);
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFim, setHoraFim] = useState('12:00');
  const [almocoMin, setAlmocoMin] = useState('0');
  const [dataFim, setDataFim] = useState(today);
  const [horaInicio2, setHoraInicio2] = useState('');
  const [horaFim2, setHoraFim2] = useState('');

  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [resumo, setResumo] = useState<ProcessoResumo | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');

    const operadores = [operador1.trim(), operador2.trim()].filter(Boolean);
    if (!cacamba.trim() || !material.trim() || operadores.length === 0) {
      setErro('Preencha pelo menos Caçamba, Material e Operador 1.');
      return;
    }

    const pesoNum = Number(pesoKg) || 0;
    const almocoNum = Number(almocoMin) || 0;

    const turno1H = calcDiffHours(dataInicio, horaInicio, horaFim);
    const turno2H =
      horaInicio2 && horaFim2 ? calcDiffHours(dataFim || dataInicio, horaInicio2, horaFim2) : 0;
    const hhPorOperador = Math.max(0, turno1H + turno2H - almocoNum / 60);
    const hhTotal = hhPorOperador * operadores.length;

    const itens = [
      {
        data: dataInicio,
        galpao,
        cliente: cliente.trim(),
        processo: processo.trim(),
        cacamba: cacamba.trim(),
        material: material.trim(),
        pesoKg: pesoNum,
        rua: rua.trim() || '2.10',
        molhado,
        operadores,
        horaInicio,
        horaFim,
        almocoMin: almocoNum,
      },
    ];

    if (horaInicio2 && horaFim2) {
      itens.push({
        data: dataFim || dataInicio,
        galpao,
        cliente: cliente.trim(),
        processo: processo.trim(),
        cacamba: cacamba.trim(),
        material: material.trim(),
        pesoKg: 0,
        rua: rua.trim() || '2.10',
        molhado,
        operadores,
        horaInicio: horaInicio2,
        horaFim: horaFim2,
        almocoMin: 0,
      });
    }

    setLoading(true);
    try {
      const response = await fetch('/api/importacao/lote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autor, itens }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao processar caçamba');
      }

      setResumo({
        processo: processo.trim() || `PROC-${Date.now().toString().slice(-4)}`,
        cacamba: cacamba.trim(),
        cliente: cliente.trim() || 'Não informado',
        material: material.trim(),
        pesoKg: pesoNum,
        rua: rua.trim() || '2.10',
        hhTotal: Number(hhTotal.toFixed(2)),
        rendimentoKgHH: hhTotal > 0 ? Number((pesoNum / hhTotal).toFixed(1)) : 0,
        operadores,
      });
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha ao gerar processo');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setResumo(null);
    setCacamba('');
    setProcesso('');
    setPesoKg('');
    setHoraInicio2('');
    setHoraFim2('');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0B3B2D] flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#059669]" />
            Apontamento de Caçamba &amp; Geração de Processo
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Registre a chegada da caçamba, operadores e turnos (1º e 2º) para gerar o processo e alimentar o BI.
          </p>
        </div>
        <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#064E3B]">
          Galpão: {galpao}
        </span>
      </div>

      {resumo && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2 text-emerald-900 font-bold text-base">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Processo {resumo.processo} gerado com sucesso!
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-emerald-300 text-xs font-bold text-[#064E3B] hover:bg-emerald-100"
              >
                <PlusCircle className="w-4 h-4" />
                Nova Caçamba
              </button>
              {onOpenDashboard && (
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#059669] text-xs font-bold text-white hover:bg-[#047857]"
                >
                  <BarChart3 className="w-4 h-4" />
                  Ver no BI Executivo
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl p-3 border border-emerald-100">
              <div className="text-[11px] text-slate-500">Caçamba / Cliente</div>
              <div className="text-sm font-bold text-[#0B3B2D]">
                {resumo.cacamba} • {resumo.cliente}
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-emerald-100">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Scale className="w-3 h-3" /> Peso / Material
              </div>
              <div className="text-sm font-bold text-[#0B3B2D]">
                {resumo.pesoKg} kg ({resumo.material})
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-emerald-100">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3" /> HH Total / Rendimento
              </div>
              <div className="text-sm font-bold text-[#059669]">
                {resumo.hhTotal} HH • {resumo.rendimentoKgHH} kg/HH
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-emerald-100">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Users className="w-3 h-3" /> Operadores (Rua {resumo.rua})
              </div>
              <div className="text-sm font-bold text-[#0B3B2D] truncate">
                {resumo.operadores.join(', ')}
              </div>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">CLIENTE</label>
            <input
              type="text"
              value={cliente}
              onChange={(e) => setCliente(e.target.value)}
              placeholder="Nome do cliente"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Nº PROCESSO</label>
            <input
              type="text"
              value={processo}
              onChange={(e) => setProcesso(e.target.value)}
              placeholder="Ex: PROC-2026-01"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">CAÇAMBA *</label>
            <input
              type="text"
              value={cacamba}
              onChange={(e) => setCacamba(e.target.value)}
              placeholder="Ex: CAC-04"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">MATERIAL *</label>
            <input
              type="text"
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              placeholder="Ex: PAPELAO, PLASTICO"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">PESO (kg)</label>
            <input
              type="number"
              step="0.1"
              value={pesoKg}
              onChange={(e) => setPesoKg(e.target.value)}
              placeholder="Ex: 1250"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">RUA</label>
            <input
              type="text"
              value={rua}
              onChange={(e) => setRua(e.target.value)}
              placeholder="Ex: 2.10"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">MOLHADO</label>
            <select
              value={molhado ? 'SIM' : 'NAO'}
              onChange={(e) => setMolhado(e.target.value === 'SIM')}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            >
              <option value="NAO">NÃO</option>
              <option value="SIM">SIM</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">ALMOÇO (min)</label>
            <input
              type="number"
              value={almocoMin}
              onChange={(e) => setAlmocoMin(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">OPERADOR 1 *</label>
            <input
              type="text"
              value={operador1}
              onChange={(e) => setOperador1(e.target.value)}
              placeholder="Nome do operador 1"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">OPERADOR 2</label>
            <input
              type="text"
              value={operador2}
              onChange={(e) => setOperador2(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">DATA INÍCIO</label>
            <input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">DATA FIM</label>
            <input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">HORA INÍCIO (1º TURNO)</label>
            <input
              type="time"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">HORA FIM (1º TURNO)</label>
            <input
              type="time"
              value={horaFim}
              onChange={(e) => setHoraFim(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">HORA INÍCIO (2º TURNO)</label>
            <input
              type="time"
              value={horaInicio2}
              onChange={(e) => setHoraInicio2(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">HORA FIM (2º TURNO)</label>
            <input
              type="time"
              value={horaFim2}
              onChange={(e) => setHoraFim2(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3 py-2 text-sm"
            />
          </div>
        </div>

        {erro && (
          <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
            {erro}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-emerald-600/20 transition-all"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Processar e Gerar Processo
          </button>
        </div>
      </form>
    </div>
  );
};
