import React, { useState, useEffect, useCallback } from 'react';
import {
  Play,
  Square,
  RefreshCw,
  Coffee,
  QrCode,
  Users,
  MapPin,
  Wrench,
  Clock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  Apontamento,
  Atividade,
  Colaborador,
  Maquina,
  Rua,
} from '../../types';

interface PatioViewProps {
  onDataChanged?: () => void;
}

export const PatioView: React.FC<PatioViewProps> = ({ onDataChanged }) => {
  const [ruas, setRuas] = useState<Rua[]>([]);
  const [maquinas, setMaquinas] = useState<Maquina[]>([]);
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [atividades, setAtividades] = useState<Atividade[]>([]);
  const [ativos, setAtivos] = useState<Apontamento[]>([]);

  // Formulário de início rápido
  const [selectedColabs, setSelectedColabs] = useState<string[]>([]);
  const [qrInput, setQrInput] = useState('');
  const [ruaId, setRuaId] = useState('');
  const [maquinaId, setMaquinaId] = useState('');
  const [atividadeId, setAtividadeId] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Modal de encerramento
  const [closingAp, setClosingAp] = useState<Apontamento | null>(null);
  const [fimStr, setFimStr] = useState('');
  const [almocoMin, setAlmocoMin] = useState(0);
  const [quantidade, setQuantidade] = useState('');

  // Modal de troca de rua
  const [switchingAp, setSwitchingAp] = useState<Apontamento | null>(null);
  const [novaRuaId, setNovaRuaId] = useState('');
  const [qtdParcial, setQtdParcial] = useState('0');

  const carregarDados = useCallback(async () => {
    try {
      const [r, m, c, a, aps] = await Promise.all([
        api.get<Rua[]>('/ruas'),
        api.get<Maquina[]>('/maquinas'),
        api.get<Colaborador[]>('/colaboradores'),
        api.get<Atividade[]>('/atividades'),
        api.get<Apontamento[]>('/apontamentos?status=EM_ANDAMENTO'),
      ]);
      setRuas(r);
      setMaquinas(m);
      setColaboradores(c);
      setAtividades(a);
      setAtivos(aps);
      if (r.length && !ruaId) setRuaId(r[0].id);
      if (a.length && !atividadeId) setAtividadeId(a[0].id);
    } catch (err) {
      console.error(err);
    }
  }, [ruaId, atividadeId]);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  const handleQrScan = (e: React.FormEvent) => {
    e.preventDefault();
    const termo = qrInput.trim().toUpperCase();
    if (!termo) return;
    const found = colaboradores.find(
      (c) =>
        c.matricula.toUpperCase() === termo ||
        c.nome.toUpperCase().includes(termo)
    );
    if (found) {
      if (!selectedColabs.includes(found.id)) {
        setSelectedColabs((prev) => [...prev, found.id]);
      }
      setQrInput('');
      setFeedback({ type: 'ok', msg: `Bipado: ${found.nome} (${found.matricula})` });
    } else {
      setFeedback({ type: 'err', msg: `Matrícula/QR "${termo}" não encontrada.` });
    }
  };

  const toggleColab = (id: string) => {
    setSelectedColabs((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleIniciar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedColabs.length === 0) {
      setFeedback({ type: 'err', msg: 'Selecione ao menos 1 colaborador.' });
      return;
    }
    setLoading(true);
    setFeedback(null);
    try {
      await api.post('/apontamentos/iniciar', {
        colaboradorIds: selectedColabs,
        ruaId,
        maquinaId: maquinaId || null,
        atividadeId,
      });
      setSelectedColabs([]);
      setFeedback({ type: 'ok', msg: 'Apontamento(s) iniciado(s) com sucesso!' });
      await carregarDados();
      onDataChanged?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Erro ao iniciar',
      });
    } finally {
      setLoading(false);
    }
  };

  const abrirEncerramento = (ap: Apontamento) => {
    const now = new Date();
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setFimStr(localIso);
    setAlmocoMin(0);
    setQuantidade('');
    setClosingAp(ap);
  };

  const confirmarEncerramento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingAp) return;
    setLoading(true);
    try {
      await api.post(`/apontamentos/${closingAp.id}/encerrar`, {
        fim: new Date(fimStr).toISOString(),
        almocoDeduzidoMin: Number(almocoMin),
        quantidade: Number(quantidade),
      });
      setClosingAp(null);
      setFeedback({
        type: 'ok',
        msg: 'Apontamento encerrado e HH rateado via Sweep-Line!',
      });
      await carregarDados();
      onDataChanged?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Erro ao encerrar',
      });
    } finally {
      setLoading(false);
    }
  };

  const registrarPausaRapida = async (ap: Apontamento, motivo: 'ALMOCO' | 'BANHEIRO' | 'MANUTENCAO') => {
    const fim = new Date();
    const inicio = new Date(fim.getTime() - 15 * 60_000);
    try {
      await api.post(`/apontamentos/${ap.id}/pausas`, {
        inicio: inicio.toISOString(),
        fim: fim.toISOString(),
        motivo,
      });
      setFeedback({ type: 'ok', msg: `Pausa (${motivo}) de 15 min registrada.` });
      await carregarDados();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Erro ao registrar pausa',
      });
    }
  };

  const confirmarTrocaRua = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!switchingAp || !novaRuaId) return;
    setLoading(true);
    try {
      await api.post(`/apontamentos/${switchingAp.id}/trocar-rua`, {
        novaRuaId,
        quantidadeParcial: Number(qtdParcial) || 0,
      });
      setSwitchingAp(null);
      setFeedback({ type: 'ok', msg: 'Troca de rua realizada em tempo real!' });
      await carregarDados();
      onDataChanged?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Erro na troca de rua',
      });
    } finally {
      setLoading(false);
    }
  };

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
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Painel de Lançamento Rápido */}
        <div className="lg:col-span-5 bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#153254] flex items-center gap-2">
              <Play className="w-5 h-5 text-[#10B981]" />
              Novo Apontamento
            </h2>
            <span className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full font-medium">
              Zero Texto Livre
            </span>
          </div>

          {/* Bipagem QR / Matrícula */}
          <form onSubmit={handleQrScan} className="flex gap-2">
            <div className="relative flex-1">
              <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Bipar QR ou digitar matrícula (ex: CRV-1001)"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#153254] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 bg-[#153254] text-white text-sm font-medium rounded-xl hover:bg-[#1e4470]"
            >
              Bipar
            </button>
          </form>

          <form onSubmit={handleIniciar} className="space-y-4">
            {/* Seleção Múltipla de Colaboradores */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5 flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                Colaboradores ({selectedColabs.length} selecionados)
              </label>
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50">
                {colaboradores.map((c) => {
                  const selected = selectedColabs.includes(c.id);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => toggleColab(c.id)}
                      className={`text-left px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                        selected
                          ? 'bg-[#153254] text-white border-[#153254]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#153254]/40'
                      }`}
                    >
                      <div className="truncate font-semibold">{c.nome}</div>
                      <div className={`text-[10px] ${selected ? 'text-emerald-300' : 'text-slate-400'}`}>
                        {c.matricula} • {c.turno}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
                  <MapPin className="w-3.5 h-3.5 inline mr-1" />
                  Rua / Frente
                </label>
                <select
                  value={ruaId}
                  onChange={(e) => setRuaId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-[#153254]"
                >
                  {ruas.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.codigo} - {r.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
                  <Wrench className="w-3.5 h-3.5 inline mr-1" />
                  Máquina (Opcional)
                </label>
                <select
                  value={maquinaId}
                  onChange={(e) => setMaquinaId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-[#153254]"
                >
                  <option value="">Sem máquina</option>
                  {maquinas.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.codigo} - {m.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
                Atividade
              </label>
              <select
                value={atividadeId}
                onChange={(e) => setAtividadeId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-[#153254]"
              >
                {atividades.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome} (Meta: {a.metaPorHH} {a.unidadeMedida}/HH)
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#10B981] hover:bg-emerald-600 text-white font-bold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              Iniciar Apontamento em Pátio
            </button>
          </form>
        </div>

        {/* Lista de Apontamentos Em Andamento */}
        <div className="lg:col-span-7 bg-white rounded-2xl shadow-sm border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-[#153254] flex items-center gap-2">
              <Clock className="w-5 h-5 text-[#F59E0B]" />
              Em Andamento ({ativos.length})
            </h2>
            <button
              onClick={carregarDados}
              className="text-xs text-slate-500 hover:text-[#153254] flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Atualizar
            </button>
          </div>

          {ativos.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-sm">
              Nenhum apontamento ativo no momento. Inicie um ao lado.
            </div>
          ) : (
            <div className="space-y-3">
              {ativos.map((ap) => (
                <div
                  key={ap.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-[#0F172A] text-sm">
                      {ap.colaborador.nome}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        ({ap.colaborador.matricula})
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      <span className="font-semibold text-[#153254]">
                        Rua {ap.rua.codigo}
                      </span>{' '}
                      • {ap.atividade.nome}
                      {ap.maquina ? ` • ${ap.maquina.nome}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Início: {new Date(ap.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      {ap.pausas && ap.pausas.length > 0 && (
                        <span className="ml-2 text-[#F59E0B] font-medium">
                          • {ap.pausas.length} pausa(s)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => registrarPausaRapida(ap, 'BANHEIRO')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded-lg hover:bg-amber-100 flex items-center gap-1"
                      title="Registrar pausa rápida de 15 min"
                    >
                      <Coffee className="w-3.5 h-3.5" />
                      Pausa 15m
                    </button>
                    <button
                      onClick={() => {
                        setSwitchingAp(ap);
                        setNovaRuaId(ruas[0]?.id || '');
                        setQtdParcial('0');
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 text-[#153254] border border-slate-300 rounded-lg hover:bg-slate-200 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Trocar Rua
                    </button>
                    <button
                      onClick={() => abrirEncerramento(ap)}
                      className="px-3 py-1.5 text-xs font-bold bg-[#EF4444] text-white rounded-lg hover:bg-red-600 flex items-center gap-1"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Encerrar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Encerramento Obrigatório */}
      {closingAp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-[#153254]">
              Encerrar Apontamento
            </h3>
            <p className="text-xs text-slate-500">
              {closingAp.colaborador.nome} • Rua {closingAp.rua.codigo} •{' '}
              {closingAp.atividade.nome}
            </p>
            <form onSubmit={confirmarEncerramento} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Hora Fim (Obrigatório)
                </label>
                <input
                  type="datetime-local"
                  value={fimStr}
                  onChange={(e) => setFimStr(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Dedução de Almoço (minutos)
                </label>
                <input
                  type="number"
                  min={0}
                  value={almocoMin}
                  onChange={(e) => setAlmocoMin(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Produção ({closingAp.atividade.unidadeMedida})
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={quantidade}
                  onChange={(e) => setQuantidade(e.target.value)}
                  required
                  placeholder={`Ex: 450 ${closingAp.atividade.unidadeMedida}`}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClosingAp(null)}
                  className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 text-sm font-bold bg-[#10B981] text-white rounded-xl hover:bg-emerald-600"
                >
                  Confirmar &amp; Calcular HH
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Troca de Rua em Tempo Real */}
      {switchingAp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-[#153254]">
              Trocar Rua em Tempo Real
            </h3>
            <p className="text-xs text-slate-500">
              Encerra a frente atual ({switchingAp.rua.codigo}) e abre imediatamente na nova rua.
            </p>
            <form onSubmit={confirmarTrocaRua} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nova Rua
                </label>
                <select
                  value={novaRuaId}
                  onChange={(e) => setNovaRuaId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                >
                  {ruas.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.codigo} - {r.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Produção Parcial na Rua Atual ({switchingAp.atividade.unidadeMedida})
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={qtdParcial}
                  onChange={(e) => setQtdParcial(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSwitchingAp(null)}
                  className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 text-sm font-bold bg-[#153254] text-white rounded-xl hover:bg-[#1e4470]"
                >
                  Confirmar Troca
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
