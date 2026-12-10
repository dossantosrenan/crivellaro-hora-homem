/**
 * <CentroProcessoFinalizado /> — abre um processo da aba Ruas Finalizadas na MESMA tela do
 * Centro de Operação da rua (pedido do Renan, dez/2026): Tirar Foto, Lançar Almoço,
 * Corrigir processo, Excluir Processo, Alterar/Editar (peso), Adicionar Colaborador e
 * editar/excluir cada colaborador.
 *
 * Toda mudança vai por /api/operations/solicitacoes:
 *  - Master: vale na hora (e fica no histórico de pedidos);
 *  - demais perfis: vira pedido para o Master aprovar (regra do PR 29). Para liberar a
 *    correção direta, basta a variável CORRECAO_SEM_APROVACAO=1 no servidor.
 * Fotos e vídeos são livres, como na rua.
 */
import React from 'react';
import { api } from '../../api/client';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { RuaOverviewDrawer } from '../patio-overview/RuaOverviewDrawer';
import { EditarProcessoMaster, type NovaSessao, type PatchProcesso, type PatchSessao } from '../editar-processo/EditarProcessoMaster';

interface Correcao {
  processo?: PatchProcesso;
  sessoes?: { id: string; patch: PatchSessao }[];
  excluir?: string[];
  novas?: NovaSessao[];
}

interface Props {
  processo: ProcessoCacamba;
  alocacoes: AlocacaoOperador[];
  isMaster: boolean;
  ruasOcupadas: string[];
  onFechar: () => void;
  /** Recarrega a lista depois de uma mudança que já valeu. */
  recarregar: () => Promise<void> | void;
}

const MOTIVO_MASTER = 'Correção do Master em Ruas Finalizadas';

export const CentroProcessoFinalizado: React.FC<Props> = ({ processo, alocacoes, isMaster, ruasOcupadas, onFechar, recarregar }) => {
  const [editarTudo, setEditarTudo] = React.useState(false);

  /** Manda a correção. Quem não é Master escreve o motivo (o Master lê antes de aprovar). */
  const enviar = async (correcao: Correcao, oQue: string, motivoPronto?: string) => {
    let motivo = motivoPronto?.trim() || '';
    if (!motivo) {
      if (isMaster) motivo = MOTIVO_MASTER;
      else {
        const m = window.prompt(`${oQue}\n\nMotivo (obrigatório, mín. 5 letras):`, '');
        if (m === null) return;
        if (m.trim().length < 5) { window.alert('Motivo muito curto. Nada foi enviado.'); return; }
        motivo = m.trim();
      }
    }
    try {
      const r = await api.post<{ status: string }>('/operations/solicitacoes', {
        tipo: 'PROCESSO_CORRIGIR', alvoId: processo.id, motivo,
        depois: { processo: correcao.processo ?? {}, sessoes: correcao.sessoes ?? [], excluir: correcao.excluir ?? [], novas: correcao.novas ?? [] },
      });
      if (r.status === 'PENDENTE') window.alert('Correção enviada para o Master aprovar. Ela só vale depois da aprovação.');
      else await recarregar();
    } catch (e) {
      window.alert(`Não foi possível salvar: ${e instanceof Error ? e.message : 'falha'}`);
    }
  };

  const sessoesDe = (nome: string) => {
    const alvo = nome.trim().toLowerCase();
    return alocacoes.filter(a => a.operador_nome.trim().toLowerCase() === alvo);
  };
  const nada = () => undefined;

  return (
    <RuaOverviewDrawer
      isOpen
      rua={processo.rua}
      processo={processo}
      alocacoes={alocacoes}
      galpao={processo.galpao ?? undefined}
      onClose={onFechar}
      // Processo finalizado não pausa nem finaliza de novo (os botões não aparecem).
      onPauseOperator={nada}
      onPauseOperation={nada}
      onResumeOperation={nada}
      onFinalizeProcess={nada}
      onResumeOperator={nada}
      onEditCollaborator={(antigo, novo) =>
        void enviar({ sessoes: sessoesDe(antigo).map(a => ({ id: a.id, patch: { operador_nome: novo.trim() } })) },
          `Trocar o nome "${antigo}" por "${novo}"`)}
      onRemoveCollaborator={nome =>
        void enviar({ excluir: sessoesDe(nome).map(a => a.id) }, `Excluir ${nome} deste processo`)}
      onAddOperator={(nome, horario) => {
        if (!horario) return;
        void enviar({ novas: [{ operador_nome: nome, data_hora_inicio: horario.inicio, data_hora_fim: horario.fim, desconto_almoco_min: 0 }] },
          `Incluir ${nome} no processo`);
      }}
      onLancarAlmoco={ajustes =>
        void enviar({ sessoes: ajustes.map(a => ({ id: a.alocacaoId, patch: { desconto_almoco_min: a.descontoMin } })) },
          `Lançar almoço de ${ajustes.length} pessoa(s)`)}
      onEditarPeso={peso => void enviar({ processo: { peso_kg: peso } }, `Peso: ${processo.peso_kg} → ${peso} kg`)}
      onProcessoExcluido={() => { onFechar(); void recarregar(); }}
      excluirPedeAprovacao={!isMaster}
      acoesMaster={
        <EditarProcessoMaster
          aberto={editarTudo}
          onAbertoChange={setEditarTudo}
          processo={processo}
          alocacoes={alocacoes}
          ruasOcupadas={ruasOcupadas}
          pedeAprovacao={!isMaster}
          onSalvar={(patchProc, sessoes, excluir, novas, motivo) =>
            void enviar({ processo: patchProc, sessoes, excluir, novas }, 'Corrigir processo', motivo)}
        />
      }
    />
  );
};
