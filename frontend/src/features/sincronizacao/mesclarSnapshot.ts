/**
 * mesclarSnapshot.ts — junta a cópia do aparelho com a do banco central, SEM perder o
 * que o aparelho ainda não conseguiu salvar e SEM desfazer o que outro aparelho salvou.
 *
 * Cada item (processo ou sessão) tem uma "base": a versão do banco que este aparelho
 * conhece e uma assinatura do conteúdo naquele momento.
 *  - Conteúdo local igual à base → o aparelho não mexeu: vale o banco (pega o que os
 *    outros aparelhos e o Master gravaram).
 *  - Conteúdo local diferente da base → alteração do aparelho ainda não confirmada:
 *    vale o aparelho, e o envio leva a versão antiga. Se outro aparelho gravou no
 *    meio tempo, o servidor recusa (conflito) e o aparelho fica com a cópia do banco.
 *
 * Regras que valem sempre (por id):
 *  1. Processo FINALIZADO no banco → vale o banco (está travado; só o Master corrige).
 *  2. Processo REABERTO pelo Master depois que o aparelho o finalizou → vale o banco.
 *  3. Item recusado pelo servidor (conflito) → vale o banco.
 *  Itens excluídos pelo Master são descartados; itens só do aparelho são mantidos.
 *
 * Sem base guardada (aparelho que ainda usava a versão anterior do app) valem as regras
 * antigas: com alterações pendentes vale o aparelho; finalizar é um caminho sem volta
 * (processo finalizado / sessão encerrada no aparelho e aberta no banco → vale o aparelho).
 */
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';

export const PENDENTE_KEY = 'crivellaro_hh_pendente_v1';
export const BASES_KEY = 'crivellaro_hh_bases_v1';

export interface SnapshotRemoto {
  processos: ProcessoCacamba[];
  alocacoes: AlocacaoOperador[];
  excluidos?: { processos: string[]; sessoes: string[] };
}

/** Versão do banco (v) e assinatura do conteúdo (h) que o aparelho conhece. */
export interface Base { v: string | null; h: string }
export interface Bases { p: Record<string, Base>; a: Record<string, Base> }

export const basesVazias = (): Bases => ({ p: {}, a: {} });

const data = (d: string | null | undefined) => {
  if (!d) return null;
  const t = new Date(d).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : d;
};

