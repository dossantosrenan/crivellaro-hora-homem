/**
 * lancamentoManualEngine.ts — transforma o que o apontador digitou à mão
 * (data, início, paradas e fim de cada colaborador) em processo + sessões,
 * no MESMO formato que o app grava quando a operação é apontada ao vivo.
 *
 * Regra das paradas: cada parada (almoço, parada técnica…) divide o dia da
 * pessoa em trechos trabalhados. O tempo parado NÃO conta como hora-homem e o
 * motivo fica gravado no trecho que terminou na parada — igual ao app ao vivo.
 *
 * Horário menor que o início = dia seguinte (turno que passa da meia-noite).
 * Puro e testável: node --test src/features/lancamento-manual/
 */
import { mesmoDia } from '../../lib/jornada.ts';
import { rotuloComFuncao, FUNCAO_PADRAO } from '../funcoes/funcoesOperacionais.ts';
import { RUAS_PRODUCAO } from '../ruas/ruas.ts';
import { chaveColaborador } from '../colaboradores/identidadeColaborador.ts';

export const SLOTS_MANUAIS = [1, 2, 3, 4, 5] as const;
export type SlotManual = (typeof SLOTS_MANUAIS)[number];

/**
 * Datas: cada colaborador tem o DIA de entrada (dataInicio) e, se terminou em outro
 * dia, o dia da saída (dataFim). Sem dia informado vale a "Data do processo".
 * Uma rua pode levar vários dias: quem volta no dia seguinte ganha OUTRA linha
 * (mesmo nome, outro dia) — "Continuar em outro dia". Fim vazio = ainda trabalhando:
 * o processo é lançado ABERTO na rua e continua no Centro de Operação.
 */
export interface ParadaManual {
  id: string; motivo: string; inicio: string; fim: string;
  /** Dia da parada (AAAA-MM-DD). Vazio = mesmo dia da entrada do colaborador. */
  data?: string;
  /** Dia do retorno (AAAA-MM-DD). Vazio = mesmo dia da parada (ou o seguinte, se a hora for menor). */
  dataFim?: string;
}
export interface ColaboradorManual {
  id: string; nome: string; funcao: string; inicio: string; fim: string; paradas: ParadaManual[];
  /** Dia da entrada (AAAA-MM-DD). Vazio = data do processo. */
  dataInicio?: string;
  /** Dia da saída (AAAA-MM-DD). Vazio = mesmo dia da entrada (ou o seguinte, se a hora for menor). */
  dataFim?: string;
}
/** Foto já enviada ao servidor (sem processo) — ligada ao processo no lançamento. */
export interface FotoManual { id: string; categoria: string; observacao: string; capturadaEm: string }

export interface RascunhoManual {
  slot: SlotManual;
  data: string;               // AAAA-MM-DD (dia em que o processo começou)
  numeroProcesso: string;
  cacamba: string;
  pesoKg: string;
  condicao: '' | 'SECO' | 'MOLHADO';
  cliente: string;
  material: string;
  galpao: string;
  rua: string;                // rua real onde a caçamba foi trabalhada
  colaboradores: ColaboradorManual[];
  fotos?: FotoManual[];
  /** Vídeos gravados no rascunho (já enviados sem processo) — ligados a ele no lançamento. */
  videos?: FotoManual[];
  /** Start em lote (dez/2026): hora "HH:MM:SS" do start; o 1º colaborador entra nessa hora. */
  startEm?: string;
  atualizadoEm: string;
}

export interface SessaoGerada {
  id: string;
  operador_nome: string;
  data_hora_inicio: string;
  /** null = ainda trabalhando (sessão ATIVO). */
  data_hora_fim: string | null;
  status: 'ATIVO' | 'PAUSADO' | 'FINALIZADO';
  motivo_parada: string | null;
}

export type StatusLancamento = 'FINALIZADO' | 'EM_ANDAMENTO' | 'PAUSADO';

