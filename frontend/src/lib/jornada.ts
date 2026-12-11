/**
 * jornada.ts — trava contra hora que atravessa a noite.
 *
 * Regra do Renan (11/12/2026): ninguém trabalha de um dia para o outro. Quando chega o
 * fim do expediente as horas são paradas e, no dia seguinte, o apontador dá Start de novo.
 * Então uma hora (entrada de colaborador, execução de Monte/Umidade) que começou num dia
 * e só foi parada em OUTRO dia foi esquecida aberta: ela conta só até o fim da jornada
 * (16:13) do dia em que começou. Hora extra no MESMO dia continua valendo.
 *
 * Puro: não grava nada no banco. Horário local do aparelho (Brasília).
 */
import type { AlocacaoOperador } from '../services/sessionAllocationEngine';

export const JORNADA = { inicio: '06:25', fim: '16:13', almocoMin: 60 } as const;
export const MOTIVO_FIM_AUTOMATICO = 'Fim de expediente (automático)';

const [FIM_H, FIM_M] = JORNADA.fim.split(':').map(Number);

export const diaLocal = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const mesmoDia = (a: number, b: number) => diaLocal(a) === diaLocal(b);

/** Até quando uma hora que começou em `iniMs` pode contar se não foi parada no mesmo dia. */
export function limiteDoDia(iniMs: number): number {
  const d = new Date(iniMs);
  const fimJornada = new Date(d.getFullYear(), d.getMonth(), d.getDate(), FIM_H, FIM_M).getTime();
  if (iniMs < fimJornada) return fimJornada;
  // Começou depois do expediente (hora extra): no máximo até o fim desse mesmo dia.
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59).getTime();
}

/** Fim que vale para o cálculo: o real se foi no mesmo dia; senão, o fim da jornada do dia do início. */
export function fimEfetivo(iniMs: number, fimMs: number): number {
  if (!Number.isFinite(iniMs) || !Number.isFinite(fimMs) || fimMs <= iniMs) return fimMs;
  if (mesmoDia(iniMs, fimMs)) return fimMs;
  return Math.min(fimMs, limiteDoDia(iniMs));
}

/** A hora passou a noite? (fim — ou agora, se aberta — em outro dia) */
export function atravessouANoite(iniMs: number, fimMs: number): boolean {
  return Number.isFinite(iniMs) && Number.isFinite(fimMs) && fimMs > iniMs && !mesmoDia(iniMs, fimMs);
}

/**
 * Cópia das entradas com a trava aplicada (só para cálculo/tela):
 *  - entrada aberta de um dia anterior → parada no fim da jornada daquele dia;
 *  - entrada encerrada em outro dia → conta até o fim da jornada do dia em que começou.
 */
export function limitarEntradasAJornada<T extends AlocacaoOperador>(alocacoes: T[], agoraMs = Date.now()): T[] {
  let mudou = false;
  const saida = alocacoes.map(a => {
    const ini = new Date(a.data_hora_inicio).getTime();
    const fimReal = a.data_hora_fim ? new Date(a.data_hora_fim).getTime() : agoraMs;
    if (!atravessouANoite(ini, fimReal)) return a;
    mudou = true;
    const fim = new Date(fimEfetivo(ini, fimReal)).toISOString();
    if (a.data_hora_fim) return { ...a, data_hora_fim: fim };
    return { ...a, data_hora_fim: fim, status: 'PAUSADO' as const, motivo_parada: MOTIVO_FIM_AUTOMATICO };
  });
  return mudou ? saida : alocacoes;
}

/**
 * Trava que GRAVA (usada pelo apontamento): só mexe em entrada AINDA ABERTA que começou
 * num dia anterior — para ela no fim da jornada daquele dia, com motivo automático.
 * Entradas já encerradas não são alteradas (correção delas é do Master).
 */
export function pararHorasDeOutroDia<T extends AlocacaoOperador>(alocacoes: T[], agoraMs = Date.now()): T[] {
  let mudou = false;
  const saida = alocacoes.map(a => {
    if (a.data_hora_fim) return a;
    const ini = new Date(a.data_hora_inicio).getTime();
    if (!atravessouANoite(ini, agoraMs)) return a;
    mudou = true;
    return {
      ...a,
      data_hora_fim: new Date(fimEfetivo(ini, agoraMs)).toISOString(),
      status: 'PAUSADO' as const,
      motivo_parada: MOTIVO_FIM_AUTOMATICO,
    };
  });
  return mudou ? saida : alocacoes;
}

/** Aplica a trava num snapshot de /operations (qualquer formato com `alocacoes`). */
export function limitarSnapshot<T>(snap: T, agoraMs = Date.now()): T {
  const s = snap as unknown as { alocacoes?: AlocacaoOperador[] };
  if (!s || !Array.isArray(s.alocacoes)) return snap;
  return { ...(snap as object), alocacoes: limitarEntradasAJornada(s.alocacoes, agoraMs) } as T;
}

/**
 * Trechos de trabalho [ini, fim] com a trava: cada trecho que passa para outro dia
 * conta só até o fim da jornada do dia em que começou.
 */
export function minutosSemNoite(trechos: [number, number][]): number {
  return trechos.reduce((t, [a, b]) => {
    const f = fimEfetivo(a, b);
    return Number.isFinite(a) && Number.isFinite(f) && f > a ? t + (f - a) / 60_000 : t;
  }, 0);
}
