import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';
import {
  ParsedExcelRow,
  downloadTemplateXlsx,
  parseAndValidateExcel,
  submitBatchImport,
} from '../../services/excelBatchService';

interface ExcelBatchUploaderProps {
  autor?: string;
  onImportSuccess?: () => void;
}

export const ExcelBatchUploader: React.FC<ExcelBatchUploaderProps> = ({
  autor = 'IMPORTACAO_EXCEL',
  onImportSuccess,
}) => {
  const [rows, setRows] = useState<ParsedExcelRow[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    setResultMsg(null);
    setFileName(file.name);
    const parsed = await parseAndValidateExcel(file);
    setRows(parsed);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await handleFile(file);
  };

  const validCount = rows.filter((r) => r.status === 'VALID').length;
  const warningCount = rows.filter((r) => r.status === 'WARNING').length;
  const blockedCount = rows.filter((r) => r.status === 'BLOCKED').length;
  const importableCount = validCount + warningCount;

  const handleConfirm = async () => {
    if (importableCount === 0) return;
    setLoading(true);
    setResultMsg(null);
    try {
      const res = await submitBatchImport(rows, autor);
      setResultMsg({ type: 'ok', text: res.message });
      setRows([]);
      setFileName('');
      onImportSuccess?.();
    } catch (err) {
      setResultMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha na importação',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0B3B2D] flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-[#059669]" />
            Importação em Lote de Planilha Excel
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Auditoria automática pré-gravação com normalização de operadores e ruas.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadTemplateXlsx}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4F7F6] hover:bg-emerald-50 text-[#064E3B] border border-emerald-200 text-xs font-bold transition-colors"
        >
          <Download className="w-4 h-4" />
          Baixar Planilha Modelo Padrão (.xlsx)
        </button>
      </div>

      {/* Área de Drag & Drop */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-all ${
          isDragging
            ? 'border-[#10B981] bg-emerald-50'
            : 'border-slate-300 bg-white hover:border-emerald-400'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
        <UploadCloud className="w-10 h-10 text-[#059669] mx-auto mb-3" />
        <div className="text-sm font-bold text-[#0B3B2D]">
          {fileName ? `Arquivo carregado: ${fileName}` : 'Arraste sua planilha aqui ou clique para selecionar'}
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Formatos aceitos: .xlsx, .xls e .csv
        </p>
      </div>

      {resultMsg && (
        <div
          className={`rounded-xl p-4 text-sm font-semibold border ${
            resultMsg.type === 'ok'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-red-50 text-red-900 border-red-200'
          }`}
        >
          {resultMsg.text}
        </div>
      )}

      {/* Pré-Visualização & Validação */}
      {rows.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-[#F4F7F6]">
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> {validCount} Válidas
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full">
                <AlertTriangle className="w-3.5 h-3.5" /> {warningCount} Alertas
              </span>
              <span className="inline-flex items-center gap-1.5 text-red-800 bg-red-100 px-2.5 py-1 rounded-full">
                <XCircle className="w-3.5 h-3.5" /> {blockedCount} Bloqueadas
              </span>
            </div>

            <button
              type="button"
              disabled={loading || importableCount === 0}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-xs font-bold transition-colors"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirmar e Importar Registros Válidos ({importableCount} linhas)
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Linha</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Rua</th>
                  <th className="px-4 py-3">Material</th>
                  <th className="px-4 py-3">Peso (kg)</th>
                  <th className="px-4 py-3">Operadores</th>
                  <th className="px-4 py-3">Horário</th>
                  <th className="px-4 py-3">Auditoria</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.rowIndex} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-slate-500">#{r.rowIndex}</td>
                    <td className="px-4 py-3">
                      {r.status === 'VALID' && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Válida
                        </span>
                      )}
                      {r.status === 'WARNING' && (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                          <AlertTriangle className="w-3.5 h-3.5" /> Alerta
                        </span>
                      )}
                      {r.status === 'BLOCKED' && (
                        <span className="inline-flex items-center gap-1 text-red-700 font-bold">
                          <XCircle className="w-3.5 h-3.5" /> Bloqueada
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">{r.data}</td>
                    <td className="px-4 py-3 font-semibold">{r.rua || '-'}</td>
                    <td className="px-4 py-3">{r.material || '-'}</td>
                    <td className="px-4 py-3">{r.pesoKg}</td>
                    <td className="px-4 py-3">{r.operadores.join(', ') || '-'}</td>
                    <td className="px-4 py-3">
                      {r.horaInicio} - {r.horaFim}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.mensagens.join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
