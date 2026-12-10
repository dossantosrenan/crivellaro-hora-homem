import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { RuaStart } from './inicioPeloStart';

/** Starts das ruas (vêm do banco central, iguais em todos os aparelhos). */
export function useRuasStart() {
  const [starts, setStarts] = useState<RuaStart[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    try {
      setStarts(await api.get<RuaStart[]>('/operations/ruas-start'));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler os starts das ruas.');
    }
  }, []);

  useEffect(() => {
    void recarregar();
    const ler = () => { if (document.visibilityState === 'visible') void recarregar(); };
    const t = window.setInterval(ler, 60_000);
    document.addEventListener('visibilitychange', ler);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', ler); };
  }, [recarregar]);

  const iniciar = useCallback(async (ruas: string[], galpao: string | null) => {
    const r = await api.post<{ criados: RuaStart[]; ignoradas: string[] }>('/operations/ruas-start', { ruas, galpao });
    setStarts(prev => [...prev, ...r.criados]);
    return r;
  }, []);

  const vincular = useCallback((startId: string, processoId: string) => {
    setStarts(prev => prev.map(s => (s.id === startId ? { ...s, status: 'USADO', processo_id: processoId } : s)));
    api.post(`/operations/ruas-start/${encodeURIComponent(startId)}/vincular`, { processoId })
      .catch(e => setErro(e instanceof Error ? e.message : 'Falha ao ligar o start ao processo.'));
  }, []);

  const cancelar = useCallback(async (startId: string) => {
    await api.del(`/operations/ruas-start/${encodeURIComponent(startId)}`);
    setStarts(prev => prev.filter(s => s.id !== startId));
  }, []);

  return { starts, erro, iniciar, vincular, cancelar };
}
