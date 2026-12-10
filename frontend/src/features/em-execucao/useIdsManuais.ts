import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { EVENTO_PROCESSO_LANCADO } from '../../hooks/useProcessSessions';

/** IDs dos processos lançados à mão (Manual). Relê quando um processo manual é lançado. */
export function useIdsManuais(ativo = true) {
  const [ids, setIds] = useState<Set<string> | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const ler = () => api.get<{ ids: string[] }>('/operations/lancamento-manual/processos')
      .then(r => { if (vivo) { setIds(new Set(r.ids)); setErro(null); } })
      .catch(e => { if (vivo) setErro(e instanceof Error ? e.message : 'Não foi possível ler os lançamentos manuais.'); });
    void ler();
    window.addEventListener(EVENTO_PROCESSO_LANCADO, ler);
    return () => { vivo = false; window.removeEventListener(EVENTO_PROCESSO_LANCADO, ler); };
  }, [ativo]);
  return { ids, erro };
}
