/**
 * fechamentoRuaEngine.ts — cálculo PURO do fechamento de uma rua.
 *
 * Não acessa banco, localStorage nem tela. Recebe o processo e as sessões
 * (os mesmos objetos de useProcessSessions) e devolve a prévia do fechamento.
 * Por ser puro, é testável: node --test src/features/finalizar-rua/
 */
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { fimEfetivo } from '../../lib/jornada.ts';

export const LIMITES_FECHAMENTO = {
  /** Sessão aberta há mais que isso = provável "esqueceu de parar a hora". */
  SESSAO_SUSPEITA_MIN: 12 * 60,
  /** Peso mínimo aceito no fechamento. */
  PESO_MIN_KG: 1,
} as const;

export type FuncaoFechamento = 'OPERADOR' | 'EMPILHADERISTA' | 'TRATORISTA';

export interface ColaboradorFechamento {
  /** Nome normalizado (minúsculo) — várias sessões da mesma pessoa viram uma linha. */
  chave: string;
  nome: string;
  funcao: FuncaoFechamento;
  minutosLiquidos: number;
  sessoes: number;
  sessoesAbertas: number;
  producaoKg: number;
}

export interface AlertaFechamento {
  tipo: 'SESSAO_SUSPEITA' | 'SEM_SESSOES' | 'HORARIO_INVALIDO';
  mensagem: string;
}

export interface PreviaFechamento {
  podeFinalizar: boolean;
  bloqueios: string[];
  alertas: AlertaFechamento[];
  colaboradores: ColaboradorFechamento[];
  totalMinutosHH: number;
  duracaoRelogioMin: number;
  /**
   * Tempo de rua = tempo em que havia ALGUÉM da equipe trabalhando na rua
   * (união das entradas, sem contar duas vezes quem trabalhou junto).
   * Noite, fim de expediente e paradas ficam de fora porque ninguém estava apontado.
   * Sem nenhuma entrada, cai no relógio (abertura → fim) para não zerar dados antigos.
   */
  tempoRuaMin: number;
  pesoKg: number;
  kgPorHH: number;
}

export function formatarMinutos(totalMin: number): string {
  const seguro = Math.max(0, Math.round(totalMin));
  return `${Math.floor(seguro / 60)}h ${String(seguro % 60).padStart(2, '0')}m`;
}

/** Mesma regra do backend (roleFromName) para não divergir. */
export function funcaoPorNome(nome: string): FuncaoFechamento {
  if (/\bempilhadeirista\b/i.test(nome)) return 'EMPILHADERISTA';
  if (/\btratorista\b/i.test(nome)) return 'TRATORISTA';
  return 'OPERADOR';
}

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : NaN);

/** Minutos líquidos de uma sessão (desconta almoço). Sessão aberta fecha em `agoraMs`. */
export function minutosLiquidosSessao(a: AlocacaoOperador, agoraMs: number): number {
  const ini = ms(a.data_hora_inicio);
  // Hora não atravessa a noite: esquecida aberta conta só até o fim da jornada do dia.
  const fim = fimEfetivo(ini, a.data_hora_fim ? ms(a.data_hora_fim) : agoraMs);
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) return 0;
  return Math.max(0, (fim - ini) / 60000 - (a.desconto_almoco_min || 0));
}

/**
 * Une sessões sobrepostas da MESMA pessoa (sweep-line), para que um lançamento
 * duplicado nunca conte a mesma hora duas vezes. O almoço é descontado uma vez
 * por sessão original, como no restante do sistema.
 */
function minutosPessoa(sessoes: AlocacaoOperador[], agoraMs: number): number {
  const faixas = sessoes
    .map(s => [ms(s.data_hora_inicio), fimEfetivo(ms(s.data_hora_inicio), s.data_hora_fim ? ms(s.data_hora_fim) : agoraMs)] as [number, number])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let atual: [number, number] | null = null;
  for (const f of faixas) {
    if (atual && f[0] <= atual[1]) atual[1] = Math.max(atual[1], f[1]);
    else {
      if (atual) total += atual[1] - atual[0];
      atual = [f[0], f[1]];
    }
  }
  if (atual) total += atual[1] - atual[0];
  const almoco = sessoes.reduce((t, s) => t + (s.desconto_almoco_min || 0), 0);
  return Math.max(0, total / 60000 - almoco);
}

/**
 * Minutos em que havia pelo menos uma pessoa trabalhando (união das faixas de todas
 * as entradas; sessão aberta fecha em `agoraMs`). Sem entradas válidas → null.
 */
export function minutosComEquipe(sessoes: AlocacaoOperador[], agoraMs: number): number | null {
  const faixas = sessoes
    .map(s => [ms(s.data_hora_inicio), fimEfetivo(ms(s.data_hora_inicio), s.data_hora_fim ? ms(s.data_hora_fim) : agoraMs)] as [number, number])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((x, y) => x[0] - y[0]);
  if (faixas.length === 0) return null;
  let total = 0;
  let atual: [number, number] | null = null;
  for (const f of faixas) {
    if (atual && f[0] <= atual[1]) atual[1] = Math.max(atual[1], f[1]);
    else {
      if (atual) total += atual[1] - atual[0];
      atual = [f[0], f[1]];
    }
  }
  if (atual) total += atual[1] - atual[0];
  return total / 60000;
}

