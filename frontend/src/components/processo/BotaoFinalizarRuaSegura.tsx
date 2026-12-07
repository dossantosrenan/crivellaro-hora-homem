import React, { useState } from 'react';
import { ruaFinalizacaoService, ColaboradorAuditado } from '../../services/ruaFinalizacaoService';
import { GalpaoID } from '../../types/fechamentoRua';

interface BotaoFinalizarRuaSeguraProps {
  galpaoAtivo: GalpaoID;
  processoId: string;
  ruaCodigo: string;
  cacamba: string;
  cliente: string;
  material: string;
  pesoTotalKg: number;
  duracaoRelogioMin: number;
  sessoesAtivasNaRua: ColaboradorAuditado[];
  /** Callback conectado ao hook de pátio para zerar a rua e voltar à tela inicial */
  onLimparSessoesEVoltarInicio: (ruaCodigo: string, processoId: string) => void;
}

export const BotaoFinalizarRuaSegura: React.FC<BotaoFinalizarRuaSeguraProps> = ({
  galpaoAtivo,
  processoId,
  ruaCodigo,
  cacamba,
  cliente,
  material,
  pesoTotalKg,
  duracaoRelogioMin,
  sessoesAtivasNaRua,
  onLimparSessoesEVoltarInicio,
}) => {
  const [modalAberto, setModalAberto] = useState(false);

  const confirmarFinalizacao = () => {
    const totalHHMinutos = sessoesAtivasNaRua.reduce(
      (acc, col) => acc + col.minutosTrabalhados,
      0
    );

    // 1. Grava no banco de ruas finalizadas
    ruaFinalizacaoService.finalizarELimparRua({
      processoId,
      galpao: galpaoAtivo,
      ruaCodigo,
      cacamba,
      cliente,
      material,
      pesoTotalKg,
      duracaoRelogioMin,
      totalHHMinutos,
      colaboradores: sessoesAtivasNaRua,
    });

    // 2. Destrava a rua, encerra cronômetros presos e retorna para a tela inicial
    setModalAberto(false);
    onLimparSessoesEVoltarInicio(ruaCodigo, processoId);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setModalAberto(true)}
        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-2 rounded-lg shadow transition flex items-center gap-1.5"
      >
        <span>✓</span> Finalizar Rua
      </button>

      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 text-white shadow-2xl">
            <h3 className="text-lg font-extrabold text-emerald-400 mb-2">
              Tem certeza que deseja finalizar a rua {ruaCodigo}?
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              Ao confirmar, todos os cronômetros ativos ({sessoesAtivasNaRua.length} colaborador(es))
              serão encerrados, os dados do processo <strong>#{processoId}</strong> serão enviados
              para o banco de dados de <strong>Ruas Finalizadas</strong> e a rua voltará a ficar{' '}
              <span className="text-emerald-400 font-semibold">Livre</span> na tela inicial.
            </p>

            <div className="flex justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="px-5 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm font-bold text-slate-200"
              >
                Não
              </button>
              <button
                type="button"
                onClick={confirmarFinalizacao}
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white"
              >
                Sim, Finalizar Rua
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
