import * as XLSX from 'xlsx';

export type RowStatus = 'VALID' | 'WARNING' | 'BLOCKED';

export interface ParsedExcelRow {
  rowIndex: number;
  data: string;
  galpao: string;
  cliente: string;
  processo: string;
  cacamba: string;
  material: string;
  pesoKg: number;
  rua: string;
  molhado: boolean;
  operadores: string[];
  horaInicio: string;
  horaFim: string;
  almocoMin: number;
  status: RowStatus;
  mensagens: string[];
}

const OPERADOR_ALIASES: Record<string, string> = {
  whoshiton: 'Washington',
  washinton: 'Washington',
  washington: 'Washington',
  joao: 'João',
  jose: 'José',
};

function normalizeOperador(raw: string): string {
  const clean = raw.trim();
  const key = clean.toLowerCase();
  if (OPERADOR_ALIASES[key]) return OPERADOR_ALIASES[key];
  return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizeRua(raw: unknown): string {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  if (/^\d+\.\d$/.test(str)) {
    const [a, b] = str.split('.');
    return `${a}.${b}0`;
  }
  return str;
}

function normalizeDate(raw: unknown): string {
  if (typeof raw === 'number') {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  const str = String(raw ?? '').trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    const [d, m, y] = str.split('/');
    return `${y}-${m}-${d}`;
  }
  return str || new Date().toISOString().slice(0, 10);
}

export function downloadTemplateXlsx(): void {
  const headers = [
    'DATA',
    'GALPAO',
    'CLIENTE',
    'PROCESSO',
    'CACAMBA',
    'MATERIAL',
    'PESO_KG',
    'RUA',
    'MOLHADO',
    'OPERADORES',
    'HORA_INICIO',
    'HORA_FIM',
    'ALMOCO',
  ];

  const sample = [
    {
      DATA: '2026-12-02',
      GALPAO: 'G2',
      CLIENTE: 'Cliente Exemplo',
      PROCESSO: 'PROC-1001',
      CACAMBA: 'CAC-04',
      MATERIAL: 'PAPELAO',
      PESO_KG: 1250,
      RUA: '2.10',
      MOLHADO: 'NAO',
      OPERADORES: 'Washington, Carlos, Marcos',
      HORA_INICIO: '08:00',
      HORA_FIM: '12:00',
      ALMOCO: 0,
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sample, { header: headers });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Apontamentos');
  XLSX.writeFile(wb, 'Modelo_Importacao_HH_Crivellaro.xlsx');
}

export async function parseAndValidateExcel(file: File): Promise<ParsedExcelRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  const seenKeys = new Set<string>();

  return rawRows.map((row, idx) => {
    const data = normalizeDate(row.DATA ?? row.data);
    const galpao = String(row.GALPAO ?? row.galpao ?? 'G2').trim() || 'G2';
    const cliente = String(row.CLIENTE ?? row.cliente ?? '').trim();
    const processo = String(row.PROCESSO ?? row.processo ?? '').trim();
    const cacamba = String(row.CACAMBA ?? row.cacamba ?? '').trim();
    const material = String(row.MATERIAL ?? row.material ?? '').trim();
    const pesoKg = Number(row.PESO_KG ?? row.peso_kg ?? 0) || 0;
    const rua = normalizeRua(row.RUA ?? row.rua);
    const molhadoRaw = String(row.MOLHADO ?? row.molhado ?? '').trim().toUpperCase();
    const molhado = ['SIM', 'S', 'TRUE', '1', 'YES'].includes(molhadoRaw);

    const opRaw = String(row.OPERADORES ?? row.operadores ?? '');
    const operadores = opRaw
      .split(/[,;/]+/)
      .map((s) => normalizeOperador(s))
      .filter(Boolean);

    const horaInicio = String(row.HORA_INICIO ?? row.hora_inicio ?? '').trim();
    const horaFim = String(row.HORA_FIM ?? row.hora_fim ?? '').trim();
    const almocoMin = Number(row.ALMOCO ?? row.almoco ?? 0) || 0;

    const mensagens: string[] = [];
    let status: RowStatus = 'VALID';

    const dupKey = `${processo}|${cliente}|${cacamba}`.toLowerCase();
    if (processo && cliente && cacamba) {
      if (seenKeys.has(dupKey)) {
        status = 'BLOCKED';
        mensagens.push('Registro duplicado (Processo + Cliente + Caçamba)');
      } else {
        seenKeys.add(dupKey);
      }
    }

    if (!horaInicio || !horaFim) {
      status = 'BLOCKED';
      mensagens.push('Hora início ou hora fim ausente');
    }

    if (!rua || !material || operadores.length === 0) {
      status = 'BLOCKED';
      mensagens.push('Rua, Material ou Operadores ausentes');
    }

    if (status !== 'BLOCKED') {
      if (pesoKg < 400 || pesoKg > 3500) {
        status = 'WARNING';
        mensagens.push(`Peso fora da faixa usual (${pesoKg} kg)`);
      }
      if (rua === '2.02' && operadores.length > 4) {
        status = 'WARNING';
        mensagens.push(`Equipe > 4 operadores na Rua 2.02 (${operadores.length})`);
      }
    }

    if (mensagens.length === 0) {
      mensagens.push('Pronta para importação');
    }

    return {
      rowIndex: idx + 2,
      data,
      galpao,
      cliente,
      processo,
      cacamba,
      material,
      pesoKg,
      rua,
      molhado,
      operadores,
      horaInicio,
      horaFim,
      almocoMin,
      status,
      mensagens,
    };
  });
}

export async function submitBatchImport(
  rows: ParsedExcelRow[],
  autor: string
): Promise<{ ok: boolean; importedCount: number; message: string }> {
  const validRows = rows.filter((r) => r.status !== 'BLOCKED');
  const response = await fetch('/api/importacao/lote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      autor,
      itens: validRows.map((r) => ({
        data: r.data,
        galpao: r.galpao,
        cliente: r.cliente,
        processo: r.processo,
        cacamba: r.cacamba,
        material: r.material,
        pesoKg: r.pesoKg,
        rua: r.rua,
        molhado: r.molhado,
        operadores: r.operadores,
        horaInicio: r.horaInicio,
        horaFim: r.horaFim,
        almocoMin: r.almocoMin,
      })),
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || 'Erro ao importar lote para o servidor');
  }

  return response.json();
}
