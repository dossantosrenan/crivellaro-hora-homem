/**
 * MidiasEvidencia — fotos e VÍDEOS de evidência, para qualquer perfil (decisão do Renan, dez/2026):
 * gravar vídeo, tirar foto, ver e excluir. Usado na Rua, no Lançamento Manual e no Monte & Umidade.
 *
 * Dono da evidência: um processo (processoId) ou, sem processo, um "dono" textual em `rua`
 * (ex.: "MU-<id da execução>" no Monte & Umidade).
 *
 * Dois modos:
 *  - automático (sem `videos`): busca no servidor as mídias do dono e cuida da lista sozinho;
 *  - controlado (com `videos`): a tela guarda os ids (ex.: rascunho do Lançamento Manual).
 *
 * O vídeo sobe como arquivo (não em JSON) para /operations/evidence/video, até 40 MB.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Trash2, Video } from 'lucide-react';
import { api } from '../../api/client';
import { EVIDENCE_CATEGORIES, EvidenceCategory, LiveCameraModal } from '../patio-overview/LiveCameraModal';

export interface MidiaEvidencia {
  id: string;
  tipo: 'foto' | 'video';
  categoria: string;
  observacao: string;
  capturadaEm: string;
  dataUrl?: string | null;
}

export const LIMITE_VIDEO_MB = 40;

const novoId = (prefixo: string) => `${prefixo}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const horaBR = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/** iPhone às vezes manda o arquivo sem tipo: adivinha pela extensão. */
function tipoDoVideo(arquivo: File): string {
  if (arquivo.type) return arquivo.type;
  const ext = arquivo.name.split('.').pop()?.toLowerCase();
  return ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : ext === '3gp' ? 'video/3gpp' : 'video/mp4';
}

