/**
 * <ExcluirProcessoButton /> — botão "Excluir Processo" do Centro de Operação,
 * mostrado só para o Master. Apaga no servidor (rota Master já existente, com
 * auditoria e lápide) e depois avisa o pai para tirar o processo da tela.
 */
import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../../api/client';

interface Props {
  processoId: string;
  numeroProcesso: string;
  rua: string;
  onExcluido: () => void;
  /** Muda de valor (ex.: Date.now()) para pedir a exclusão sem tocar no botão. */
  abrirAgora?: number;
}

export const ExcluirProcessoButton: React.FC<Props> = ({ processoId, numeroProcesso, rua, onExcluido, abrirAgora }) => {
  const [excluindo, setExcluindo] = useState(false);

  const excluir = async () => {
    if (!window.confirm(`Excluir o processo #${numeroProcesso} da Rua ${rua}?\n\nApaga o processo, a equipe, as horas e as fotos. Não tem como desfazer.`)) return;
    const motivo = window.prompt('Motivo da exclusão (obrigatório, mín. 5 letras):', 'Processo de teste / lançado errado');
    if (motivo === null) return;
    if (motivo.trim().length < 5) { window.alert('Motivo muito curto. Nada foi excluído.'); return; }
    setExcluindo(true);
    try {
      await api.del(`/processos-admin/${encodeURIComponent(processoId)}?motivo=${encodeURIComponent(motivo.trim())}`);
      onExcluido();
    } catch (e) {
      const msg = (e as Error).message;
      // Processo que ainda não chegou ao servidor: basta tirar da tela.
      if (/não encontrado|HTTP 404/i.test(msg)) onExcluido();
      else window.alert(`Não foi possível excluir: ${msg}`);
    } finally {
      setExcluindo(false);
    }
  };

  useEffect(() => {
    if (!abrirAgora) return;
    const t = window.setTimeout(() => void excluir(), 200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirAgora]);

  return (
    <button
      type="button"
      onClick={() => void excluir()}
      disabled={excluindo}
      title="Excluir este processo (somente Master)"
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-black disabled:opacity-50"
    >
      <Trash2 className="w-4 h-4" />
      <span>{excluindo ? 'Excluindo...' : 'Excluir Processo'}</span>
    </button>
  );
};