export interface ResultadoLancamento {
  erros: string[];
  processo: {
    id: string; numero_processo: string; cliente_id: string; cacamba: string; material: string; peso_kg: number;
    rua: string; molhado: boolean; galpao: string; criado_em: string;
    /** null = processo continua aberto na rua. */
    finalizado_em: string | null;
    status: StatusLancamento;
    tempo_execucao_ms: number;
    execucao_iniciada_em: string | null;
    pausado_em: string | null;
  } | null;
  sessoes: SessaoGerada[];
  porColaborador: {
    id: string; nome: string; minutos: number; minutosParado: number; viraDia: boolean;
    /** Ainda trabalhando (sem fim) / parado numa parada aberta. */
    aberto: boolean; pausado: boolean;
    inicioIso: string; fimIso: string | null;
  }[];
  totalMinutos: number;
  /** Dias (AAAA-MM-DD) em que houve trabalho, em ordem. */
  dias: string[];
}

export const HORA = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MIN = 60_000;
const SEG = 1000;
const MAX_JORNADA_MS = 16 * 60 * MIN;

export function rascunhoVazio(slot: SlotManual, hoje: string): RascunhoManual {
  return {
    slot, data: hoje, numeroProcesso: '', cacamba: '', pesoKg: '', condicao: '', cliente: '', material: '',
    galpao: '', rua: '', colaboradores: [], fotos: [], atualizadoEm: new Date().toISOString(),
  };
}

/** "07:30" ou "07:30:15" no dia `data`, empurrado para o dia seguinte se ficar antes de `naoAntesDe`. */
export function absoluto(data: string, hhmm: string, naoAntesDe?: number): number {
  const [h, m, s] = hhmm.split(':').map(Number);
  const d = new Date(`${data}T00:00:00`);
  d.setHours(h, m, s || 0, 0);
  let t = d.getTime();
  if (naoAntesDe !== undefined && t < naoAntesDe) t += 24 * 60 * MIN;
  return t;
}

