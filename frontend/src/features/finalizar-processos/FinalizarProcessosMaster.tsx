/**
 * <FinalizarProcessosMaster /> — aba do Master para encerrar de uma vez os
 * processos que os apontadores esqueceram abertos. Isolado: usa só
 * /api/finalizar-processos.
 */
import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, CheckSquare, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';

interface Aberto {
  id: string; numeroProcesso: string; cliente: string; cacamba: string; rua: string; galpao: string | null;
  pesoKg: number; status: string; criadoEm: string; pessoas: number; sessoesAbertas: number; ultimaAtividade: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const agoraInput = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const campo = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white';

export const FinalizarProcessosMaster: React.FC = () => {
  const [lista, setLista] = useState<Aberto[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [fim, setFim] = useState(agoraInput());
  const [motivo, setMotivo] = useState('Apontador esqueceu de finalizar');
  const [carregando, setCarregando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const carregar = async () => {
    setCarregando(true); setErro(null);
    try { const l = await api.get<Aberto[]>('/finalizar-processos'); setLista(l); setSel(new Set(l.map(p => p.id))); }
    catch (e) { setErro((e as Error).message); }
    finally { setCarregando(false); }
  };
  useEffect(() => { void carregar(); }, []);

  const todos = lista.length > 0 && sel.size === lista.length;
  const alternar = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const finalizar = async () => {
    setErro(null); setOk(null);
    if (motivo.trim().length < 5) { setErro('Informe o motivo (mín. 5 letras).'); return; }
    if (!window.confirm(`Finalizar ${sel.size} processo(s)? As pessoas que ainda estão trabalhando neles terão a hora encerrada em ${fim.replace('T', ' ')}.`)) return;
    setEnviando(true);
    try {
      const r = await api.post<{ finalizados: number }>('/finalizar-processos', { ids: [...sel], motivo: motivo.trim(), fim: new Date(fim).toISOString() });
      setOk(`${r.finalizados} processo(s) finalizado(s). As ruas ficaram livres e os dados foram para Ruas Finalizadas.`);
      await carregar();
    } catch (e) { setErro((e as Error).message); }
    finally { setEnviando(false); }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-emerald-500/40 bg-slate-950/90 p-5 text-white shadow-xl">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black"><CheckSquare className="h-5 w-5 text-emerald-400" /> Finalizar processos esquecidos (somente Master)</h2>
          <p className="text-xs text-slate-400">Encerra os processos ainda abertos e a hora de quem estava neles, no horário que você escolher. Fica registrado na auditoria.</p>
        </div>
        <button type="button" onClick={() => void carregar()} className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold">
          <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} /> Atualizar
        </button>
      </div>

      {erro && <p className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-bold text-rose-200"><AlertTriangle className="h-4 w-4" />{erro}</p>}
      {ok && <p className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-200"><CheckCircle2 className="h-4 w-4" />{ok}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-xs">
          <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
            <tr>
              <th className="px-2 py-2"><input type="checkbox" checked={todos} disabled={!lista.length} onChange={() => setSel(todos ? new Set() : new Set(lista.map(p => p.id)))} /></th>
              <th className="px-2 py-2 text-left">Processo</th><th className="px-2 py-2 text-left">Rua</th><th className="px-2 py-2 text-left">Galpão</th>
              <th className="px-2 py-2 text-left">Cliente</th><th className="px-2 py-2 text-left">Status</th><th className="px-2 py-2 text-left">Aberto em</th>
              <th className="px-2 py-2 text-left">Último movimento</th><th className="px-2 py-2 text-right">Pessoas trabalhando</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(p => (
              <tr key={p.id} onClick={() => alternar(p.id)} className="cursor-pointer border-t border-slate-800/70 hover:bg-slate-900/60">
                <td className="px-2 py-2 text-center"><input type="checkbox" checked={sel.has(p.id)} onChange={() => alternar(p.id)} onClick={e => e.stopPropagation()} /></td>
                <td className="px-2 py-2 font-black text-emerald-300">#{p.numeroProcesso}</td>
                <td className="px-2 py-2 font-bold">{p.rua}</td>
                <td className="px-2 py-2">{p.galpao ?? '—'}</td>
                <td className="px-2 py-2">{p.cliente}</td>
                <td className="px-2 py-2">{p.status === 'PAUSADO' ? 'Pausado' : 'Em andamento'}</td>
                <td className="px-2 py-2">{dataHora(p.criadoEm)}</td>
                <td className="px-2 py-2">{dataHora(p.ultimaAtividade)}</td>
                <td className="px-2 py-2 text-right font-mono">{p.sessoesAbertas}</td>
              </tr>
            ))}
            {!lista.length && !carregando && (
              <tr><td colSpan={9} className="px-2 py-8 text-center text-emerald-300">Nenhum processo aberto. Tudo finalizado! ✅</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {lista.length > 0 && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <label className="text-[10px] font-bold uppercase text-slate-400">Encerrar a hora em
            <input type="datetime-local" value={fim} max={agoraInput()} onChange={e => setFim(e.target.value)} className={`mt-1 block ${campo}`} />
          </label>
          <label className="min-w-[240px] flex-1 text-[10px] font-bold uppercase text-slate-400">Motivo
            <input value={motivo} onChange={e => setMotivo(e.target.value)} className={`mt-1 block w-full ${campo}`} />
          </label>
          <button type="button" onClick={() => void finalizar()} disabled={!sel.size || enviando}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-black hover:bg-emerald-500 disabled:opacity-40">
            <CheckSquare className="h-4 w-4" /> {enviando ? 'Finalizando...' : `Finalizar ${sel.size} processo(s)`}
          </button>
        </div>
      )}
    </section>
  );
};
