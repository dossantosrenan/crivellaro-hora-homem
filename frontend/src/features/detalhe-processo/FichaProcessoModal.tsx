/**
 * <FichaProcessoModal /> — ficha somente-leitura com TODOS os dados de um processo
 * em andamento numa rua: dados da caçamba, equipe (trabalhando / parada, entradas,
 * paradas e motivos) e o registro por dia. Abre ao tocar na rua em "Iniciar
 * Processo" — serve para qualquer perfil, inclusive o colaborador que só vê essa
 * tela, conferir o processo e achar algum erro. Não altera nada.
 */
import React, { useEffect } from 'react';
import { FileText, MapPin, X } from 'lucide-react';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { RegistroPorDia } from '../registro-dias/RegistroPorDia';
import { DadosProcessoChips } from './DadosProcessoChips';
import { DetalheProcessoAvancado } from './DetalheProcessoAvancado';
import { AcaoInteligente, BarraInteligente } from '../botoes-inteligentes/BarraInteligente';
import { calcProcessActiveMinutes } from '../../services/sessionAllocationEngine';

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export const FichaProcessoModal: React.FC<{
  processo: ProcessoCacamba;
  alocacoes: AlocacaoOperador[];
  onFechar: () => void;
  /** Abre o Centro de Operação da rua (mesmo que o botão "Abrir Rua"). */
  onAbrirRua?: () => void;
  /** Master: barra com todos os botões inteligentes (abre a rua já na ação). */
  master?: boolean;
  onAcao?: (acao: AcaoInteligente) => void;
}> = ({ processo, alocacoes, onFechar, onAbrirRua, master, onAcao }) => {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);

  const execucaoMin = calcProcessActiveMinutes(processo, new Date().toISOString());

  return (
    <div className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6" onClick={onFechar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Dados do processo ${processo.numero_processo}`}
        className="w-full max-w-6xl space-y-4 rounded-2xl border border-emerald-500/40 bg-slate-950 p-4 shadow-2xl sm:p-6"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-xl font-black text-white">
              <FileText className="h-6 w-6 text-emerald-400" /> Dados do processo — Rua {processo.rua}
            </h3>
            <p className="mt-0.5 text-sm text-slate-300">
              {master ? 'Botões inteligentes liberados para o Master.' : 'Somente leitura. Confira os dados e, se algo estiver errado, avise o líder.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onAbrirRua && (
              <button type="button" onClick={onAbrirRua}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-black text-white hover:bg-emerald-500">
                <MapPin className="h-4 w-4" /> Abrir Rua
              </button>
            )}
            <button type="button" onClick={onFechar}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-black text-white hover:bg-slate-700">
              <X className="h-4 w-4" /> Fechar
            </button>
          </div>
        </div>

        {master && onAcao && (
          <BarraInteligente
            execucaoMin={execucaoMin}
            pausada={processo.status === 'PAUSADO'}
            onAcao={acao => (acao === 'fechar' ? onFechar() : onAcao(acao))}
            className="rounded-xl border border-emerald-500/30 bg-slate-900/70 p-2.5"
          />
        )}

        <DadosProcessoChips
          dados={{
            numero: processo.numero_processo,
            cacamba: processo.cacamba,
            cliente: processo.cliente_id,
            galpao: processo.galpao,
            rua: processo.rua,
            material: processo.material,
            molhado: processo.molhado,
            pesoKg: processo.peso_kg,
            inicio: dataHora(processo.criado_em),
          }}
        />

        <DetalheProcessoAvancado processo={processo} alocacoes={alocacoes} />

        <RegistroPorDia sessoes={alocacoes} compacto />
      </div>
    </div>
  );
};
