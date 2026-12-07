import { useState } from 'react';
import { RegistroFechamentoRua } from '../types/fechamentoRua';

export function useFechamentoRua(onResetToHome?: () => void) {
  const [historicoFechados, setHistoricoFechados] = useState<RegistroFechamentoRua[]>(() => {
    const salvo = localStorage.getItem('@crivellaro_historico_ruas');
    return salvo ? JSON.parse(salvo) : [];
  });

  const finalizarRua = (dadosRua: Omit<RegistroFechamentoRua, 'id' | 'dataFechamento'>) => {
    const novoRegistro: RegistroFechamentoRua = {
      ...dadosRua,
      id: `FECHAMENTO-${Date.now()}`,
      dataFechamento: new Date().toISOString(),
    };

    const atualizado = [novoRegistro, ...historicoFechados];
    setHistoricoFechados(atualizado);
    localStorage.setItem('@crivellaro_historico_ruas', JSON.stringify(atualizado));

    // Limpa os dados ativos da rua e retorna para a tela inicial conforme solicitado
    if (onResetToHome) {
      onResetToHome();
    }
  };

  return {
    historicoFechados,
    finalizarRua,
  };
}
