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
import { rotuloComFuncao, FUNCAO_PADRAO } from '../funcoes/funcoesOperacionais.ts';
import { RUAS_PRODUCAO } from '../ruas/ruas.ts';

export const SLOTS_MANUAIS = [1, 2, 3, 4, 5] as const;
export type SlotManual = (typeof SLOTS_MANUAIS)[number];

export interface ParadaManual { id: string; motivo: string; inicio: string; fim: string }
export interface ColaboradorManual {
  id: string; nome: string; funcao: string; inicio: string; fim: string; paradas: ParadaManual[];
  /** true = o fim foi preenchido pela parada automática das 15:45 (não digitado). */
  fimAutomatico?: boolean;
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
  atualizadoEm: string;
}

export interface SessaoGerada {
  id: string;
  operador_nome: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  status: 'PAUSADO' | 'FINALIZADO';
  motivo_parada: string | null;
}

export interface ResultadoLancamento {
  erros: string[];
  processo: {
    id: string; numero_processo: string; cliente_id: string; cacamba: string; material: string; peso_kg: number;
    rua: string; molhado: boolean; galpao: string; criado_em: string; finalizado_em: string;
  } | null;
  sessoes: SessaoGerada[];
  porColaborador: { id: string; nome: string; minutos: number; minutosParado: number; viraDia: boolean }[];
  totalMinutos: number;
}

const HORA = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const MIN = 60_000;

export function rascunhoVazio(slot: SlotManual, hoje: string): RascunhoManual {
  return {
    slot, data: hoje, numeroProcesso: '', cacamba: '', pesoKg: '', condicao: '', cliente: '', material: '',
    galpao: '', rua: '', colaboradores: [], fotos: [], atualizadoEm: new Date().toISOString(),
  };
}

/** "07:30" no dia `data`, empurrado para o dia seguinte se ficar antes de `naoAntesDe`. */
function absoluto(data: string, hhmm: string, naoAntesDe?: number): number {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(`${data}T00:00:00`);
  d.setHours(h, m, 0, 0);
  let t = d.getTime();
  if (naoAntesDe !== undefined && t < naoAntesDe) t += 24 * 60 * MIN;
  return t;
}

