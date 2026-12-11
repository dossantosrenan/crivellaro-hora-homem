/**
 * Quem está em cada galpão hoje (GET /api/operations/colaboradores-galpao/hoje).
 * Uma leitura compartilhada entre a aba Colaboradores e as sugestões do "Adicionar colaborador".
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';

export interface RefTrecho { tipo: 'SESSAO' | 'PRESENCA' | 'EXECUCAO'; id: string; processoId?: string; rua?: string }

export interface TrechoDia {
  galpao: string; onde: string; inicio: string; fim: string | null; minutos: number;
  tipo: PessoaHoje['tipo'];
  /** De onde veio (sessão da rua, presença no galpão, execução do Monte/Umidade). */
  ref: RefTrecho | null;
  inicioReal: string;
  fimReal: string | null;
  status: string | null;
  motivo: string | null;
  /** Ficou aberta de um dia para o outro: conta só até 16:13 do dia em que começou. */
  cortadoNaNoite: boolean;
}

export interface PessoaHoje {
  chave: string;
  nome: string;
  galpao: string;
  situacao: 'TRABALHANDO' | 'PARADO';
  onde: string;
  tipo: 'RUA' | 'MANUAL' | 'MONTE' | 'UMIDADE' | 'GALPAO';
  motivo: string | null;
  desde: string;
  minutos: number;
  porGalpao: Record<string, number>;
  presencaId: string | null;
  trechos: TrechoDia[];
}

export interface ColaboradoresHoje {
  data: string;
  agora: string;
  jornada: { inicio: string; fim: string; almocoMin: number; minutos: number };
  galpoes: string[];
  pessoas: PessoaHoje[];
  /** Quem trabalhou nos últimos 7 dias e ainda não apareceu hoje (último galpão). */
  recentes?: { chave: string; nome: string; galpao: string }[];
}

const ROTA = '/operations/colaboradores-galpao';
const EVENTO = 'crivellaro:colaboradores-hoje';
const INTERVALO_MS = 60_000;

let cache: { em: number; p: Promise<ColaboradoresHoje> } | null = null;

function ler(forcar = false): Promise<ColaboradoresHoje> {
  if (!cache || forcar || Date.now() - cache.em > 20_000) {
    const p = api.get<ColaboradoresHoje>(`${ROTA}/hoje`);
    cache = { em: Date.now(), p };
    p.catch(() => { cache = null; });
  }
  return cache.p;
}

/** Lê de novo e avisa todas as telas (depois de transferir, parar, adicionar...). */
export function atualizarColaboradoresHoje() {
  cache = null;
  window.dispatchEvent(new Event(EVENTO));
}

export function useColaboradoresHoje() {
  const [dados, setDados] = useState<ColaboradoresHoje | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback((forcar = false) => {
    ler(forcar)
      .then(d => { setDados(d); setErro(null); })
      .catch(e => setErro(e instanceof Error ? e.message : 'Não foi possível carregar.'));
  }, []);

  useEffect(() => {
    carregar();
    const aoAvisar = () => carregar(true);
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') carregar(true); }, INTERVALO_MS);
    window.addEventListener(EVENTO, aoAvisar);
    return () => { window.clearInterval(t); window.removeEventListener(EVENTO, aoAvisar); };
  }, [carregar]);

  return { dados, erro, recarregar: () => carregar(true) };
}

export const transferirColaboradores = (nomes: string[], destino: string) =>
  api.post<{ ok: true; galpao: string; sessoesFechadas: number }>(`${ROTA}/transferir`, { nomes, destino });

export const pararColaboradores = (nomes: string[], motivo: string) =>
  api.post<{ ok: true; paradas: number }>(`${ROTA}/parar`, { nomes, motivo });

/** 335 → "5h35". */
export const horas = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, '0')}`;
export const horaCurta = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
