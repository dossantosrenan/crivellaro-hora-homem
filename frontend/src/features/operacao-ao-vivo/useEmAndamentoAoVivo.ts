/**
 * useEmAndamentoAoVivo — quantos processos estão abertos agora (banco central).
 * Alimenta o contador "Em Andamento" da tela inicial e do menu, a cada 30 s.
 * Devolve null enquanto não leu (a tela usa o valor antigo como reserva).
 */
import { useEffect, useState } from 'react';
import { api } from '../../api/client';

export function useEmAndamentoAoVivo(ativo: boolean): number | null {
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    if (!ativo) { setTotal(null); return; }
    let vivo = true;
    const ler = () =>
      api.get<{ processos: { status: string }[] }>('/operations')
        .then(d => { if (vivo) setTotal(d.processos.filter(p => p.status !== 'FINALIZADO').length); })
        .catch(() => undefined);
    ler();
    const t = window.setInterval(ler, 30000);
    return () => { vivo = false; window.clearInterval(t); };
  }, [ativo]);

  return total;
}
