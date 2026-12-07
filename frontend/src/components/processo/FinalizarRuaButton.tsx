import React, { useState } from 'react';
import { useFechamentoRua } from '../../hooks/useFechamentoRua';
import { GalpaoID } from '../../types/fechamentoRua';

interface FinalizarRuaProps {
  processoId: string;
  cacamba: string;
  cliente: string;
  galpaoAtual: GalpaoID;
  ruaNome: string;
  pesoTotalKg: number;
  colaboradores: any[];
  onSuccess: () => void; // Retorna para a tela inicial
}

export const FinalizarRuaButton: React.FC<FinalizarRuaProps> = ({
  processoId,
  cacamba,
  cliente,
  galpaoAtual,
  ruaNome,
  pesoTotalKg,
  colaboradores,
  onSuccess,
}) => {
  const [confirmando, setConfirmando] = useState(false);
  const { finalizarRua } = useFechamentoRua(onSuccess);

  const handleFinalizar = () => {
    finalizarRua({
      processoId,
      cacamba,
      cliente,
      galpao: galpaoAtual,
      ruaId: ruaNome,
      ruaNome,
      pesoTotalKg,
      duracaoHH: colaboradores.reduce((acc, c) => acc + (c.horasLiquidas || 0), 0),
      colaboradoresCount: colaboradores.length,
      detalhesColaboradores: colaboradores.map(c => ({
        colaboradorId: c.id || 'N/D',
        nome: c.nome,
        funcao: c.funcao || 'OPERADOR',
        horasLiquidas: c.horasLiquidas || 0,
        producaoKg: c.producaoKg || 0,
      })),
    });
  };

  return (
    <div className="mt-4">
      {!confirmando ? (
        <button
          onClick={() => setConfirmando(true)}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-6 rounded-xl shadow-lg transition-all flex items-center gap-2"
        >
          🏁 Finalizar Rua / Processo
        </button>
      ) : (
        <div className="bg-amber-50 border border-amber-300 p-4 rounded-xl">
          <p className="text-sm font-semibold text-amber-900 mb-2">
            Deseja realmente finalizar esta rua? Os dados serão gravados no banco e a tela será reiniciada.
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleFinalizar}
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold py-2 px-4 rounded-lg"
            >
              Sim, Finalizar e Enviar ao Dashboard
            </button>
            <button
              onClick={() => setConfirmando(false)}
              className="bg-gray-300 hover:bg-gray-400 text-gray-800 text-xs font-bold py-2 px-4 rounded-lg"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