export function montarLancamento(
  r: RascunhoManual,
  opcoes: { agoraMs?: number; gerarId?: () => string } = {}
): ResultadoLancamento {
  const agora = opcoes.agoraMs ?? Date.now();
  const gerarId = opcoes.gerarId ?? (() => crypto.randomUUID());
  const erros: string[] = [];

  // ── Dados do processo ──
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.data)) erros.push('Informe a data do processo.');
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
  const nomesVistos = new Set<string>();

  for (const [i, c] of r.colaboradores.entries()) {
    const quem = c.nome.trim() || `Colaborador ${i + 1}`;
    if (c.nome.trim().length < 2) { erros.push(`${quem}: informe o nome.`); continue; }
    const chave = c.nome.trim().toLowerCase();
    if (nomesVistos.has(chave)) { erros.push(`${quem}: nome repetido — junte as horas na mesma pessoa.`); continue; }
    nomesVistos.add(chave);
    if (!HORA.test(c.inicio) || !HORA.test(c.fim)) { erros.push(`${quem}: informe hora de início e de fim (ex.: 07:00).`); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.data)) continue;

    const ini = absoluto(r.data, c.inicio);
    const fim = absoluto(r.data, c.fim, ini + MIN);
    if (fim - ini > 16 * 60 * MIN) { erros.push(`${quem}: jornada de mais de 16h — confira os horários.`); continue; }
    if (fim > agora) { erros.push(`${quem}: o fim (${c.fim}) ainda não aconteceu.`); continue; }

    const paradas: { ini: number; fim: number; motivo: string; texto: string }[] = [];
    let paradaInvalida = false;
    for (const p of c.paradas) {
      const texto = `${p.motivo || 'parada'} ${p.inicio}–${p.fim}`;
      if (!p.motivo) { erros.push(`${quem}: escolha o motivo da parada.`); paradaInvalida = true; continue; }
      if (HORA.test(p.inicio) && !p.fim.trim()) { erros.push(`${quem}: a parada "${p.motivo}" (${p.inicio}) ainda está aberta — clique em "Retomar Operação" ou informe o fim.`); paradaInvalida = true; continue; }
      if (!HORA.test(p.inicio) || !HORA.test(p.fim)) { erros.push(`${quem}: parada "${p.motivo}" sem horário de início e fim.`); paradaInvalida = true; continue; }
      const pi = absoluto(r.data, p.inicio, ini);
      const pf = absoluto(r.data, p.fim, pi + MIN);
      if (pi < ini || pf > fim) { erros.push(`${quem}: a parada ${texto} está fora do horário de trabalho (${c.inicio}–${c.fim}).`); paradaInvalida = true; continue; }
      paradas.push({ ini: pi, fim: pf, motivo: p.motivo, texto });
    }
    if (paradaInvalida) continue;
    paradas.sort((a, b) => a.ini - b.ini);
    const sobreposta = paradas.find((p, k) => k > 0 && p.ini < paradas[k - 1].fim);
    if (sobreposta) { erros.push(`${quem}: a parada ${sobreposta.texto} se sobrepõe a outra.`); continue; }

    const nome = rotuloComFuncao(c.nome, c.funcao || FUNCAO_PADRAO);
    let cursor = ini;
    let minutos = 0;
    for (const p of paradas) {
      if (p.ini > cursor) {
        sessoes.push({ id: gerarId(), operador_nome: nome, data_hora_inicio: new Date(cursor).toISOString(),
          data_hora_fim: new Date(p.ini).toISOString(), status: 'PAUSADO', motivo_parada: p.motivo });
        minutos += (p.ini - cursor) / MIN;
      }
      cursor = p.fim;
    }
    if (fim > cursor) {
      sessoes.push({ id: gerarId(), operador_nome: nome, data_hora_inicio: new Date(cursor).toISOString(),
        data_hora_fim: new Date(fim).toISOString(), status: 'FINALIZADO', motivo_parada: null });
      minutos += (fim - cursor) / MIN;
    }
    porColaborador.push({
      id: c.id,
      nome,
      minutos: Math.round(minutos),
      minutosParado: Math.round(paradas.reduce((t, p) => t + (p.fim - p.ini) / MIN, 0)),
      viraDia: new Date(fim).getDate() !== new Date(ini).getDate(),
    });
  }

  const totalMinutos = porColaborador.reduce((t, c) => t + c.minutos, 0);
  if (erros.length > 0 || sessoes.length === 0) {
    if (erros.length === 0) erros.push('Nenhuma hora trabalhada para lançar.');
    return { erros, processo: null, sessoes: [], porColaborador, totalMinutos };
  }

  const inicioProc = Math.min(...sessoes.map(s => new Date(s.data_hora_inicio).getTime()));
  const fimProc = Math.max(...sessoes.map(s => new Date(s.data_hora_fim).getTime()));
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
      finalizado_em: new Date(fimProc).toISOString(),
    },
    sessoes,
    porColaborador,
    totalMinutos,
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
    r.material.trim() || r.rua || r.colaboradores.length > 0 || (r.fotos ?? []).length > 0
  );
}

// ───────────────────────── Botões inteligentes + parada das 15:45 ─────────────────────────

/** Horário em que as caçambas param (combinado com os supervisores). */
export const HORARIO_PARADA_CACAMBAS = '15:45';
export const MOTIVO_ALMOCO = 'Almoço / Refeição';

const minutosDoDia = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/**
 * Parada automática das 15:45 — igual ao app ao vivo: quem começou antes das 15:45
 * e ficou com a hora aberta (sem "Fim") tem a hora parada às 15:45, assim que esse
 * horário passa no dia do processo. Paradas da equipe ainda abertas também fecham às 15:45.
 * Não mexe em horário que o apontador digitou. Devolve null quando não há nada a parar.
 */