export async function enviarVideo(
  arquivo: File,
  dono: { processoId: string | null; rua: string },
  categoria: string,
  observacao: string,
): Promise<MidiaEvidencia> {
  if (arquivo.size > LIMITE_VIDEO_MB * 1024 * 1024) {
    throw new Error(`Vídeo muito grande (${(arquivo.size / 1024 / 1024).toFixed(0)} MB). O limite é ${LIMITE_VIDEO_MB} MB: grave um vídeo mais curto.`);
  }
  const meta: MidiaEvidencia = { id: novoId('video'), tipo: 'video', categoria, observacao, capturadaEm: new Date().toISOString() };
  const q = new URLSearchParams({
    id: meta.id, rua: dono.rua, categoria, observacao, capturadaEm: meta.capturadaEm,
    ...(dono.processoId ? { processoId: dono.processoId } : {}),
  });
  const res = await fetch(`/api/operations/evidence/video?${q}`, {
    method: 'POST', body: arquivo, credentials: 'same-origin', headers: { 'Content-Type': tipoDoVideo(arquivo) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(typeof err?.error === 'string' ? err.error
      : res.status === 413 ? `Vídeo muito grande. O limite é ${LIMITE_VIDEO_MB} MB.` : `Não foi possível enviar o vídeo (HTTP ${res.status}).`);
  }
  return meta;
}

interface Props {
  dono: { processoId: string | null; rua: string };
  /** Também mostra/tira fotos aqui (Monte & Umidade). Na Rua e no Manual as fotos já têm o quadro delas. */
  comFotos?: boolean;
  /** Modo controlado: lista de vídeos guardada pela tela. */
  videos?: MidiaEvidencia[];
  onAdicionado?: (m: MidiaEvidencia) => void;
  onExcluido?: (id: string) => void;
  titulo?: string;
  /** Muda o número (1, 2, 3...) para abrir a câmera por um botão de fora (ex.: "Tirar Foto" do Monte & Umidade). */
  abrirCamera?: number;
  /** Texto da lista vazia diz que é obrigatório (ex.: Monte só finaliza com foto ou vídeo). */
  obrigatoria?: string;
}

export const MidiasEvidencia: React.FC<Props> = ({ dono, comFotos = false, videos, onAdicionado, onExcluido, titulo, abrirCamera, obrigatoria }) => {
  const controlado = videos !== undefined;
  const [lista, setLista] = useState<MidiaEvidencia[]>([]);
  const [carregando, setCarregando] = useState(!controlado);
  const [enviando, setEnviando] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [categoria, setCategoria] = useState<EvidenceCategory>(EVIDENCE_CATEGORIES[0]);
  const [observacao, setObservacao] = useState('');
  const [camera, setCamera] = useState(false);
  const [confirmaId, setConfirmaId] = useState<string | null>(null);
  const [vendoFoto, setVendoFoto] = useState<MidiaEvidencia | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (comFotos && abrirCamera) setCamera(true); }, [comFotos, abrirCamera]);

  const carregar = useCallback(async () => {
    if (controlado) return;
    setCarregando(true);
    try {
      const q = new URLSearchParams({ midia: comFotos ? 'todas' : 'video', ...(dono.processoId ? { processoId: dono.processoId } : { rua: dono.rua }) });
      setLista(await api.get<MidiaEvidencia[]>(`/operations/evidence?${q}`));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as evidências.');
    } finally {
      setCarregando(false);
    }
  }, [controlado, comFotos, dono.processoId, dono.rua]);

  useEffect(() => { void carregar(); }, [carregar]);

  const itens = controlado ? videos : lista;

  const aoEscolherVideo = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(ev.target.files ?? []);
    ev.target.value = '';
    for (const arquivo of arquivos) {
      setEnviando(n => n + 1); setErro(null);
      try {
        const meta = await enviarVideo(arquivo, dono, categoria, observacao.trim());
        if (controlado) onAdicionado?.(meta); else setLista(l => [meta, ...l]);
      } catch (e) {
        setErro(e instanceof Error ? e.message : 'Falha ao enviar o vídeo.');
      } finally {
        setEnviando(n => n - 1);
      }
    }
  };

  const aoTirarFoto = async (dataUrl: string, timestamp: string, location: string, cat: EvidenceCategory, obs: string) => {
    const meta: MidiaEvidencia = { id: novoId('foto'), tipo: 'foto', categoria: cat, observacao: obs, capturadaEm: timestamp, dataUrl };
    setEnviando(n => n + 1); setErro(null);
    try {
      await api.post('/operations/evidence', {
        id: meta.id, processoId: dono.processoId, rua: dono.rua, categoria: cat, observacao: obs, dataUrl, localizacao: location, capturadaEm: timestamp,
      });
      setLista(l => [meta, ...l]);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao enviar a foto.');
    } finally {
      setEnviando(n => n - 1);
    }
  };

  const excluir = async (id: string) => {
    setConfirmaId(null);
    try {
      await api.del(`/operations/evidence/${encodeURIComponent(id)}`);
    } catch (e) {
      // Já apagado no servidor: tira da tela do mesmo jeito.
      if (!(e instanceof Error && /não encontrada/i.test(e.message))) { setErro(e instanceof Error ? e.message : 'Falha ao excluir.'); return; }
    }
    if (controlado) onExcluido?.(id); else setLista(l => l.filter(m => m.id !== id));
    if (vendoFoto?.id === id) setVendoFoto(null);
  };

  const nVideos = itens.filter(m => m.tipo === 'video').length;
  const nFotos = itens.length - nVideos;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <p className="mr-auto text-xs font-black text-sky-200">
          {titulo ?? (comFotos ? 'Fotos e vídeos de evidência' : 'Vídeos de evidência')}
          <span className="ml-1 font-bold text-slate-400">
            ({comFotos ? `${nFotos} foto(s), ` : ''}{nVideos} vídeo(s))
          </span>
        </p>
        <label className="text-xs font-bold uppercase text-slate-400">Categoria
          <select value={categoria} onChange={e => setCategoria(e.target.value as EvidenceCategory)}
            className="mt-0.5 block rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white">
            {EVIDENCE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="min-w-[160px] flex-1 text-xs font-bold uppercase text-slate-400">Observação (opcional)
          <input value={observacao} onChange={e => setObservacao(e.target.value)}
            className="mt-0.5 block w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white" />
        </label>
        {comFotos && (
          <button type="button" onClick={() => setCamera(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-xs font-black text-white hover:bg-sky-600">
            <Camera className="h-4 w-4" /> Tirar foto
          </button>
        )}
        <button type="button" onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 px-3 py-2 text-xs font-black text-white hover:bg-violet-600">
          <Video className="h-4 w-4" /> Gravar vídeo
        </button>
        <input ref={inputRef} type="file" accept="video/*" capture="environment" multiple className="hidden" onChange={aoEscolherVideo} />
      </div>
      <p className="text-xs text-slate-500">Vídeo de até {LIMITE_VIDEO_MB} MB (cerca de 1 minuto no celular).</p>

      {erro && <p className="text-xs text-rose-300">{erro}</p>}

      {carregando ? (
        <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</p>
      ) : itens.length === 0 && enviando === 0 ? (
        obrigatoria
          ? <p className="text-xs font-bold text-rose-300">Nenhum{comFotos ? 'a foto ou' : ''} vídeo ainda — {obrigatoria}</p>
          : <p className="text-xs text-slate-500">Nenhum{comFotos ? 'a foto ou' : ''} vídeo ainda (opcional).</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {itens.map(m => (
            <div key={m.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
              {m.tipo === 'video' ? (
                <video controls playsInline preload="metadata" className="h-44 w-full bg-black object-contain"
                  src={`/api/operations/evidence/${encodeURIComponent(m.id)}/arquivo`} />
              ) : (
                <button type="button" onClick={() => setVendoFoto(m)} className="block w-full" aria-label={`Ver foto ${m.categoria}`}>
                  {m.dataUrl ? <img src={m.dataUrl} alt={`Foto ${m.categoria}`} className="h-44 w-full object-cover" />
                    : <div className="flex h-44 items-center justify-center text-xs text-slate-500">Foto</div>}
                </button>
              )}
              <div className="space-y-1 p-2 text-xs text-slate-300">
                <p><b className="text-sky-300">{m.tipo === 'video' ? 'Vídeo' : 'Foto'} • {m.categoria}</b> • {horaBR(m.capturadaEm)}</p>
                {m.observacao && <p className="truncate text-slate-400" title={m.observacao}>{m.observacao}</p>}
                {confirmaId === m.id ? (
                  <span className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => excluir(m.id)} className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-black text-white hover:bg-rose-500">Sim, excluir</button>
                    <button type="button" onClick={() => setConfirmaId(null)} className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-200">Não</button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setConfirmaId(m.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/20">
                    <Trash2 className="h-3.5 w-3.5" /> Excluir {m.tipo === 'video' ? 'vídeo' : 'foto'}
                  </button>
                )}
              </div>
            </div>
          ))}
          {enviando > 0 && (
            <div className="flex h-44 items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 text-xs text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Enviando...
            </div>
          )}
        </div>
      )}

      {vendoFoto?.dataUrl && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" onClick={() => setVendoFoto(null)}>
          <img src={vendoFoto.dataUrl} alt={`Foto ${vendoFoto.categoria}`} className="max-h-[90vh] max-w-full object-contain" />
        </div>
      )}

      {comFotos && (
        <LiveCameraModal isOpen={camera} rua={dono.rua} onCapture={aoTirarFoto} onClose={() => setCamera(false)} />
      )}
    </div>
  );
};
