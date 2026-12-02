export interface IntervaloPausa {
  inicio: Date;
  fim: Date;
}

export interface ApontamentoSweepInput {
  id: string;
  colaboradorId: string;
  inicio: Date;
  fim: Date;
  almocoDeduzidoMin?: number;
  pausas?: IntervaloPausa[];
}

export interface SweepLineMetrics {
  hhBruto: number;
  hhRateado: number;
  minutosAtivos: number;
  sobreposicoes: number;
}

interface Segmento {
  apontamentoId: string;
  startMs: number;
  endMs: number;
}

const MS_PER_HOUR = 3_600_000;
const MS_PER_MIN = 60_000;

function round4(val: number): number {
  return Math.round(val * 10_000) / 10_000;
}

/**
 * Subtrai intervalos de pausa de um intervalo [startMs, endMs].
 */
function subtrairPausas(
  startMs: number,
  endMs: number,
  pausas: IntervaloPausa[]
): Array<{ startMs: number; endMs: number }> {
  if (endMs <= startMs) return [];

  const sortedPausas = pausas
    .map((p) => ({
      startMs: Math.max(startMs, p.inicio.getTime()),
      endMs: Math.min(endMs, p.fim.getTime()),
    }))
    .filter((p) => p.endMs > p.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const segmentos: Array<{ startMs: number; endMs: number }> = [];
  let cursor = startMs;

  for (const pausa of sortedPausas) {
    if (pausa.startMs > cursor) {
      segmentos.push({ startMs: cursor, endMs: pausa.startMs });
    }
    cursor = Math.max(cursor, pausa.endMs);
  }

  if (cursor < endMs) {
    segmentos.push({ startMs: cursor, endMs });
  }

  return segmentos;
}

/**
 * Algoritmo Sweep-Line atômico para rateio proporcional de Horas-Homem (HH).
 * Quando um operador atua em N frentes/ruas/máquinas simultaneamente,
 * cada fatia de tempo Δt é dividida igualmente por N (Δt / N),
 * garantindo que a soma de HH rateado nunca exceda o tempo físico trabalhado.
 */
export function calcularSweepLineHH(
  apontamentos: ApontamentoSweepInput[]
): Record<string, SweepLineMetrics> {
  const resultado: Record<string, SweepLineMetrics> = {};

  // Inicializa resultado
  for (const ap of apontamentos) {
    resultado[ap.id] = {
      hhBruto: 0,
      hhRateado: 0,
      minutosAtivos: 0,
      sobreposicoes: 0,
    };
  }

  // Agrupa por colaborador (rateio ocorre apenas entre frentes simultâneas do mesmo operador)
  const porColaborador = new Map<string, ApontamentoSweepInput[]>();
  for (const ap of apontamentos) {
    const lista = porColaborador.get(ap.colaboradorId) ?? [];
    lista.push(ap);
    porColaborador.set(ap.colaboradorId, lista);
  }

  for (const [, lista] of porColaborador.entries()) {
    const segmentos: Segmento[] = [];
    const pontosSet = new Set<number>();

    for (const ap of lista) {
      const startMs = ap.inicio.getTime();
      const endMs = ap.fim.getTime();
      if (endMs <= startMs) continue;

      const segs = subtrairPausas(startMs, endMs, ap.pausas ?? []);
      let totalAtivoMs = 0;

      for (const s of segs) {
        totalAtivoMs += s.endMs - s.startMs;
        segmentos.push({
          apontamentoId: ap.id,
          startMs: s.startMs,
          endMs: s.endMs,
        });
        pontosSet.add(s.startMs);
        pontosSet.add(s.endMs);
      }

      const almocoMs = (ap.almocoDeduzidoMin ?? 0) * MS_PER_MIN;
      const liquidoMs = Math.max(0, totalAtivoMs - almocoMs);
      resultado[ap.id].hhBruto = round4(liquidoMs / MS_PER_HOUR);
      resultado[ap.id].minutosAtivos = round4(liquidoMs / MS_PER_MIN);
    }

    const pontos = Array.from(pontosSet).sort((a, b) => a - b);
    const rateioMsMap = new Map<string, number>();
    const sobreposicaoSet = new Map<string, number>();

    for (let i = 0; i < pontos.length - 1; i++) {
      const t0 = pontos[i];
      const t1 = pontos[i + 1];
      const deltaMs = t1 - t0;
      if (deltaMs <= 0) continue;

      const ativos = segmentos.filter((s) => s.startMs <= t0 && s.endMs >= t1);
      const n = ativos.length;
      if (n === 0) continue;

      const fatiaMs = deltaMs / n;
      for (const seg of ativos) {
        rateioMsMap.set(
          seg.apontamentoId,
          (rateioMsMap.get(seg.apontamentoId) ?? 0) + fatiaMs
        );
        if (n > 1) {
          sobreposicaoSet.set(
            seg.apontamentoId,
            Math.max(sobreposicaoSet.get(seg.apontamentoId) ?? 0, n)
          );
        }
      }
    }

    for (const ap of lista) {
      const brutoRateadoMs = rateioMsMap.get(ap.id) ?? 0;
      const almocoMs = (ap.almocoDeduzidoMin ?? 0) * MS_PER_MIN;
      const finalRateadoMs = Math.max(0, brutoRateadoMs - almocoMs);

      resultado[ap.id].hhRateado = round4(finalRateadoMs / MS_PER_HOUR);
      resultado[ap.id].sobreposicoes = sobreposicaoSet.get(ap.id) ?? 0;
    }
  }

  return resultado;
}
