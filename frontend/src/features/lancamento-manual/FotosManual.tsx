/**
 * FotosManual — fotos do Lançamento Manual iguais às da rua: miniaturas, toque
 * para abrir grande (com anterior/próxima) e "Excluir foto" para QUALQUER perfil
 * (quem tirou uma foto ruim apaga sozinho).
 *
 * O rascunho guarda só os dados da foto; a imagem fica no servidor e é buscada
 * pelos ids. A foto recém-tirada já aparece na hora (cache local).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, Loader2, Trash2, X, ZoomIn } from 'lucide-react';
import { api } from '../../api/client';
import type { FotoManual } from './lancamentoManualEngine';

/** Imagens já carregadas/tiradas nesta aba (id → dataUrl). */
const cacheImagens = new Map<string, string>();
export const guardarImagemManual = (id: string, dataUrl: string) => { cacheImagens.set(id, dataUrl); };

const horaFoto = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

export const FotosManual: React.FC<{
  fotos: FotoManual[];
  enviando: number;
  onExcluir: (id: string) => void;
}> = ({ fotos, enviando, onExcluir }) => {
  const [, setVersao] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [vendoId, setVendoId] = useState<string | null>(null);
  const [confirmaId, setConfirmaId] = useState<string | null>(null);

  // Busca no servidor as imagens que ainda não estão em cache.
  const faltando = useMemo(() => fotos.map(f => f.id).filter(id => !cacheImagens.has(id)), [fotos]);
  const chaveFaltando = faltando.join(',');
  useEffect(() => {
    if (!chaveFaltando) return;
    let ativo = true;
    setCarregando(true);
    setFalhou(false);
    api.get<{ id: string; dataUrl: string }[]>(`/operations/evidence?ids=${encodeURIComponent(chaveFaltando)}`)
      .then(lista => {
        lista.forEach(f => cacheImagens.set(f.id, f.dataUrl));
        if (ativo) setVersao(v => v + 1);
      })
      .catch(() => { if (ativo) setFalhou(true); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [chaveFaltando]);

  const indice = fotos.findIndex(f => f.id === vendoId);
  const vendo = indice >= 0 ? fotos[indice] : null;

  useEffect(() => {
    if (!vendo) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && indice > 0) setVendoId(fotos[indice - 1].id);
      if (e.key === 'ArrowRight' && indice < fotos.length - 1) setVendoId(fotos[indice + 1].id);
      if (e.key === 'Escape') { e.stopImmediatePropagation(); setVendoId(null); }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [vendo, indice, fotos]);

  const excluir = (id: string) => {
    setConfirmaId(null);
    if (vendoId === id) {
      const proxima = fotos[indice + 1] ?? fotos[indice - 1];
      setVendoId(proxima && proxima.id !== id ? proxima.id : null);
    }
    cacheImagens.delete(id);
    onExcluir(id);
  };

  const miniatura = (f: FotoManual, grande?: boolean) => {
    const src = cacheImagens.get(f.id);
    if (src) {
      return <img src={src} alt={`Foto ${f.categoria}`}
        className={grande ? 'max-h-[70vh] max-w-full object-contain' : 'h-32 w-full object-cover'} />;
    }
    return (
      <div className={`flex items-center justify-center bg-slate-900 text-slate-500 ${grande ? 'h-64 w-full' : 'h-32 w-full'}`}>
        {carregando ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImageOff className="h-5 w-5" />}
      </div>
    );
  };

  const botaoExcluir = (f: FotoManual, compacto?: boolean) => confirmaId === f.id ? (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={() => excluir(f.id)}
        className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-rose-500">Sim, excluir</button>
      <button type="button" onClick={() => setConfirmaId(null)}
        className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-200">Não</button>
    </span>
  ) : (
    <button type="button" onClick={() => setConfirmaId(f.id)}
      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/20">
      <Trash2 className="h-3.5 w-3.5" /> {compacto ? 'Excluir' : 'Excluir foto'}
    </button>
  );

  if (fotos.length === 0 && enviando === 0) {
    return <p className="text-xs text-slate-500">Nenhuma foto ainda (opcional).</p>;
  }

  return (
    <>
      {falhou && <p className="mb-1 text-xs text-rose-300">Não foi possível carregar as imagens. Verifique a conexão.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {fotos.map(f => (
          <div key={f.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
            <button type="button" onClick={() => setVendoId(f.id)} className="group relative block w-full" aria-label={`Ver foto ${f.categoria}`}>
              {miniatura(f)}
              <span className="absolute inset-0 hidden items-center justify-center bg-black/40 group-hover:flex">
                <ZoomIn className="h-6 w-6 text-white" />
              </span>
            </button>
            <div className="space-y-1 p-2 text-[11px] text-slate-300">
              <p><b className="text-sky-300">{f.categoria}</b> • {horaFoto(f.capturadaEm)}</p>
              {f.observacao && <p className="truncate text-slate-400" title={f.observacao}>{f.observacao}</p>}
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button type="button" onClick={() => setVendoId(f.id)}
                  className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/20">Ver</button>
                {botaoExcluir(f, true)}
              </div>
            </div>
          </div>
        ))}
        {enviando > 0 && (
          <div className="flex h-32 items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 text-xs text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin" /> Enviando foto...
          </div>
        )}
      </div>

      {vendo && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true"
          onClick={() => setVendoId(null)}>
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
              <div>
                <p className="text-sm font-black text-white">{vendo.categoria}</p>
                <p className="text-xs text-slate-400">{horaFoto(vendo.capturadaEm)} • {indice + 1} de {fotos.length}</p>
              </div>
              <div className="flex items-center gap-2">
                {botaoExcluir(vendo)}
                <button type="button" onClick={() => setVendoId(null)} aria-label="Fechar visualização"
                  className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"><X className="h-5 w-5" /></button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center gap-2 bg-black p-2 sm:gap-4 sm:p-4">
              <button type="button" disabled={indice <= 0} onClick={() => setVendoId(fotos[indice - 1]?.id ?? null)}
                aria-label="Foto anterior" className="rounded-lg p-2 text-white hover:bg-slate-800 disabled:opacity-30">
                <ChevronLeft className="h-6 w-6" />
              </button>
              {miniatura(vendo, true)}
              <button type="button" disabled={indice >= fotos.length - 1} onClick={() => setVendoId(fotos[indice + 1]?.id ?? null)}
                aria-label="Próxima foto" className="rounded-lg p-2 text-white hover:bg-slate-800 disabled:opacity-30">
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>
            {vendo.observacao && (
              <div className="border-t border-slate-800 px-4 py-3 text-xs text-slate-300">Observação: {vendo.observacao}</div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
