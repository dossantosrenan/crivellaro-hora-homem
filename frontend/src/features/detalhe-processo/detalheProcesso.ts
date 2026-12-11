/**
 * detalheProcesso.ts — visão detalhada de um processo (ao vivo ou finalizado):
 * por pessoa, tempo trabalhado, tempo parado, motivo de cada parada, se está
 * trabalhando ou parado agora (e desde quando), e a linha do tempo.
 * Puro e testável. Tempos em milissegundos para mostrar segundos.
 */
import { funcaoDoNome } from '../funcoes/funcoesOperacionais.ts';
import { fimEfetivo } from '../../lib/jornada.ts';

export interface SessaoDetalhe {
  id: string;
  colaborador: string;
  inicio: string;
  fim: string | null;
  almocoMin: number;
  status?: string;
  motivo?: string | null;
}

export interface Trecho { tipo: 'TRABALHO' | 'PARADA'; inicioMs: number; fimMs: number; motivo?: string | null; almocoMin?: number; }

export interface PessoaDetalhe {
  chave: string;
  nome: string;
  funcao: string;
  situacao: 'TRABALHANDO' | 'PARADO' | 'ENCERRADO';
  desdeMs: number;              // início da situação atual
  motivoAtual: string | null;   // motivo da parada atual
  trabalhadoMs: number;         // líquido (almoço descontado)
  paradoMs: number;             // intervalos entre saídas e voltas (+ parada atual)
  almocoMin: number;
  entradas: number;
  paradas: number;
  primeiraEntradaMs: number;
  ultimaSaidaMs: number | null;
  trechos: Trecho[];
}

const t = (iso: string) => new Date(iso).getTime();

export function detalharProcesso(
  sessoes: SessaoDetalhe[],
  opcoes: { agoraMs: number; fimProcessoMs?: number | null }
) {
  const limite = opcoes.fimProcessoMs ?? opcoes.agoraMs;
  const grupos = new Map<string, SessaoDetalhe[]>();
  for (const s of sessoes) {
    const k = s.colaborador.trim().toLowerCase();
    grupos.set(k, [...(grupos.get(k) ?? []), s]);
  }

  const pessoas: PessoaDetalhe[] = [...grupos.entries()].map(([chave, lista]): PessoaDetalhe => {
    const ord = [...lista].sort((a, b) => t(a.inicio) - t(b.inicio));
    const trechos: Trecho[] = [];
    let trabalhadoMs = 0, paradoMs = 0, almocoMin = 0, paradas = 0;
    ord.forEach((s, i) => {
      const ini = t(s.inicio);
      const fim = fimEfetivo(ini, s.fim ? t(s.fim) : limite);
      const bruto = Math.max(0, fim - ini);
      trabalhadoMs += Math.max(0, bruto - (s.almocoMin || 0) * 60_000);
      almocoMin += s.almocoMin || 0;
      trechos.push({ tipo: 'TRABALHO', inicioMs: ini, fimMs: fim, almocoMin: s.almocoMin || 0 });
      if (s.fim) {
        const prox = ord[i + 1];
        const volta = prox ? t(prox.inicio) : null;
        // Parada entre a saída e a volta; a última só conta se o processo ainda está aberto e a pessoa pausada.
        const fimParada = volta ?? (opcoes.fimProcessoMs == null && s.status === 'PAUSADO' ? opcoes.agoraMs : null);
        if (fimParada !== null && fimParada > fim) {
          paradoMs += fimParada - fim;
          paradas++;
          trechos.push({ tipo: 'PARADA', inicioMs: fim, fimMs: fimParada, motivo: s.motivo ?? null });
        }
      }
    });
    const ultima = ord[ord.length - 1];
    const aberta = !ultima.fim && opcoes.fimProcessoMs == null;
    const pausada = !!ultima.fim && opcoes.fimProcessoMs == null && ultima.status === 'PAUSADO';
    return {
      chave,
      nome: ultima.colaborador.replace(/\s*\([^)]*\)\s*$/, '').trim(),
      funcao: funcaoDoNome(ultima.colaborador),
      situacao: aberta ? 'TRABALHANDO' : pausada ? 'PARADO' : 'ENCERRADO',
      desdeMs: aberta ? t(ultima.inicio) : ultima.fim ? t(ultima.fim) : limite,
      motivoAtual: pausada ? ultima.motivo ?? null : null,
      trabalhadoMs, paradoMs, almocoMin,
      entradas: ord.length, paradas,
      primeiraEntradaMs: t(ord[0].inicio),
      ultimaSaidaMs: aberta ? null : ultima.fim ? t(ultima.fim) : limite,
      trechos,
    };
  }).sort((a, b) => {
    const ordem = { TRABALHANDO: 0, PARADO: 1, ENCERRADO: 2 } as const;
    return ordem[a.situacao] - ordem[b.situacao] || a.primeiraEntradaMs - b.primeiraEntradaMs;
  });

  const inicioMs = pessoas.length ? Math.min(...pessoas.map(p => p.primeiraEntradaMs)) : null;
  return {
    pessoas,
    trabalhando: pessoas.filter(p => p.situacao === 'TRABALHANDO').length,
    parados: pessoas.filter(p => p.situacao === 'PARADO').length,
    totalTrabalhadoMs: pessoas.reduce((s, p) => s + p.trabalhadoMs, 0),
    totalParadoMs: pessoas.reduce((s, p) => s + p.paradoMs, 0),
    inicioMs,
    fimMs: limite,
  };
}

/** 1h 05m 09s */
export function hms(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60;
  return `${h}h ${String(m).padStart(2, '0')}m ${String(seg).padStart(2, '0')}s`;
}
