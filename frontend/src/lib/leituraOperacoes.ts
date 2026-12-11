/**
 * Leitura econômica da operação (GET /api/operations) — poupa o banco gratuito.
 *
 * 1. Compartilhada: telas que pedem os dados ao mesmo tempo (o BI tem 3 painéis)
 *    usam UMA só leitura (reaproveitada por até 10 s).
 * 2. Pausa quando a tela não está visível (celular bloqueado, outra aba, app em
 *    segundo plano) e lê de novo assim que a pessoa volta.
 */
import { api } from '../api/client';
import { limitarSnapshot } from './jornada';

const REUSO_MS = 10_000;
let ultima: { em: number; promessa: Promise<unknown> } | null = null;

export function lerOperacoes<T>(): Promise<T> {
  const agora = Date.now();
  if (ultima && agora - ultima.em < REUSO_MS) return ultima.promessa as Promise<T>;
  // Trava: hora esquecida aberta de um dia para o outro conta só até o fim da jornada.
  const promessa = api.get<T>('/operations').then(d => limitarSnapshot(d));
  ultima = { em: agora, promessa };
  promessa.catch(() => { if (ultima?.promessa === promessa) ultima = null; });
  return promessa;
}

/** Roda `ler` agora e a cada `intervaloMs`, só com a tela visível. Devolve a função de parar. */
export function leituraPeriodica(ler: () => void, intervaloMs: number): () => void {
  const visivel = () => typeof document === 'undefined' || document.visibilityState === 'visible';
  ler();
  const t = window.setInterval(() => { if (visivel()) ler(); }, intervaloMs);
  const aoVoltar = () => { if (visivel()) ler(); };
  document.addEventListener('visibilitychange', aoVoltar);
  return () => {
    window.clearInterval(t);
    document.removeEventListener('visibilitychange', aoVoltar);
  };
}