/** AAAA-MM-DD no horário local. */
export function diaLocal(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** "08/12/2026" a partir de AAAA-MM-DD. */
export function diaBR(dia: string): string {
  const [a, m, d] = dia.split('-');
  return a && m && d ? `${d}/${m}/${a}` : dia;
}

/** Dia de entrada efetivo do colaborador. */
export const diaEntrada = (r: RascunhoManual, c: ColaboradorManual) => c.dataInicio || r.data;

/** Início/fim absolutos da entrada (fim null = ainda trabalhando). null se o início não é válido. */
export function intervaloColaborador(r: RascunhoManual, c: ColaboradorManual): { ini: number; fim: number | null } | null {
  const dia = diaEntrada(r, c);
  if (!DATA.test(dia) || !HORA.test(c.inicio)) return null;
  const ini = absoluto(dia, c.inicio);
  if (!HORA.test(c.fim)) return { ini, fim: null };
  const fim = c.dataFim && DATA.test(c.dataFim) ? absoluto(c.dataFim, c.fim) : absoluto(dia, c.fim, ini + SEG);
  return { ini, fim };
}

/** Parada que atravessa a noite (parou num dia, voltou em outro): é saída + volta, não pausa. */
interface LinhaManual { c: ColaboradorManual; id: string; motivoSaida?: string }

/** Início/fim absolutos de uma parada (null se os horários não são válidos). */
function intervaloParada(dia: string, ini: number, p: ParadaManual): { pi: number; pf: number | null } | null {
  if (!HORA.test(p.inicio)) return null;
  const pi = p.data && DATA.test(p.data) ? absoluto(p.data, p.inicio) : absoluto(dia, p.inicio, ini);
  if (!p.fim.trim()) return { pi, pf: null };
  if (!HORA.test(p.fim)) return null;
  const pf = p.dataFim && DATA.test(p.dataFim) ? absoluto(p.dataFim, p.fim) : absoluto(diaLocal(pi), p.fim, pi + SEG);
  return { pi, pf };
}

const hms = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/**
 * Fim de expediente / pausa que vira o dia (ex.: parou 08/12 16:11, voltou 09/12 09:25):
 * a linha vira DUAS entradas — até a parada (com o motivo) e a volta no outro dia.
 * A volta segue até a saída informada (se for depois dela) ou fica aberta (ainda na rua).
 * Se a pessoa já tem outra linha depois dessa parada ("Continuar em outro dia"), a volta é dela.
 */
export function separarPorDia(r: RascunhoManual): LinhaManual[] {
  const linhas: LinhaManual[] = [];
  const inicios = r.colaboradores.map(c => ({ chave: chaveColaborador(c.nome), id: c.id, ini: intervaloColaborador(r, c)?.ini ?? null }));
  for (const original of r.colaboradores) {
    let c = original;
    let volta = true;
    for (let guarda = 0; guarda < 10; guarda++) {
      const it = intervaloColaborador(r, c);
      if (!it) break;
      const dia = diaEntrada(r, c);
      const corte = c.paradas
        .map(p => ({ p, t: intervaloParada(dia, it.ini, p) }))
        .filter((x): x is { p: ParadaManual; t: { pi: number; pf: number } } =>
          !!x.t && x.t.pf !== null && x.t.pf > x.t.pi && x.t.pi >= it.ini && (it.fim === null || x.t.pi <= it.fim) &&
          diaLocal(x.t.pi) !== diaLocal(x.t.pf))
        .sort((a, b) => a.t.pi - b.t.pi)[0];
      if (!corte) break;
      const { pi, pf } = corte.t;
      const datadas = (lista: ParadaManual[]) => lista.map(p => {
        const t = intervaloParada(dia, it.ini, p);
        return t ? { ...p, data: diaLocal(t.pi), ...(t.pf !== null ? { dataFim: diaLocal(t.pf) } : {}) } : p;
      });
      const antes = c.paradas.filter(p => p !== corte.p && (intervaloParada(dia, it.ini, p)?.pi ?? -Infinity) < pi);
      const depois = c.paradas.filter(p => p !== corte.p && !antes.includes(p));
      linhas.push({
        c: { ...c, fim: hms(pi), dataFim: diaLocal(pi), paradas: datadas(antes) },
        id: original.id,
        motivoSaida: corte.p.motivo || 'Fim de expediente',
      });
      const chave = chaveColaborador(c.nome);
      const outraLinhaDepois = inicios.some(o => o.id !== original.id && o.chave === chave && o.ini !== null && o.ini > pi);
      if (outraLinhaDepois) { volta = false; break; }
      const continuaAteFim = it.fim !== null && it.fim > pf;
      c = {
        ...c,
        dataInicio: diaLocal(pf),
        inicio: hms(pf),
        fim: continuaAteFim ? c.fim : '',
        dataFim: continuaAteFim ? diaLocal(it.fim!) : undefined,
        paradas: datadas(depois),
      };
    }
    if (volta) linhas.push({ c, id: original.id });
  }
  return linhas;
}

/** Soma de intervalos sem contar duas vezes o que se sobrepõe (tempo de rua com alguém trabalhando). */
export function uniaoMs(intervalos: { ini: number; fim: number }[]): number {
  const ord = intervalos.filter(i => i.fim > i.ini).sort((a, b) => a.ini - b.ini);
  let total = 0;
  let curIni = -Infinity;
  let curFim = -Infinity;
  for (const i of ord) {
    if (i.ini > curFim) {
      if (curFim > curIni) total += curFim - curIni;
      curIni = i.ini;
      curFim = i.fim;
    } else curFim = Math.max(curFim, i.fim);
  }
  if (curFim > curIni) total += curFim - curIni;
  return total;
}

const hhmmss = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const quando = (ms: number) => `${diaBR(diaLocal(ms))} ${hhmmss(ms)}`;

export function montarLancamento(
  r: RascunhoManual,
  opcoes: { agoraMs?: number; gerarId?: () => string } = {}
): ResultadoLancamento {
  const agora = opcoes.agoraMs ?? Date.now();
  const gerarId = opcoes.gerarId ?? (() => crypto.randomUUID());
  const erros: string[] = [];

  // ── Dados do processo ──
  if (!DATA.test(r.data)) erros.push('Informe a data do processo.');
  if (!r.numeroProcesso.trim()) erros.push('Informe o Nº do processo.');
  if (!r.cacamba.trim()) erros.push('Informe a caçamba.');
  const peso = Number(r.pesoKg.replace(',', '.'));
  if (!(peso > 0)) erros.push('Informe o peso (kg) maior que zero.');
  if (!r.condicao) erros.push('Escolha Seco ou Molhado.');
  if (r.cliente.trim().length < 3) erros.push('Informe o cliente.');
  if (!r.material.trim()) erros.push('Escolha o material.');
  if (!r.galpao) erros.push('Escolha o galpão.');
  if (!RUAS_PRODUCAO.includes(r.rua)) erros.push('Escolha a rua onde o processo aconteceu.');
  if (r.colaboradores.length === 0) erros.push('Adicione pelo menos um colaborador.');

  const sessoes: SessaoGerada[] = [];
  const porColaborador: ResultadoLancamento['porColaborador'] = [];
  /** Entradas por pessoa (a mesma pessoa pode voltar em outro dia). */
  const entradasPorNome = new Map<string, { ini: number; fim: number; aberto: boolean; quem: string }[]>();
  /** Intervalos com gente na rua (para o tempo de execução do processo). */
  const naRua: { ini: number; fim: number }[] = [];
  let pausaAbertaMaisRecente: number | null = null;

  const linhas = separarPorDia(r);
  const ordemOriginal = new Map(r.colaboradores.map((c, i) => [c.id, i]));
  for (const { c, id: idOriginal, motivoSaida } of linhas) {
    const i = ordemOriginal.get(idOriginal) ?? 0;
    const quem = c.nome.trim() || `Colaborador ${i + 1}`;
    if (c.nome.trim().length < 2) { erros.push(`${quem}: informe o nome.`); continue; }
    const dia = diaEntrada(r, c);
    if (!DATA.test(dia)) { erros.push(`${quem}: informe o dia de entrada.`); continue; }
    if (!HORA.test(c.inicio)) { erros.push(`${quem}: informe a hora de entrada (ex.: 07:00).`); continue; }
    if (c.fim.trim() && !HORA.test(c.fim)) { erros.push(`${quem}: hora de saída inválida (ex.: 16:00).`); continue; }

    const intervalo = intervaloColaborador(r, c)!;
    const ini = intervalo.ini;
    const aberto = intervalo.fim === null;
    if (ini > agora + MIN) { erros.push(`${quem}: a entrada (${diaBR(dia)} ${c.inicio}) ainda não aconteceu.`); continue; }
    let fim: number;
    if (aberto) {
      // Pausada (sem retorno ainda): a jornada vai até o início da pausa, não até agora.
      const pausaAberta = c.paradas.map(p => intervaloParada(dia, ini, p)).find(t => t && t.pf === null);
      const ateQuando = pausaAberta ? Math.min(agora, pausaAberta.pi) : agora;
      if (ateQuando - ini > MAX_JORNADA_MS || !mesmoDia(ini, ateQuando)) {
        erros.push(`${quem}: entrou em ${quando(ini)} e ficou sem saída de um dia para o outro — informe a saída desse dia ` +
          'e, se continuou hoje, use "Continuar em outro dia".');
        continue;
      }
      fim = Math.max(ini, agora);
    } else {
      fim = intervalo.fim!;
      if (fim <= ini) { erros.push(`${quem}: a saída precisa ser depois da entrada.`); continue; }
      if (fim - ini > MAX_JORNADA_MS || !mesmoDia(ini, fim)) {
        erros.push(`${quem}: a hora não pode passar a noite (entrada e saída em dias diferentes) — informe a saída do dia da entrada e, se voltou outro dia, use "Continuar em outro dia".`);
        continue;
      }
      if (fim > agora + MIN) { erros.push(`${quem}: a saída (${c.fim}) ainda não aconteceu.`); continue; }
    }

    const paradas: { ini: number; fim: number | null; motivo: string; texto: string }[] = [];
    let paradaInvalida = false;
    for (const p of c.paradas) {
      const texto = `${p.motivo || 'parada'} ${p.inicio}–${p.fim}`;
      if (!p.motivo) { erros.push(`${quem}: escolha o motivo da parada.`); paradaInvalida = true; continue; }
      if (!HORA.test(p.inicio)) { erros.push(`${quem}: parada "${p.motivo}" sem horário de início.`); paradaInvalida = true; continue; }
      const pi = p.data && DATA.test(p.data) ? absoluto(p.data, p.inicio) : absoluto(dia, p.inicio, ini);
      if (!p.fim.trim()) {
        if (!aberto) {
          erros.push(`${quem}: a parada "${p.motivo}" (${p.inicio}) ainda está aberta — clique em "Retomar Operação" ou informe o fim.`);
          paradaInvalida = true; continue;
        }
        if (pi < ini || pi > fim) { erros.push(`${quem}: a parada ${texto} está fora do horário de trabalho.`); paradaInvalida = true; continue; }
        paradas.push({ ini: pi, fim: null, motivo: p.motivo, texto });
        continue;
      }
      if (!HORA.test(p.fim)) { erros.push(`${quem}: parada "${p.motivo}" com fim inválido.`); paradaInvalida = true; continue; }
      const pf = p.dataFim && DATA.test(p.dataFim) ? absoluto(p.dataFim, p.fim) : absoluto(diaLocal(pi), p.fim, pi + SEG);
      if (pf <= pi) { erros.push(`${quem}: o retorno da parada "${p.motivo}" precisa ser depois do início dela.`); paradaInvalida = true; continue; }
      if (pi < ini || pf > fim) {
        erros.push(`${quem}: a parada ${texto} está fora do horário de trabalho (${c.inicio}–${c.fim || 'agora'}).`);
        paradaInvalida = true; continue;
      }
      paradas.push({ ini: pi, fim: pf, motivo: p.motivo, texto });
    }
    if (paradaInvalida) continue;
    paradas.sort((a, b) => a.ini - b.ini);
    const sobreposta = paradas.find((p, k) => k > 0 && p.ini < (paradas[k - 1].fim ?? Infinity));
    if (sobreposta) { erros.push(`${quem}: a parada ${sobreposta.texto} se sobrepõe a outra.`); continue; }
    const aberta = paradas.find(p => p.fim === null);
    if (aberta && aberta !== paradas[paradas.length - 1]) { erros.push(`${quem}: só a última parada pode ficar aberta.`); continue; }

    // Mesma pessoa mesmo com acento/caixa/função diferente.
    const chave = chaveColaborador(c.nome);
    const lista = entradasPorNome.get(chave) ?? [];
    lista.push({ ini, fim, aberto, quem });
    entradasPorNome.set(chave, lista);

    const nome = rotuloComFuncao(c.nome, c.funcao || FUNCAO_PADRAO);
    let cursor = ini;
    let minutos = 0;
    for (const p of paradas) {
      if (p.ini > cursor) {
        sessoes.push({ id: gerarId(), operador_nome: nome, data_hora_inicio: new Date(cursor).toISOString(),
          data_hora_fim: new Date(p.ini).toISOString(), status: 'PAUSADO', motivo_parada: p.motivo });
        minutos += (p.ini - cursor) / MIN;
      }
      cursor = p.fim ?? Infinity;
    }
    if (aberto && !aberta) {
      sessoes.push({ id: gerarId(), operador_nome: nome, data_hora_inicio: new Date(cursor).toISOString(),
        data_hora_fim: null, status: 'ATIVO', motivo_parada: null });
      minutos += Math.max(0, agora - cursor) / MIN;
    } else if (!aberto && fim > cursor) {
      // Saiu por fim de expediente e volta em outro dia: o trecho termina PAUSADO com o motivo (igual ao ao vivo).
      sessoes.push({ id: gerarId(), operador_nome: nome, data_hora_inicio: new Date(cursor).toISOString(),
        data_hora_fim: new Date(fim).toISOString(), status: motivoSaida ? 'PAUSADO' : 'FINALIZADO', motivo_parada: motivoSaida ?? null });
      minutos += (fim - cursor) / MIN;
    }
    if (aberta) pausaAbertaMaisRecente = Math.max(pausaAbertaMaisRecente ?? 0, aberta.ini);
    naRua.push({ ini, fim: aberta ? aberta.ini : fim });
    porColaborador.push({
      id: idOriginal,
      nome,
      minutos: Math.round(minutos),
      minutosParado: Math.round(paradas.reduce((t, p) => t + ((p.fim ?? agora) - p.ini) / MIN, 0)),
      viraDia: !aberto && diaLocal(fim) !== diaLocal(ini),
      aberto,
      pausado: !!aberta,
      inicioIso: new Date(ini).toISOString(),
      fimIso: aberto ? null : new Date(fim).toISOString(),
    });
  }

  // A mesma pessoa em várias linhas (vários dias): sem horários sobrepostos e só a última aberta.
  for (const lista of entradasPorNome.values()) {
    lista.sort((a, b) => a.ini - b.ini);
    for (let k = 1; k < lista.length; k++) {
      if (lista[k].ini < lista[k - 1].fim) {
        erros.push(`${lista[k].quem}: aparece em duas linhas com horários sobrepostos (${quando(lista[k - 1].ini)} e ${quando(lista[k].ini)}).`);
        break;
      }
    }
    if (lista.slice(0, -1).some(e => e.aberto)) {
      erros.push(`${lista[0].quem}: a entrada anterior está sem saída — informe a saída antes de continuar em outro dia.`);
    }
  }

  // Uma linha dividida (parou num dia, voltou no outro) aparece somada para o colaborador.
  for (let k = 1; k < porColaborador.length; k++) {
    const ant = porColaborador.findIndex(p => p.id === porColaborador[k].id);
    if (ant === k) continue;
    const a = porColaborador[ant];
    const b = porColaborador[k];
    porColaborador[ant] = {
      ...b,
      minutos: a.minutos + b.minutos,
      minutosParado: a.minutosParado + b.minutosParado,
      viraDia: true,
      inicioIso: a.inicioIso,
    };
    porColaborador.splice(k, 1);
    k--;
  }

  const totalMinutos = porColaborador.reduce((t, c) => t + c.minutos, 0);
  const dias = [...new Set(porColaborador.flatMap(c => {
    const ds = [diaLocal(new Date(c.inicioIso).getTime())];
    if (c.fimIso) ds.push(diaLocal(new Date(c.fimIso).getTime()));
    return ds;
  }))].sort();
  if (erros.length > 0 || sessoes.length === 0) {
    if (erros.length === 0) erros.push('Nenhuma hora trabalhada para lançar.');
    return { erros, processo: null, sessoes: [], porColaborador, totalMinutos, dias };
  }

  const algumAberto = porColaborador.some(c => c.aberto);
  const algumTrabalhando = porColaborador.some(c => c.aberto && !c.pausado);
  const status: StatusLancamento = !algumAberto ? 'FINALIZADO' : algumTrabalhando ? 'EM_ANDAMENTO' : 'PAUSADO';
  const inicioProc = Math.min(...porColaborador.map(c => new Date(c.inicioIso).getTime()));
  const fimProc = algumAberto ? null : Math.max(...porColaborador.map(c => new Date(c.fimIso!).getTime()));
  return {
    erros: [],
    processo: {
      id: gerarId(),
      numero_processo: r.numeroProcesso.trim(),
      cliente_id: r.cliente.replace(/\s+/g, ' ').trim().toUpperCase(),
      cacamba: r.cacamba.trim(),
      material: r.material.trim().toUpperCase(),
      peso_kg: peso,
      rua: r.rua,
      molhado: r.condicao === 'MOLHADO',
      galpao: r.galpao,
      criado_em: new Date(inicioProc).toISOString(),
      finalizado_em: fimProc === null ? null : new Date(fimProc).toISOString(),
      status,
      // Tempo com alguém na rua (noite entre um dia e outro não conta).
      tempo_execucao_ms: Math.round(uniaoMs(naRua)),
      // Em andamento: o relógio da rua segue a partir de agora no Centro de Operação.
      execucao_iniciada_em: status === 'EM_ANDAMENTO' ? new Date(agora).toISOString() : null,
      pausado_em: status === 'PAUSADO' && pausaAbertaMaisRecente !== null ? new Date(pausaAbertaMaisRecente).toISOString() : null,
    },
    sessoes,
    porColaborador,
    totalMinutos,
    dias,
  };
}

/**
 * Junta o rascunho do aparelho com o do servidor: vale o mais recente.
 * Se a posição foi limpa/lançada no servidor DEPOIS da última edição local,
 * a cópia local é descartada (evita "ressuscitar" um processo já lançado).
 */
export function mesclarRascunhos(
  locais: Partial<Record<SlotManual, RascunhoManual>>,
  servidor: Record<string, { rascunho?: RascunhoManual; limpoEm?: string }>
): { rascunhos: Partial<Record<SlotManual, RascunhoManual>>; enviar: SlotManual[] } {
  const rascunhos: Partial<Record<SlotManual, RascunhoManual>> = {};
  const enviar: SlotManual[] = [];
  for (const slot of SLOTS_MANUAIS) {
    const local = locais[slot];
    const remoto = servidor[String(slot)];
    const tLocal = local ? new Date(local.atualizadoEm).getTime() : -Infinity;
    if (remoto?.rascunho) {
      const tRemoto = new Date(remoto.rascunho.atualizadoEm).getTime();
      if (local && tLocal > tRemoto) { rascunhos[slot] = local; enviar.push(slot); }
      else rascunhos[slot] = remoto.rascunho;
    } else if (remoto?.limpoEm) {
      if (local && tLocal > new Date(remoto.limpoEm).getTime()) { rascunhos[slot] = local; enviar.push(slot); }
    } else if (local) {
      rascunhos[slot] = local;
      enviar.push(slot);
    }
  }
  return { rascunhos, enviar };
}

/**
 * O rascunho tem algo digitado? (data e galpão vêm preenchidos por padrão e não contam.)
 * Rascunho sem conteúdo = posição Livre.
 */
export function rascunhoTemConteudo(r: RascunhoManual | undefined | null): boolean {
  if (!r) return false;
  return Boolean(
    r.numeroProcesso.trim() || r.cacamba.trim() || r.pesoKg.trim() || r.condicao || r.cliente.trim() ||
    r.material.trim() || r.rua || r.colaboradores.length > 0 || !!r.startEm || (r.fotos ?? []).length > 0 || (r.videos ?? []).length > 0
  );
}

// ───────────────────────── Botões inteligentes (iguais aos do Centro de Operação) ─────────────────────────

export const MOTIVO_ALMOCO = 'Almoço / Refeição';

/** A operação está pausada? (alguma parada da equipe começou e ainda não terminou) */
export function operacaoPausada(r: RascunhoManual): boolean {
  return r.colaboradores.some(c => !c.fim.trim() && c.paradas.some(p => HORA.test(p.inicio) && !p.fim.trim()));
}

/**
 * Lança a mesma parada (almoço, pausa da operação…) para toda a equipe que já tem início.
 * `fim` vazio = parada aberta (operação pausada agora; "Retomar" fecha).
 * Quem já tem uma parada com o mesmo motivo e início não recebe outra.
 */
export function adicionarParadaEquipe(
  r: RascunhoManual,
  parada: { motivo: string; inicio: string; fim: string; data?: string },
  gerarId: () => string = () => crypto.randomUUID()
): { rascunho: RascunhoManual; afetados: number } {
  let afetados = 0;
  const colaboradores = r.colaboradores.map(c => {
    if (!HORA.test(c.inicio)) return c;
    if (!parada.fim && c.fim.trim()) return c; // já saiu: não pausa
    if (c.paradas.some(p => p.motivo === parada.motivo && p.inicio === parada.inicio && (p.data ?? '') === (parada.data ?? ''))) return c;
    afetados++;
    const { data, ...resto } = parada;
    return { ...c, paradas: [...c.paradas, { id: gerarId(), ...resto, ...(data ? { data } : {}) }] };
  });
  return { rascunho: { ...r, colaboradores }, afetados };
}

/** Retoma a operação: fecha no horário `hhmm` toda parada que estava aberta. */
export function retomarOperacao(r: RascunhoManual, hhmm: string, dia?: string): RascunhoManual {
  return {
    ...r,
    colaboradores: r.colaboradores.map(c => ({
      ...c,
      // Grava também o DIA do retorno (a pausa pode ter atravessado a noite).
      paradas: c.paradas.map(p => (HORA.test(p.inicio) && !p.fim.trim() ? { ...p, fim: hhmm, ...(dia ? { dataFim: dia } : {}) } : p)),
    })),
  };
}

/** "Editar Tudo": aplica início/fim/função para toda a equipe (campo vazio = não mexe). */
export function aplicarParaEquipe(r: RascunhoManual, v: { inicio?: string; fim?: string; funcao?: string }): RascunhoManual {
  return {
    ...r,
    colaboradores: r.colaboradores.map(c => ({
      ...c,
      ...(v.inicio ? { inicio: v.inicio } : {}),
      ...(v.fim ? { fim: v.fim } : {}),
      ...(v.funcao ? { funcao: v.funcao } : {}),
    })),
  };
}

/**
 * Tempo de execução do processo: tempo em que havia alguém na rua (a noite entre
 * um dia e outro não conta). Com alguém ainda trabalhando (sem fim), conta até agora.
 */
export function tempoExecucaoMin(r: RascunhoManual, agoraMs: number = Date.now()): number {
  const intervalos: { ini: number; fim: number }[] = [];
  for (const c of r.colaboradores) {
    const it = intervaloColaborador(r, c);
    if (!it) continue;
    intervalos.push({ ini: it.ini, fim: it.fim ?? Math.max(it.ini, agoraMs) });
  }
  return Math.round(uniaoMs(intervalos) / MIN);
}

/**
 * "Continuar em outro dia": a mesma pessoa volta para a rua em outro dia —
 * nova linha logo abaixo, com o mesmo nome e função, no dia informado.
 */
export function continuarEmOutroDia(
  r: RascunhoManual, colaboradorId: string, dia: string, gerarId: () => string = () => crypto.randomUUID()
): RascunhoManual {
  const idx = r.colaboradores.findIndex(c => c.id === colaboradorId);
  if (idx < 0) return r;
  const c = r.colaboradores[idx];
  const nova: ColaboradorManual = { id: gerarId(), nome: c.nome, funcao: c.funcao, inicio: '', fim: '', paradas: [], dataInicio: dia };
  const colaboradores = [...r.colaboradores];
  colaboradores.splice(idx + 1, 0, nova);
  return { ...r, colaboradores };
}
