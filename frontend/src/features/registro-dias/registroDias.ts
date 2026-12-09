/**
 * registroDias.ts — organiza as entradas/saídas de um processo POR DIA.
 *
 * Uma rua pode levar mais de um dia: Paulo trabalha ontem 12:30–16:11 e hoje
 * outra equipe (ou ele mesmo) continua. Aqui cada dia mostra quem entrou, a que
 * horas (com segundos), as paradas (com motivo) e as saídas — a "continuidade".
 *
 * Regras:
 *  - Cada trecho pertence ao dia em que COMEÇOU (turno que vira a noite fica no dia da entrada).
 *  - Parada = intervalo entre dois trechos da mesma pessoa no mesmo dia; o motivo é o
 *    do trecho que terminou. Se a última sessão está PAUSADA, a parada segue aberta.
 *  - Quem volta em outro dia mostra "retorno": dia/hora em que parou antes e o motivo.
 *  - A pessoa é reconhecida mesmo com acento/caixa/função diferente.
 * Puro e testável: node --test src/features/registro-dias/
 */
import { chaveColaborador } from '../colaboradores/identidadeColaborador.ts';

export interface SessaoDia {
  id?: string;
  operador_nome: string;
  data_hora_inicio: string;
  data_hora_fim: string | null;
  status?: string;
  motivo_parada?: string | null;
  desconto_almoco_min?: number;
}

export interface TrechoDia { inicioMs: number; fimMs: number | null; status: string; motivo: string | null }
export interface ParadaDia { inicioMs: number; fimMs: number | null; motivo: string }
export interface PessoaDia {
  nome: string;
  /** Continuação de um dia anterior: quando parou lá (e por quê). */
  retornoDe: { paradaMs: number; motivo: string } | null;
  entradaMs: number;
  saidaMs: number | null;      // null = ainda na rua (trabalhando ou em pausa)
  situacao: 'TRABALHANDO' | 'PAUSADO' | 'SAIU';
  trechos: TrechoDia[];
  paradas: ParadaDia[];
  minutos: number;             // trabalhados (sem paradas e sem almoço descontado)
}
export interface Dia { dia: string; pessoas: PessoaDia[]; minutos: number; inicioMs: number; fimMs: number | null }

const MIN = 60_000;

export function diaLocal(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function agruparPorDia(sessoes: SessaoDia[], agoraMs: number = Date.now()): Dia[] {
  const ordenadas = sessoes
    .map(s => ({ s, ini: new Date(s.data_hora_inicio).getTime(), fim: s.data_hora_fim ? new Date(s.data_hora_fim).getTime() : null }))
    .filter(x => Number.isFinite(x.ini))
    .sort((a, b) => a.ini - b.ini);

  // Última sessão de cada pessoa no processo (para saber se a parada final segue aberta).
  const ultimaDaPessoa = new Map<string, number>();
  ordenadas.forEach((x, i) => ultimaDaPessoa.set(chaveColaborador(x.s.operador_nome), i));
  /** Último trecho já visto de cada pessoa (para mostrar o retorno de um dia anterior). */
  const anteriorDaPessoa = new Map<string, { fim: number | null; motivo: string | null }>();

  const dias = new Map<string, Map<string, PessoaDia>>();
  ordenadas.forEach((x, i) => {
    const dia = diaLocal(x.ini);
    const chave = chaveColaborador(x.s.operador_nome);
    const pessoas = dias.get(dia) ?? new Map<string, PessoaDia>();
    dias.set(dia, pessoas);
    let p = pessoas.get(chave);
    if (!p) {
      const antes = anteriorDaPessoa.get(chave);
      p = {
        nome: x.s.operador_nome.trim(),
        retornoDe: antes && antes.fim !== null ? { paradaMs: antes.fim, motivo: antes.motivo || 'Pausa' } : null,
        entradaMs: x.ini, saidaMs: null, situacao: 'SAIU', trechos: [], paradas: [], minutos: 0,
      };
      pessoas.set(chave, p);
    }
    const anterior = p.trechos[p.trechos.length - 1];
    if (anterior && anterior.fimMs !== null && x.ini > anterior.fimMs) {
      p.paradas.push({ inicioMs: anterior.fimMs, fimMs: x.ini, motivo: anterior.motivo || 'Pausa' });
    }
    const status = x.s.status ?? (x.fim === null ? 'ATIVO' : 'FINALIZADO');
    p.trechos.push({ inicioMs: x.ini, fimMs: x.fim, status, motivo: x.s.motivo_parada ?? null });
    const fimConta = x.fim ?? Math.max(x.ini, agoraMs);
    p.minutos += Math.max(0, (fimConta - x.ini) / MIN - (x.s.desconto_almoco_min ?? 0));

    anteriorDaPessoa.set(chave, { fim: x.fim, motivo: x.s.motivo_parada ?? null });
    const ehUltima = ultimaDaPessoa.get(chave) === i;
    if (x.fim === null) { p.situacao = 'TRABALHANDO'; p.saidaMs = null; }
    else if (ehUltima && status === 'PAUSADO') {
      p.situacao = 'PAUSADO';
      p.saidaMs = null;
      p.paradas.push({ inicioMs: x.fim, fimMs: null, motivo: x.s.motivo_parada || 'Pausa' });
    } else { p.situacao = 'SAIU'; p.saidaMs = x.fim; }
  });

  return [...dias.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, pessoas]) => {
      const lista = [...pessoas.values()].sort((a, b) => a.entradaMs - b.entradaMs);
      lista.forEach(p => { p.minutos = Math.round(p.minutos); });
      const abertos = lista.some(p => p.saidaMs === null);
      return {
        dia,
        pessoas: lista,
        minutos: lista.reduce((t, p) => t + p.minutos, 0),
        inicioMs: Math.min(...lista.map(p => p.entradaMs)),
        fimMs: abertos ? null : Math.max(...lista.map(p => p.saidaMs ?? 0)),
      };
    });
}

export const formatarDia = (dia: string) => {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
};
export const horaSeg = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const dataHoraSeg = (ms: number) =>
  new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