/** FNV-1a de 32 bits: basta para saber se o conteúdo mudou (não é segurança). */
function resumo(texto: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}.${texto.length.toString(36)}`;
}

/** Só os campos que o banco guarda, no mesmo formato que ele devolve. */
export function assinaturaProcesso(p: ProcessoCacamba): string {
  return resumo(JSON.stringify([
    p.id, p.numero_processo, p.cliente_id, p.cacamba, p.material, p.peso_kg, p.rua, p.molhado, p.status,
    data(p.criado_em), data(p.finalizado_em), Math.round(p.tempo_execucao_ms ?? 0),
    data(p.execucao_iniciada_em), data(p.pausado_em), p.galpao ?? null,
  ]));
}

export function assinaturaAlocacao(a: AlocacaoOperador): string {
  // A rua da sessão não entra: o banco usa a rua do processo.
  return resumo(JSON.stringify([
    a.id, a.processo_id, a.operador_nome, data(a.data_hora_inicio), data(a.data_hora_fim),
    a.desconto_almoco_min, a.status, a.motivo_parada ?? null,
  ]));
}

const baseDoRemoto = <T extends { versao?: string | null }>(item: T, assinar: (x: T) => string): Base =>
  ({ v: item.versao ?? null, h: assinar(item) });

interface Regras<T> {
  assinar: (x: T) => string;
  /** O banco vence sempre (finalizado no banco, reaberto pelo Master, conflito). */
  bancoVence: (r: T, l: T) => boolean;
  /** Aparelho sem base guardada: regras antigas de quem vence. */
  aparelhoVenceSemBase: (r: T, l: T) => boolean;
  /** Item que só existe no aparelho: continua? */
  manterSoLocal: (l: T) => boolean;
}

function mesclarItens<T extends { id: string; versao?: string | null }>(
  remotos: T[], locais: T[], basesSalvas: Record<string, Base>, regras: Regras<T>,
) {
  const local = new Map(locais.map(x => [x.id, x]));
  const bases: Record<string, Base> = {};
  const itens = remotos.map(r => {
    const l = local.get(r.id);
    const salva = basesSalvas[r.id];
    if (!l || regras.bancoVence(r, l)) { bases[r.id] = baseDoRemoto(r, regras.assinar); return r; }
    if (salva) {
      // O aparelho mexeu desde a última vez que falou com o banco? Então guarda a alteração.
      if (regras.assinar(l) !== salva.h) { bases[r.id] = salva; return l; }
      bases[r.id] = baseDoRemoto(r, regras.assinar);
      return r;
    }
    bases[r.id] = baseDoRemoto(r, regras.assinar);
    return regras.aparelhoVenceSemBase(r, l) ? l : r;
  });
  const idsRemotos = new Set(remotos.map(x => x.id));
  // Só no aparelho: fica sem base, para ser enviado como novo.
  for (const l of locais) if (!idsRemotos.has(l.id) && regras.manterSoLocal(l)) itens.push(l);
  return { itens, bases };
}

export function mesclarSnapshot(
  remoto: SnapshotRemoto,
  locaisP: ProcessoCacamba[],
  locaisA: AlocacaoOperador[],
  pendente: boolean,
  basesSalvas: Bases = basesVazias(),
  /** Ids recusados pelo servidor (conflito): a cópia do banco vence. */
  recusados: Set<string> = new Set(),
) {
  const excluidosP = new Set(remoto.excluidos?.processos ?? []);
  const excluidosS = new Set(remoto.excluidos?.sessoes ?? []);
  const finalizadoNoBanco = new Set(remoto.processos.filter(p => p.status === 'FINALIZADO').map(p => p.id));

  const reabertoDepois = (r: ProcessoCacamba, l: ProcessoCacamba) =>
    !!r.reaberto_em && l.status === 'FINALIZADO' &&
    (!l.finalizado_em || new Date(l.finalizado_em).getTime() <= new Date(r.reaberto_em).getTime());

  const p = mesclarItens(remoto.processos, locaisP, basesSalvas.p, {
    assinar: assinaturaProcesso,
    bancoVence: (r, l) => r.status === 'FINALIZADO' || reabertoDepois(r, l) || recusados.has(r.id),
    aparelhoVenceSemBase: (_r, l) => pendente || l.status === 'FINALIZADO',
    manterSoLocal: l => !excluidosP.has(l.id),
  });
  const a = mesclarItens(remoto.alocacoes, locaisA, basesSalvas.a, {
    assinar: assinaturaAlocacao,
    bancoVence: r => finalizadoNoBanco.has(r.processo_id) || recusados.has(r.id),
    aparelhoVenceSemBase: (r, l) => pendente || (!!l.data_hora_fim && !r.data_hora_fim),
    // Processo travado no banco: sessão nova do aparelho não entra (o servidor recusaria).
    manterSoLocal: l => !excluidosS.has(l.id) && !excluidosP.has(l.processo_id) && !finalizadoNoBanco.has(l.processo_id),
  });

  const bases: Bases = { p: p.bases, a: a.bases };
  const envio = alteracoesParaEnviar(p.itens, a.itens, bases);
  const precisaEnviar = envio.processos.length > 0 || envio.alocacoes.length > 0;
  return { processos: p.itens, alocacoes: a.itens, bases, precisaEnviar };
}

/**
 * O que mudou no aparelho desde a última conversa com o banco. Cada item vai com a
 * versão que o aparelho conhecia (null = item novo).
 */
export function alteracoesParaEnviar(processos: ProcessoCacamba[], alocacoes: AlocacaoOperador[], bases: Bases) {
  const mudou = <T extends { id: string }>(x: T, b: Record<string, Base>, assinar: (x: T) => string) =>
    !b[x.id] || b[x.id].h !== assinar(x);
  return {
    processos: processos
      .filter(x => mudou(x, bases.p, assinaturaProcesso))
      .map(x => ({ ...x, versao: bases.p[x.id]?.v ?? null })),
    alocacoes: alocacoes
      .filter(x => mudou(x, bases.a, assinaturaAlocacao))
      .map(x => ({ ...x, versao: bases.a[x.id]?.v ?? null })),
  };
}

export function lerPendente(): boolean {
  try { return localStorage.getItem(PENDENTE_KEY) === '1'; } catch { return false; }
}
export function marcarPendente(v: boolean) {
  try { v ? localStorage.setItem(PENDENTE_KEY, '1') : localStorage.removeItem(PENDENTE_KEY); } catch { /* sem armazenamento */ }
}

/** Bases guardadas no aparelho. Sem nada guardado = aparelho vindo da versão anterior do app. */
export function lerBases(): Bases {
  try {
    const raw = localStorage.getItem(BASES_KEY);
    const b = raw ? JSON.parse(raw) : null;
    return b && typeof b === 'object' && b.p && b.a ? b as Bases : basesVazias();
  } catch {
    return basesVazias();
  }
}
export function salvarBases(b: Bases) {
  try { localStorage.setItem(BASES_KEY, JSON.stringify(b)); } catch { /* sem armazenamento */ }
}
