/**
 * LiveCameraModal — câmera ao vivo para evidências (sem anexar da galeria).
 *
 * Correção (dez/2026): antes, ao mostrar a prévia o <video> era desmontado e,
 * em "Tirar outra", um <video> novo aparecia SEM a câmera ligada → tela preta e
 * fotos pretas. Agora o <video> fica sempre montado (só é escondido na prévia),
 * a câmera é religada sempre que necessário e a captura só é liberada com
 * imagem real na tela.
 *
 * Melhorias: várias fotos em sequência sem fechar, trocar câmera frontal/traseira,
 * botão "Religar câmera" se o celular bloquear a câmera, GPS lido uma vez ao abrir,
 * foto redimensionada (máx. 1600 px) para salvar mais rápido.
 *
 * Mesmas props e exports de antes — nenhuma outra tela precisa mudar.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, X, AlertCircle, Save, RotateCcw, SwitchCamera, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';

export const EVIDENCE_CATEGORIES = ['CDR', 'BALANÇA', 'CAÇAMBA'] as const;
export type EvidenceCategory = (typeof EVIDENCE_CATEGORIES)[number];

interface PendingPhoto {
  dataUrl: string;
  timestamp: string;
  location: string;
}

interface LiveCameraModalProps {
  isOpen: boolean;
  rua: string;
  onCapture: (
    dataUrl: string,
    timestamp: string,
    location: string,
    category: EvidenceCategory,
    observation: string
  ) => void;
  onClose: () => void;
}

type Lado = 'environment' | 'user';
type EstadoCamera = 'iniciando' | 'pronta' | 'parada' | 'erro';

const LARGURA_MAX = 1600;
const QUALIDADE_JPEG = 0.82;

export const LiveCameraModal: React.FC<LiveCameraModalProps> = ({ isOpen, rua, onCapture, onClose }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const localRef = useRef<string>(`Pátio • Rua ${rua} (GPS indisponível)`);

  const [estado, setEstado] = useState<EstadoCamera>('iniciando');
  const [error, setError] = useState<string | null>(null);
  const [lado, setLado] = useState<Lado>('environment');
  const [temVariasCameras, setTemVariasCameras] = useState(false);
  const [category, setCategory] = useState<EvidenceCategory>(EVIDENCE_CATEGORIES[0]);
  const [observation, setObservation] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto | null>(null);
  const [salvas, setSalvas] = useState(0);
  const [flash, setFlash] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const pararCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  /** Liga o stream atual no <video> e dá play (necessário em iPhone/Android). */
  const conectarVideo = useCallback(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    video.play().catch(() => undefined);
  }, []);

  const ligarCamera = useCallback(async (ladoDesejado: Lado) => {
    pararCamera();
    setEstado('iniciando');
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setEstado('erro');
      setError('Este navegador não permite usar a câmera. Use o Chrome ou o Safari atualizados (endereço com https).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: ladoDesejado }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      // Se o celular desligar a câmera (tela bloqueada, outro app), mostra "Religar".
      stream.getVideoTracks().forEach(t => { t.onended = () => setEstado('parada'); });
      conectarVideo();
      navigator.mediaDevices.enumerateDevices?.()
        .then(d => setTemVariasCameras(d.filter(x => x.kind === 'videoinput').length > 1))
        .catch(() => undefined);
    } catch (e) {
      setEstado('erro');
      const nome = (e as { name?: string })?.name;
      setError(
        nome === 'NotAllowedError'
          ? 'Permissão da câmera negada. Libere a câmera para este site nas configurações do navegador e toque em "Tentar de novo".'
          : nome === 'NotReadableError'
          ? 'A câmera está em uso por outro aplicativo. Feche o outro app e toque em "Tentar de novo".'
          : 'Câmera indisponível. Por segurança, anexar arquivos da galeria está bloqueado.'
      );
    }
  }, [conectarVideo, pararCamera]);

  // Abre/fecha a câmera junto com a janela.
  useEffect(() => {
    if (!isOpen) return;
    setCategory(EVIDENCE_CATEGORIES[0]);
    setObservation('');
    setPendingPhoto(null);
    setSalvas(0);
    setAviso(null);
    localRef.current = `Pátio • Rua ${rua} (GPS indisponível)`;
    ligarCamera(lado);
    // GPS uma vez ao abrir (não atrasa cada foto).
    navigator.geolocation?.getCurrentPosition(
      pos => { localRef.current = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`; },
      () => undefined,
      { timeout: 8000, maximumAge: 60000 }
    );
    return pararCamera;
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Garante que o vídeo volte a mostrar a câmera ao sair da prévia.
  useEffect(() => {
    if (isOpen && !pendingPhoto) conectarVideo();
  }, [isOpen, pendingPhoto, conectarVideo]);

  // Ao voltar para o app (tela desbloqueada), religa se a câmera caiu.
  useEffect(() => {
    if (!isOpen) return;
    const aoVoltar = () => {
      if (document.visibilityState !== 'visible') return;
      const vivo = streamRef.current?.getVideoTracks().some(t => t.readyState === 'live');
      if (!vivo) ligarCamera(lado);
      else conectarVideo();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [isOpen, lado, ligarCamera, conectarVideo]);

  if (!isOpen) return null;

  const trocarCamera = () => {
    const novo: Lado = lado === 'environment' ? 'user' : 'environment';
    setLado(novo);
    ligarCamera(novo);
  };

  const handleTakePhoto = () => {
    const video = videoRef.current;
    if (!video || estado !== 'pronta' || video.videoWidth === 0 || video.readyState < 2) {
      setAviso('A câmera ainda está iniciando. Aguarde a imagem aparecer e toque de novo.');
      return;
    }
    const escala = Math.min(1, LARGURA_MAX / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * escala);
    canvas.height = Math.round(video.videoHeight * escala);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const timestamp = new Date().toLocaleString('pt-BR');
    const local = localRef.current;
    const base = Math.max(14, Math.round(canvas.width / 55));
    const faixa = base * 3.4;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(0, canvas.height - faixa, canvas.width, faixa);
    ctx.fillStyle = '#34d399';
    ctx.font = `bold ${base}px sans-serif`;
    ctx.fillText(`CRIVELLARO • RUA ${rua} • ${category} • ${timestamp}`, base, canvas.height - faixa + base * 1.4);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `${Math.round(base * 0.8)}px sans-serif`;
    ctx.fillText(`LOCAL: ${local}`, base, canvas.height - base * 0.7);

    setFlash(true);
    window.setTimeout(() => setFlash(false), 150);
    setAviso(null);
    setPendingPhoto({ dataUrl: canvas.toDataURL('image/jpeg', QUALIDADE_JPEG), timestamp, location: local });
  };

  const handleSaveEvidence = () => {
    if (!pendingPhoto) return;
    onCapture(pendingPhoto.dataUrl, pendingPhoto.timestamp, pendingPhoto.location, category, observation.trim());
    setSalvas(n => n + 1);
    setPendingPhoto(null); // volta direto para a câmera ao vivo para a próxima foto
    setObservation('');
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-950 border border-sky-500/40 rounded-3xl max-w-xl w-full max-h-[94vh] overflow-y-auto shadow-2xl">
        <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-sky-400" />
            <span className="text-sm font-black text-white">Câmera Ao Vivo — Rua {rua} (Sem Anexo)</span>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white" aria-label="Fechar">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-slate-300">Tipo de evidência</span>
            <select
              value={category}
              onChange={event => setCategory(event.target.value as EvidenceCategory)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-400"
            >
              {EVIDENCE_CATEGORIES.map(option => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>

          {salvas > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-200">
              <CheckCircle2 className="h-4 w-4" /> {salvas} foto(s) salva(s) nesta rua. Pode tirar a próxima.
            </div>
          )}

          {error ? (
            <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 space-y-3">
              <div className="flex items-center gap-2"><AlertCircle className="w-5 h-5 shrink-0" /><span>{error}</span></div>
              <button type="button" onClick={() => ligarCamera(lado)} className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white">
                <RefreshCw className="h-3.5 w-3.5" /> Tentar de novo
              </button>
            </div>
          ) : (
            <div className="relative">
              {/* O vídeo fica SEMPRE montado; na prévia ele só é escondido. */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedData={() => setEstado('pronta')}
                onPlaying={() => setEstado('pronta')}
                className={`w-full rounded-2xl bg-black aspect-video object-cover ${pendingPhoto ? 'hidden' : ''}`}
              />
              {pendingPhoto && (
                <img
                  src={pendingPhoto.dataUrl}
                  alt={`Prévia da evidência ${category} da Rua ${rua}`}
                  className="w-full rounded-2xl bg-black aspect-video object-contain"
                />
              )}
              {!pendingPhoto && estado === 'iniciando' && (
                <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-2xl bg-black/60 text-xs font-bold text-slate-200">
                  <Loader2 className="h-4 w-4 animate-spin" /> Ligando a câmera...
                </div>
              )}
              {!pendingPhoto && estado === 'parada' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-black/70 text-xs font-bold text-slate-200">
                  A câmera foi desligada pelo aparelho.
                  <button type="button" onClick={() => ligarCamera(lado)} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-white">
                    <RefreshCw className="h-3.5 w-3.5" /> Religar câmera
                  </button>
                </div>
              )}
              {!pendingPhoto && temVariasCameras && estado === 'pronta' && (
                <button
                  type="button"
                  onClick={trocarCamera}
                  className="absolute right-2 top-2 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"
                  title="Trocar câmera"
                  aria-label="Trocar câmera"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
              )}
              {flash && <div className="pointer-events-none absolute inset-0 rounded-2xl bg-white/80" />}
            </div>
          )}

          {aviso && <p className="text-xs font-semibold text-amber-300">{aviso}</p>}

          {pendingPhoto && (
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-slate-300">Observações do processo</span>
              <textarea
                value={observation}
                onChange={event => setObservation(event.target.value)}
                placeholder="Digite uma observação sobre esta evidência..."
                rows={3}
                className="w-full resize-y px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
            </label>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
              {salvas > 0 ? 'Concluir' : 'Cancelar'}
            </button>
            {!error && !pendingPhoto && (
              <button
                type="button"
                onClick={handleTakePhoto}
                disabled={estado !== 'pronta'}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Camera className="w-4 h-4" />
                <span>{estado === 'pronta' ? 'Capturar Evidência' : 'Aguardando câmera...'}</span>
              </button>
            )}
            {pendingPhoto && (
              <>
                <button
                  type="button"
                  onClick={() => setPendingPhoto(null)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Tirar outra</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveEvidence}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black"
                >
                  <Save className="w-4 h-4" />
                  <span>Salvar evidência</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
