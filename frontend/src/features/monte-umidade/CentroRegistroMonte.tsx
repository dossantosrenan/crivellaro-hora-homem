/**
 * <CentroRegistroMonte /> — botões inteligentes de um registro do Monte & Umidade
 * (mesma barra do Centro de Operação): Execução, Tirar Foto, Lançar Almoço,
 * Editar Tudo, Excluir (Master), Finalizar (grava o fim agora), Alterar/Editar e
 * Fechar Tela. O registro não tem pausas: Pausar Operação não se aplica aqui.
 *
 * As fotos ficam no servidor ligadas ao registro (rua "MU:<id>").
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Droplets, Loader2, X } from 'lucide-react';
import { api } from '../../api/client';
import { LiveCameraModal } from '../patio-overview/LiveCameraModal';
import { AcaoInteligente, BarraInteligente } from '../botoes-inteligentes/BarraInteligente';
import type { RegistroMonteUmidade } from './monteUmidadeEngine';
import { minutosLiquidos } from './monteUmidadeEngine';

interface Foto { id: string; categoria: string; observacao: string; dataUrl: string; capturadaEm: string }

export const ruaFotosMonte = (id: string) => `MU:${id}`.slice(0, 40);
const p2 = (n: number) => String(n).padStart(2, '0');
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

interface Props {
  registro: RegistroMonteUmidade;
  master: boolean;
  onFechar: () => void;
  /** Abre o formulário de edição completo (Editar Tudo / Alterar). */
  onEditar: () => void;
  onExcluir: () => void;
  /** Grava só alguns campos; devolve mensagem de erro ou null. */
  onSalvar: (patch: { almocoMin?: number; fim?: Date }) => Promise<string | null>;
}

