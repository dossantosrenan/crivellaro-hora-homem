import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, AlertCircle, Save, RotateCcw } from 'lucide-react';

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

export const LiveCameraModal: React.FC<LiveCameraModalProps> = ({
  isOpen,
  rua,
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<EvidenceCategory>(EVIDENCE_CATEGORIES[0]);
  const [observation, setObservation] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setCategory(EVIDENCE_CATEGORIES[0]);
    setObservation('');
    setPendingPhoto(null);
    let active = true;

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(stream => {
        if (!active) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        if (active) {
          setError(
            'Câmera indisponível ou permissão negada. Por segurança, anexar arquivos da galeria está bloqueado.'
          );
        }
      });

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTakePhoto = () => {
    const video = videoRef.current;
    if (!video) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const timestamp = new Date().toLocaleString('pt-BR');
    const finish = (loc: string) => {
      // Stamp evidence watermark directly on the captured photo
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(0, canvas.height - 56, canvas.width, 56);
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`CRIVELLARO • RUA ${rua} • ${timestamp}`, 16, canvas.height - 30);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '14px sans-serif';
      ctx.fillText(`LOCAL: ${loc}`, 16, canvas.height - 10);

      setPendingPhoto({
        dataUrl: canvas.toDataURL('image/jpeg', 0.9),
        timestamp,
        location: loc,
      });
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        pos => finish(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`),
        () => finish(`Pátio • Rua ${rua} (GPS indisponível)`),
        { timeout: 2500 }
      );
    } else {
      finish(`Pátio • Rua ${rua}`);
    }
  };

  const handleSaveEvidence = () => {
    if (!pendingPhoto) return;
    onCapture(
      pendingPhoto.dataUrl,
      pendingPhoto.timestamp,
      pendingPhoto.location,
      category,
      observation.trim()
    );
    setPendingPhoto(null);
    setObservation('');
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-950 border border-sky-500/40 rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-sky-400" />
            <span className="text-sm font-black text-white">
              Câmera Ao Vivo — Rua {rua} (Sem Anexo)
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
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
              {EVIDENCE_CATEGORIES.map(option => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>

          {error ? (
            <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : pendingPhoto ? (
            <img
              src={pendingPhoto.dataUrl}
              alt={`Prévia da evidência ${category} da Rua ${rua}`}
              className="w-full rounded-2xl bg-black aspect-video object-contain"
            />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full rounded-2xl bg-black aspect-video object-cover"
            />
          )}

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

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
            >
              Cancelar
            </button>
            {!error && !pendingPhoto && (
              <button
                type="button"
                onClick={handleTakePhoto}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black"
              >
                <Camera className="w-4 h-4" />
                <span>Capturar Evidência</span>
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