const diaLocal = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/**
 * Quando o processo começou DE VERDADE. Normalmente é a abertura (criado_em, que já
 * herda o Start da rua). Mas se a abertura ficou num dia e a 1ª entrada de alguém
 * só aconteceu em outro dia (Start pendurado de ontem), vale a 1ª entrada real:
 * ninguém trabalhou nesse processo antes disso. Não altera nada no banco.
 */
export function inicioRealProcesso(processo: ProcessoCacamba, alocacoes: AlocacaoOperador[]): number {
  const criado = ms(processo.criado_em);
  const entradas = alocacoes
    .filter(a => a.processo_id === processo.id)
    .map(a => ms(a.data_hora_inicio))
    .filter(Number.isFinite);
  if (entradas.length === 0 || !Number.isFinite(criado)) return criado;
  const primeira = Math.min(...entradas);
  return primeira > criado && diaLocal(primeira) !== diaLocal(criado) ? primeira : criado;
}

export function calcularPreviaFechamento(
  processo: ProcessoCacamba | null,
  alocacoes: AlocacaoOperador[],
  pesoKg: number,
  agoraMs: number = Date.now()
): PreviaFechamento {
  const bloqueios: string[] = [];
  const alertas: AlertaFechamento[] = [];

  if (!processo) bloqueios.push('Não há processo ativo nesta rua.');
  if (processo && processo.status === 'FINALIZADO') bloqueios.push('Este processo já foi finalizado.');
  const peso = Number(pesoKg);
  if (!Number.isFinite(peso) || peso < LIMITES_FECHAMENTO.PESO_MIN_KG) {
    bloqueios.push('Informe o peso final da caçamba (kg).');
  }

  const doProcesso = processo ? alocacoes.filter(a => a.processo_id === processo.id) : [];
  if (processo && doProcesso.length === 0) {
    alertas.push({ tipo: 'SEM_SESSOES', mensagem: 'Nenhum colaborador foi apontado nesta rua — o fechamento terá 0 HH.' });
  }

  // Agrupa por pessoa
  const grupos = new Map<string, AlocacaoOperador[]>();
  for (const a of doProcesso) {
    const chave = a.operador_nome.trim().toLowerCase();
    grupos.set(chave, [...(grupos.get(chave) ?? []), a]);
  }

  const parciais = [...grupos.entries()].map(([chave, sessoes]) => {
    const abertas = sessoes.filter(s => !s.data_hora_fim);
    for (const s of abertas) {
      const abertaMin = (agoraMs - ms(s.data_hora_inicio)) / 60000;
      if (abertaMin > LIMITES_FECHAMENTO.SESSAO_SUSPEITA_MIN) {
        alertas.push({
          tipo: 'SESSAO_SUSPEITA',
          mensagem: `${s.operador_nome}: hora aberta há ${formatarMinutos(abertaMin)} sem parar. Confira antes de finalizar (dá para corrigir em "Editar").`,
        });
      }
      if (abertaMin < 0) {
        alertas.push({ tipo: 'HORARIO_INVALIDO', mensagem: `${s.operador_nome}: início no futuro (relógio do aparelho?).` });
      }
    }
    const nome = sessoes[0].operador_nome.trim();
    return {
      chave,
      nome,
      funcao: funcaoPorNome(nome),
      minutosLiquidos: Math.round(minutosPessoa(sessoes, agoraMs)),
      sessoes: sessoes.length,
      sessoesAbertas: abertas.length,
    };
  });

  const totalMinutosHH = parciais.reduce((t, c) => t + c.minutosLiquidos, 0);
  const pesoValido = Number.isFinite(peso) ? Math.max(0, peso) : 0;
  const colaboradores: ColaboradorFechamento[] = parciais
    .map(c => ({
      ...c,
      // Produção individual = peso rateado pela HH de cada um.
      producaoKg: totalMinutosHH > 0 ? Math.round((pesoValido * c.minutosLiquidos) / totalMinutosHH * 10) / 10 : 0,
    }))
    .sort((a, b) => b.minutosLiquidos - a.minutosLiquidos);

  const inicio = processo ? inicioRealProcesso(processo, alocacoes) : NaN;
  const duracaoRelogioMin = Number.isFinite(inicio) ? Math.max(0, Math.round((agoraMs - inicio) / 60000)) : 0;
  const comEquipe = minutosComEquipe(doProcesso, agoraMs);
  const tempoRuaMin = comEquipe === null ? duracaoRelogioMin : Math.round(comEquipe);

  return {
    podeFinalizar: bloqueios.length === 0,
    bloqueios,
    alertas,
    colaboradores,
    totalMinutosHH,
    duracaoRelogioMin,
    tempoRuaMin,
    pesoKg: pesoValido,
    kgPorHH: totalMinutosHH > 0 ? Math.round((pesoValido / (totalMinutosHH / 60)) * 10) / 10 : 0,
  };
}

/** Converte "G2 - Piloto" → "G2" para o histórico de Ruas Finalizadas. */
export function normalizarGalpao(galpao?: string | null): 'G1' | 'G2' | 'G3' | 'G4' {
  const m = /G([1-4])/i.exec(galpao ?? '');
  return (m ? `G${m[1]}` : 'G1') as 'G1' | 'G2' | 'G3' | 'G4';
}