export function aplicarParadaAutomatica(r: RascunhoManual, agoraMs: number = Date.now()): RascunhoManual | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.data)) return null;
  if (agoraMs < absoluto(r.data, HORARIO_PARADA_CACAMBAS)) return null;
  const corte = minutosDoDia(HORARIO_PARADA_CACAMBAS);
  let mudou = false;
  const colaboradores = r.colaboradores.map(c => {
    if (!HORA.test(c.inicio) || c.fim.trim() || minutosDoDia(c.inicio) >= corte) return c;
    mudou = true;
    return {
      ...c,
      fim: HORARIO_PARADA_CACAMBAS,
      fimAutomatico: true,
      paradas: c.paradas.map(p => (HORA.test(p.inicio) && !p.fim.trim() ? { ...p, fim: HORARIO_PARADA_CACAMBAS } : p)),
    };
  });
  return mudou ? { ...r, colaboradores } : null;
}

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
  parada: { motivo: string; inicio: string; fim: string },
  gerarId: () => string = () => crypto.randomUUID()
): { rascunho: RascunhoManual; afetados: number } {
  let afetados = 0;
  const colaboradores = r.colaboradores.map(c => {
    if (!HORA.test(c.inicio)) return c;
    if (!parada.fim && c.fim.trim()) return c; // já saiu: não pausa
    if (c.paradas.some(p => p.motivo === parada.motivo && p.inicio === parada.inicio)) return c;
    afetados++;
    return { ...c, paradas: [...c.paradas, { id: gerarId(), ...parada }] };
  });
  return { rascunho: { ...r, colaboradores }, afetados };
}

/** Retoma a operação: fecha no horário `hhmm` toda parada que estava aberta. */
export function retomarOperacao(r: RascunhoManual, hhmm: string): RascunhoManual {
  return {
    ...r,
    colaboradores: r.colaboradores.map(c => ({
      ...c,
      paradas: c.paradas.map(p => (HORA.test(p.inicio) && !p.fim.trim() ? { ...p, fim: hhmm } : p)),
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
      ...(v.fim ? { fim: v.fim, fimAutomatico: false } : {}),
      ...(v.funcao ? { funcao: v.funcao } : {}),
    })),
  };
}

/**
 * Tempo de execução do processo: do primeiro início até o último fim.
 * Com alguém ainda trabalhando (sem fim), conta até agora (no máximo até as 15:45 do dia).
 */
export function tempoExecucaoMin(r: RascunhoManual, agoraMs: number = Date.now()): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.data)) return 0;
  let ini = Infinity;
  let fim = -Infinity;
  for (const c of r.colaboradores) {
    if (!HORA.test(c.inicio)) continue;
    const i = absoluto(r.data, c.inicio);
    ini = Math.min(ini, i);
    if (HORA.test(c.fim)) fim = Math.max(fim, absoluto(r.data, c.fim, i + MIN));
    else fim = Math.max(fim, Math.min(agoraMs, Math.max(i, absoluto(r.data, HORARIO_PARADA_CACAMBAS, i))));
  }
  return Number.isFinite(ini) && fim > ini ? Math.round((fim - ini) / MIN) : 0;
}

/** Avisos que não bloqueiam o lançamento (ex.: fim depois das 15:45). */
export function avisosLancamento(r: RascunhoManual): string[] {
  const corte = minutosDoDia(HORARIO_PARADA_CACAMBAS);
  return r.colaboradores
    .filter(c => HORA.test(c.inicio) && HORA.test(c.fim) && minutosDoDia(c.inicio) < corte && minutosDoDia(c.fim) > corte)
    .map(c => `${c.nome.trim() || 'Colaborador'}: fim às ${c.fim}, depois do horário de parada das caçambas (${HORARIO_PARADA_CACAMBAS}).`);
}