export const CentroRegistroMonte: React.FC<Props> = ({ registro: r, master, onFechar, onEditar, onExcluir, onSalvar }) => {
  const [agora, setAgora] = useState(Date.now());
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [painel, setPainel] = useState<null | 'almoco' | 'finalizar'>(null);
  const [almoco, setAlmoco] = useState(String(r.almocoMin || 60));
  const [salvando, setSalvando] = useState(false);
  const [camera, setCamera] = useState(false);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [fotosCarregando, setFotosCarregando] = useState(true);

  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !camera) onFechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [camera, onFechar]);

  const carregarFotos = useCallback(async () => {
    try {
      setFotos(await api.get<Foto[]>(`/operations/evidence?rua=${encodeURIComponent(ruaFotosMonte(r.id))}`));
    } catch { /* sem fotos */ } finally { setFotosCarregando(false); }
  }, [r.id]);
  useEffect(() => { carregarFotos(); }, [carregarFotos]);

  const execucaoMin = r.fim
    ? minutosLiquidos(r) ?? 0
    : Math.max(0, (agora - new Date(r.inicio).getTime()) / 60000 - (r.almocoMin || 0));

  const salvar = async (patch: { almocoMin?: number; fim?: Date }, ok: string) => {
    setSalvando(true);
    const erro = await onSalvar(patch);
    setSalvando(false);
    setPainel(null);
    setAviso(erro ? { tipo: 'erro', texto: erro } : { tipo: 'ok', texto: ok });
  };

  const tirarFoto = async (dataUrl: string, local: string, categoria: string, observacao: string) => {
    try {
      await api.post('/operations/evidence', {
        id: novoId(), processoId: null, rua: ruaFotosMonte(r.id), categoria,
        observacao: [`Monte & Umidade — processo ${r.numeroProcesso}`, observacao].filter(Boolean).join(' — '),
        dataUrl, localizacao: local, capturadaEm: new Date().toISOString(),
      });
      setAviso({ tipo: 'ok', texto: 'Foto salva neste registro.' });
      carregarFotos();
    } catch (e) {
      setAviso({ tipo: 'erro', texto: e instanceof Error ? `Foto não salva: ${e.message}` : 'Foto não salva.' });
    }
  };

  const executar = (acao: AcaoInteligente) => {
    setAviso(null);
    switch (acao) {
      case 'foto': setCamera(true); break;
      case 'almoco': setPainel('almoco'); break;
      case 'finalizar':
        if (r.fim) setAviso({ tipo: 'erro', texto: `Este registro já foi finalizado em ${dataHora(r.fim)}. Para mudar o fim, use "Editar Tudo".` });
        else setPainel('finalizar');
        break;
      case 'editarTudo': case 'editar': onEditar(); break;
      case 'excluir':
        if (master) onExcluir();
        else setAviso({ tipo: 'erro', texto: 'Só o Master pode excluir registros.' });
        break;
      case 'fechar': onFechar(); break;
      default: break;
    }
  };

  const d = new Date(agora);
  const agoraTexto = `${p2(d.getHours())}:${p2(d.getMinutes())}`;

  return (
    <div className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label={`Registro Monte & Umidade ${r.numeroProcesso}`}
        className="w-full max-w-5xl space-y-4 rounded-2xl border border-cyan-400/50 bg-slate-950 p-4 text-white shadow-2xl sm:p-6"
        onClick={e => e.stopPropagation()}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-xl font-black">
              <Droplets className="h-6 w-6 text-cyan-300" /> Monte &amp; Umidade — Processo {r.numeroProcesso}
            </h3>
            <p className="mt-0.5 text-sm text-slate-300">
              {r.cliente} • Caçamba {r.cacamba} • {r.material} • {r.pesoKg.toLocaleString('pt-BR')} kg{r.rua ? ` • Rua ${r.rua}` : ''}{r.molhado ? ' • Molhado' : ''}
            </p>
            <p className="text-xs text-slate-400">
              Início {dataHora(r.inicio)} • {r.fim ? `Fim ${dataHora(r.fim)}` : <span className="text-amber-300">em andamento</span>}
              {' '}• Almoço {r.almocoMin || 0} min • Operadores: {[r.operador1, r.operador2].filter(Boolean).join(' / ') || '—'}
            </p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded-lg p-1.5 text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        <BarraInteligente
          execucaoMin={execucaoMin}
          ocultar={['pausar', 'retomar']}
          rotuloFinalizar={r.fim ? 'Finalizado' : 'Finalizar (fim agora)'}
          onAcao={executar}
          className="rounded-xl border border-cyan-400/30 bg-slate-900/70 p-2.5"
        />

        {painel === 'almoco' && (
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-orange-500/40 bg-orange-500/10 p-3 text-xs">
            <label><span className="mb-1 block text-[10px] font-bold uppercase text-slate-300">Almoço (minutos)</span>
              <input type="number" min={0} value={almoco} onChange={e => setAlmoco(e.target.value)}
                className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-white" />
            </label>
            <button type="button" disabled={salvando} onClick={() => {
              const m = Math.round(Number(almoco));
              if (!Number.isFinite(m) || m < 0) { setAviso({ tipo: 'erro', texto: 'Informe o almoço em minutos (ex.: 60).' }); return; }
              void salvar({ almocoMin: m }, `Almoço de ${m} min lançado.`);
            }} className="rounded-lg bg-orange-600 px-3 py-2 font-black disabled:opacity-50">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Lançar almoço'}
            </button>
            <button type="button" onClick={() => setPainel(null)} className="rounded-lg bg-slate-800 px-3 py-2 font-bold">Cancelar</button>
          </div>
        )}
        {painel === 'finalizar' && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
            <span className="font-bold">Gravar o fim deste registro agora ({agoraTexto})?</span>
            <button type="button" disabled={salvando} onClick={() => void salvar({ fim: new Date() }, `Registro finalizado às ${agoraTexto}.`)}
              className="rounded-lg bg-emerald-600 px-3 py-2 font-black disabled:opacity-50">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Sim, finalizar'}
            </button>
            <button type="button" onClick={() => setPainel(null)} className="rounded-lg bg-slate-800 px-3 py-2 font-bold">Cancelar</button>
          </div>
        )}
        {aviso && (
          <p className={`rounded-lg border px-3 py-2 text-xs font-bold ${aviso.tipo === 'ok' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100' : 'border-rose-500/40 bg-rose-500/10 text-rose-100'}`}>
            {aviso.texto}
          </p>
        )}

        <div>
          <h4 className="mb-2 text-sm font-black uppercase text-cyan-300">Fotos ({fotos.length})</h4>
          {fotosCarregando ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : fotos.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhuma foto ainda. Use "Tirar Foto (Câmera)".</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {fotos.map(f => (
                <a key={f.id} href={f.dataUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-slate-700">
                  <img src={f.dataUrl} alt={f.categoria} className="h-20 w-full object-cover" />
                  <span className="block px-1 py-0.5 text-[10px] text-slate-300">{f.categoria} • {dataHora(f.capturadaEm)}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
      <LiveCameraModal
        isOpen={camera}
        rua={r.rua || 'Monte & Umidade'}
        onCapture={(dataUrl, _ts, local, categoria, observacao) => { void tirarFoto(dataUrl, local, categoria, observacao); }}
        onClose={() => setCamera(false)}
      />
    </div>
  );
};
