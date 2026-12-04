import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Play,
  Pause,
  Clock,
  MapPin,
  Package,
  Camera,
  UserPlus,
  Edit3,
  Check,
  Truck,
  ArrowLeft,
} from 'lucide-react';
import {
  ProcessoCacamba,
  AlocacaoOperador,
  calcSessionNetMinutes,
  formatMinutesToHHMM,
} from '../../services/sessionAllocationEngine';
import { PauseReasonModal } from './PauseReasonModal';
import { LiveCameraModal } from './LiveCameraModal';

interface RuaPhoto {
  id: string;
  dataUrl: string;
  timestamp: string;
  location: string;
  rua: string;
}

interface RuaOverviewDrawerProps {
  isOpen: boolean;
  rua: string;
  processo: ProcessoCacamba | null;
  alocacoes: AlocacaoOperador[];
  onClose: () => void;
  onPauseOperator: (alocacaoId: string, motivo: string) => void;
  onResumeOperator: (operadorNome: string) => void;
  onAddOperator?: (operadorNome: string) => void;
}

export const RuaOverviewDrawer: React.FC<RuaOverviewDrawerProps> = ({
  isOpen,
  rua,
  processo,
  alocacoes,
  onClose,
  onPauseOperator,
  onResumeOperator,
  onAddOperator,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());
  const [pauseTarget, setPauseTarget] = useState<{ id: string; nome: string } | null>(null);
  const [novoNome, setNovoNome] = useState('');
  const [novaFuncao, setNovaFuncao] = useState('Operador de Triagem');
  const [isEditing, setIsEditing] = useState(false);
  const [editPeso, setEditPeso] = useState('');
  const [photos, setPhotos] = useState<RuaPhoto[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (processo) setEditPeso(String(processo.peso_kg));
  }, [processo]);

  if (!isOpen) return null;

  const nowIso = new Date(nowMs).toISOString();
  const emExecucao = alocacoes.filter(a => a.status === 'ATIVO');
  const emPausa = alocacoes.filter(a => a.status === 'PAUSADO');

  const elapsedProcMin = processo
    ? Math.max(0, Math.round((nowMs - new Date(processo.criado_em).getTime()) / 60000))
    : 0;

  const handleCapturePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const timestamp = new Date().toLocaleString('pt-BR');
      const savePhoto = (loc: string) => {
        setPhotos(prev => [
          { id: `foto-${Date.now()}`, dataUrl, timestamp, location: loc, rua },
          ...prev,
        ]);
      };
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          pos => savePhoto(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`),
          () => savePhoto(`Pátio • Rua ${rua} (GPS indisponível)`),
          { timeout: 3000 }
        );
      } else {
        savePhoto(`Pátio • Rua ${rua}`);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoNome.trim() || !onAddOperator) return;
    const label =
      novaFuncao === 'Operador de Triagem'
        ? novoNome.trim()
        : `${novoNome.trim()} (${novaFuncao})`;
    onAddOperator(label);
    setNovoNome('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col overflow-hidden">
      {/* Top Full-Screen Command Bar */}
      <div className="px-6 py-4 bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 border-b border-emerald-500/30 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-400 text-white text-xs font-black"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar</span>
          </button>
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
            <MapPin className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white">
                Centro de Operação — Rua {rua}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                {emExecucao.length} ativo(s)
              </span>
            </div>
            {processo ? (
              <p className="text-xs text-emerald-300 mt-0.5">
                Processo #{processo.numero_processo} • {processo.cliente_id} • Caçamba{' '}
                {processo.cacamba} • {processo.material} ({processo.peso_kg.toLocaleString('pt-BR')} kg)
              </p>
            ) : (
              <p className="text-xs text-slate-400 mt-0.5">Nenhum processo ativo nesta rua</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {processo && (
            <div className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              <span>Decorrido: {formatMinutesToHHMM(elapsedProcMin)}</span>
            </div>
          )}

          {/* Camera-Only Photo Button (Live WebRTC, no file upload) */}
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black shadow-lg"
          >
            <Camera className="w-4 h-4" />
            <span>Tirar Foto (Câmera)</span>
          </button>

          <button
            type="button"
            onClick={() => setIsEditing(v => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
          >
            <Edit3 className="w-4 h-4" />
            <span>{isEditing ? 'Fechar Edição' : 'Alterar / Editar'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-200 hover:bg-rose-600/30 text-xs font-black"
          >
            <X className="w-4 h-4" />
            <span>Fechar Tela</span>
          </button>
        </div>
      </div>

      {/* Main Full-Screen Content */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-7xl w-full mx-auto">
        {/* Inline Edit Bar */}
        {isEditing && processo && (
          <div className="p-4 rounded-2xl bg-slate-900 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Package className="w-5 h-5 text-amber-400" />
              <span className="text-xs font-bold text-white">
                Editar Peso do Processo #{processo.numero_processo}:
              </span>
              <input
                type="number"
                value={editPeso}
                onChange={e => setEditPeso(e.target.value)}
                className="w-28 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              <Check className="w-4 h-4" />
              <span>Salvar Alteração</span>
            </button>
          </div>
        )}

        {/* Quick Add Collaborator with Role (Triagem, Empilhadeirista, Prensa, Tratorista) */}
        {processo && onAddOperator && (
          <form
            onSubmit={handleQuickAdd}
            className="p-4 rounded-2xl bg-slate-900/90 border border-emerald-500/25 flex flex-wrap items-center gap-3"
          >
            <div className="flex items-center gap-2 text-xs font-black text-emerald-300">
              <Truck className="w-4 h-4" />
              <span>Adicionar Efetivo na Rua {rua}:</span>
            </div>
            <select
              value={novaFuncao}
              onChange={e => setNovaFuncao(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            >
              <option value="Operador de Triagem">Operador de Triagem</option>
              <option value="Empilhadeirista">Empilhadeirista</option>
              <option value="Operador de Prensa">Operador de Prensa (G2)</option>
              <option value="Tratorista">Tratorista (Pátio Externo)</option>
            </select>
            <input
              type="text"
              value={novoNome}
              onChange={e => setNovoNome(e.target.value)}
              placeholder="Nome do colaborador..."
              className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Adicionar Colaborador</span>
            </button>
          </form>
        )}

        {/* Two-Column Operational Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Bloco 1: Em Execução */}
          <div className="bg-slate-900/70 border border-emerald-500/25 rounded-2xl p-5 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              🟢 Em Execução ({emExecucao.length})
            </h4>

            {emExecucao.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhum colaborador trabalhando ativamente nesta rua.
              </p>
            ) : (
              <div className="space-y-2.5">
                {emExecucao.map(a => {
                  const netMin = calcSessionNetMinutes(a, nowIso);
                  return (
                    <div
                      key={a.id}
                      className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-500/30 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-black text-white">{a.operador_nome}</p>
                        <p className="text-xs text-emerald-300 font-bold mt-0.5">
                          Tempo ativo: {formatMinutesToHHMM(netMin)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPauseTarget({ id: a.id, nome: a.operador_nome })}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md"
                      >
                        <Pause className="w-4 h-4" />
                        <span>PARAR HORA</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloco 2: Em Pausa / Parados */}
          <div className="bg-slate-900/70 border border-amber-500/25 rounded-2xl p-5 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
              🟡 Em Pausa / Parados ({emPausa.length})
            </h4>

            {emPausa.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhum colaborador em pausa nesta rua.
              </p>
            ) : (
              <div className="space-y-2.5">
                {emPausa.map(a => {
                  const idleMin = a.data_hora_fim
                    ? Math.max(0, Math.round((nowMs - new Date(a.data_hora_fim).getTime()) / 60000))
                    : 0;
                  return (
                    <div
                      key={a.id}
                      className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/30 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-black text-white">{a.operador_nome}</p>
                        <p className="text-xs text-amber-300 font-semibold mt-0.5">
                          Motivo: {a.motivo_parada || 'Pausa operacional'}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Ocioso: {formatMinutesToHHMM(idleMin)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onResumeOperator(a.operador_nome)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
                      >
                        <Play className="w-4 h-4" />
                        <span>Retomar Trabalho</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Camera Photos Section */}
        {photos.length > 0 && (
          <div className="bg-slate-900/70 border border-sky-500/25 rounded-2xl p-5 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-sky-400">
              📸 Registros Fotográficos da Rua {rua} (Câmera)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {photos.map(p => (
                <div
                  key={p.id}
                  className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950"
                >
                  <img src={p.dataUrl} alt={`Rua ${p.rua}`} className="w-full h-40 object-cover" />
                  <div className="p-2.5 text-[11px] text-slate-300 space-y-0.5">
                    <p className="font-bold text-white">🕒 {p.timestamp}</p>
                    <p className="text-sky-300">📍 {p.location}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <PauseReasonModal
        isOpen={Boolean(pauseTarget)}
        operadorNome={pauseTarget?.nome ?? ''}
        onSelectReason={(motivo) => {
          if (pauseTarget) {
            onPauseOperator(pauseTarget.id, motivo);
            setPauseTarget(null);
          }
        }}
        onClose={() => setPauseTarget(null)}
      />

      <LiveCameraModal
        isOpen={cameraOpen}
        rua={rua}
        onCapture={(dataUrl, timestamp, location) => {
          setPhotos(prev => [
            { id: `foto-${Date.now()}`, dataUrl, timestamp, location, rua },
            ...prev,
          ]);
        }}
        onClose={() => setCameraOpen(false)}
      />
    </div>
  );
};
