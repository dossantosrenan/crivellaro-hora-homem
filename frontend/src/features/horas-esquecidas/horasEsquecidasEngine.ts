/**
 * horasEsquecidasEngine.ts — detecta horas que ficaram abertas por esquecimento
 * (colaborador saiu e ninguém clicou em "Parar Hora") e sugere o horário correto de fim.
 *
 * Regra:
 *  - Sessão ATIVA aberta há mais de `limiteHoras` (padrão 12h) = suspeita.
 *  - Fim sugerido = primeiro horário de fim de turno DEPOIS do início,
 *    limitado a início + limiteHoras (protege quem começou depois do turno).
 *
 * Puro: sem tela, sem banco. Testes: node --test src/features/horas-esquecidas/
 */
import type { AlocacaoOperador } from '../../services/sessionAllocationEngine';

export interface ConfigTurno {
  /** "HH:MM" no horário local do aparelho. */
  fimTurno: string;
  limiteHoras: number;
}

export const CONFIG_TURNO_PADRAO: ConfigTurno = { fimTurno: '17:00', limiteHoras: 12 };

export interface HoraEsquecida {
  alocacaoId: string;
  colaborador: string;
  rua: string;
  inicio: string;
  abertaHaMin: number;
  fimSugerido: string;
}

export function validarHorario(hhmm: string): boolean {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  return !!m && Number(m[1]) < 24 && Number(m[2]) < 60;
}

/** Primeiro "fim de turno" depois de `inicioMs`, no fuso local. */
export function proximoFimDeTurno(inicioMs: number, fimTurno: string): number {
  const [h, m] = fimTurno.split(':').map(Number);
  const d = new Date(inicioMs);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= inicioMs) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export function detectarHorasEsquecidas(
  alocacoes: AlocacaoOperador[],
  agoraMs: number = Date.now(),
  config: ConfigTurno = CONFIG_TURNO_PADRAO
): HoraEsquecida[] {
  const limiteMs = config.limiteHoras * 3_600_000;
  const fimTurno = validarHorario(config.fimTurno) ? config.fimTurno : CONFIG_TURNO_PADRAO.fimTurno;

  return alocacoes
    .filter(a => a.status === 'ATIVO' && !a.data_hora_fim)
    .map(a => ({ a, inicioMs: new Date(a.data_hora_inicio).getTime() }))
    .filter(({ inicioMs }) => Number.isFinite(inicioMs) && agoraMs - inicioMs > limiteMs)
    .map(({ a, inicioMs }) => {
      const sugerido = Math.min(proximoFimDeTurno(inicioMs, fimTurno), inicioMs + limiteMs, agoraMs);
      return {
        alocacaoId: a.id,
        colaborador: a.operador_nome,
        rua: a.rua,
        inicio: a.data_hora_inicio,
        abertaHaMin: Math.round((agoraMs - inicioMs) / 60000),
        fimSugerido: new Date(sugerido).toISOString(),
      };
    })
    .sort((x, y) => y.abertaHaMin - x.abertaHaMin);
}
