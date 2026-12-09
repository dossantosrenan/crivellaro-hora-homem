/**
 * Cálculos da aba Monte & Umidade (espelha a planilha "Separação Auditoria"
 * e o "Resumo por Cliente / por Material").
 */
export interface RegistroMonteUmidade {
  id: string;
  tipo?: 'MONTE' | 'UMIDADE';
  cliente: string;
  numeroProcesso: string;
  cacamba: string;
  material: string;
  pesoKg: number;
  rua: string;
  molhado: boolean;
  operadores?: string[];
  operador1: string | null;
  operador2: string | null;
  inicio: string;
  fim: string | null;
  almocoMin: number;
  galpao: string | null;
  observacao: string | null;
  criadoPor: string;
  atualizadoPor: string | null;
  createdAt: string;
  updatedAt: string;
}


/** Operadores do registro (lista nova; registros antigos usam operador1/operador2). */
export function operadoresDe(r: Pick<RegistroMonteUmidade, 'operadores' | 'operador1' | 'operador2'>): string[] {
  const lista = r.operadores && r.operadores.length ? r.operadores : [r.operador1, r.operador2];
  return lista.filter((n): n is string => !!n && !!n.trim());
}

/** Minutos líquidos (fim − início − almoço). null enquanto não tem fim. */
export function minutosLiquidos(r: Pick<RegistroMonteUmidade, 'inicio' | 'fim' | 'almocoMin'>): number | null {
  if (!r.fim) return null;
  const min = (new Date(r.fim).getTime() - new Date(r.inicio).getTime()) / 60_000 - (r.almocoMin || 0);
  return Math.max(0, min);
}

export function qtdOperadores(r: Pick<RegistroMonteUmidade, 'operadores' | 'operador1' | 'operador2'>): number {
  return operadoresDe(r).length;
}

/** Hora-homem = horas líquidas × nº de operadores. */
export function horaHomem(r: RegistroMonteUmidade): number | null {
  const min = minutosLiquidos(r);
  if (min === null) return null;
  return (min / 60) * qtdOperadores(r);
}

export function kgPorHH(r: RegistroMonteUmidade): number | null {
  const hh = horaHomem(r);
  return hh && hh > 0 ? r.pesoKg / hh : null;
}

export interface LinhaResumo { chave: string; qtd: number; pesoKg: number; pct: number; }

export function resumirPor(registros: RegistroMonteUmidade[], campo: 'cliente' | 'material'): LinhaResumo[] {
  const total = registros.reduce((s, r) => s + r.pesoKg, 0);
  const mapa = new Map<string, { qtd: number; pesoKg: number }>();
  for (const r of registros) {
    const chave = (r[campo] || '—').trim().toUpperCase();
    const atual = mapa.get(chave) ?? { qtd: 0, pesoKg: 0 };
    atual.qtd += 1;
    atual.pesoKg += r.pesoKg;
    mapa.set(chave, atual);
  }
  return [...mapa.entries()]
    .map(([chave, v]) => ({ chave, ...v, pct: total > 0 ? v.pesoKg / total : 0 }))
    .sort((a, b) => b.pesoKg - a.pesoKg);
}

export interface Totais {
  registros: number;
  pesoKg: number;
  molhados: number;
  pesoMolhadoKg: number;
  emAberto: number;
  hh: number;
  kgPorHH: number | null;
}

export function totais(registros: RegistroMonteUmidade[]): Totais {
  let pesoKg = 0, molhados = 0, pesoMolhadoKg = 0, emAberto = 0, hh = 0, pesoComHH = 0;
  for (const r of registros) {
    pesoKg += r.pesoKg;
    if (r.molhado) { molhados += 1; pesoMolhadoKg += r.pesoKg; }
    const h = horaHomem(r);
    if (h === null) emAberto += 1;
    else if (h > 0) { hh += h; pesoComHH += r.pesoKg; }
  }
  return { registros: registros.length, pesoKg, molhados, pesoMolhadoKg, emAberto, hh, kgPorHH: hh > 0 ? pesoComHH / hh : null };
}

/** "AAAA-MM" do horário local do registro. */
export function mesLocal(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
