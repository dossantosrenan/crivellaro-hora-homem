/**
 * <ExcluirProcessoButton /> — botão "Excluir Processo" do Centro de Operação,
 * mostrado só para o Master. Apaga no servidor (rota Master já existente, com
 * auditoria e lápide) e depois avisa o pai para tirar o processo da tela.
 */
import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../../api/client';

interface Props {
  processoId: string;
  numeroProcesso: string;
  rua: string;
  onExcluido: () => void;
  /** Quem não é Master: manda o pedido de exclusão para o Master aprovar (nada some agora). */
  pedirAprovacao?: boolean;
}

export const ExcluirProcessoButton: React.FC<Props> = ({ processoId, numeroProcesso, rua, onExcluido, pedirAprovacao }) => {
  const [excluindo, setExcluindo] = useState(false);

  const pedir = async () => {
    if (!window.confirm(`Pedir ao Master a exclusão do processo #${numeroProcesso} da Rua ${rua}?\n\nO processo só é apagado se o Master aprovar.`)) return;
    const motivo = window.prompt('Motivo da exclusão (obrigatório, mín. 5 letras):', '');
    if (motivo === null) return;
    if (motivo.trim().length < 5) { window.alert('Motivo muito curto. Nada foi enviado.'); return; }
    setExcluindo(true);
    try {
      const r = await api.post<{ status: string }>('/operations/solicitacoes', { tipo: 'PROCESSO_EXCLUIR', alvoId: processoId, motivo: motivo.trim() });
      if (r.status === 'PENDENTE') window.alert('Pedido de exclusão enviado para o Master aprovar.');
      else { window.alert('Processo excluído.'); onExcluido(); }
    } catch (e) {
      window.alert(`Não foi possível enviar o pedido: ${(e as Error).message}`);
    } finally {
      setExcluindo(false);
    }
  };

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

  return (
    <button
      type="button"
      onClick={() => void (pedirAprovacao ? pedir() : excluir())}
      disabled={excluindo}
      title={pedirAprovacao ? 'Pedir ao Master a exclusão deste processo' : 'Excluir este processo'}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-black disabled:opacity-50"
    >
      <Trash2 className="w-4 h-4" />
      <span>{excluindo ? (pedirAprovacao ? 'Enviando...' : 'Excluindo...') : 'Excluir Processo'}</span>
    </button>
  );
};
