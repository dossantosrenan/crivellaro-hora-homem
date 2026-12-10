/**
 * <PaginaFinalizados /> — aba "Ruas Finalizadas" com os 4 tópicos separados (Rua, Manual, Monte,
 * Umidade), para não misturar (pedido do Renan, dez/2026). Clicar num processo abre o Centro de
 * Operação, com os mesmos botões (correção de quem não é Master continua indo para aprovação).
 */
import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { HistoricoRuasFinalizadas } from './HistoricoRuasFinalizadas';
import { MonteUmidade } from '../monte-umidade/MonteUmidade';
import { AbasProcessos } from '../processo-abas/AbasProcessos';
import { useIdsManuais } from '../em-execucao/useIdsManuais';
import { CabecalhoPagina } from '../../components/ui/CabecalhoPagina';

interface Props { isMaster: boolean; galpao: string; perfil: string; usuario: string }

export const PaginaFinalizados: React.FC<Props> = ({ isMaster, galpao, perfil, usuario }) => {
  const manual = useIdsManuais();
  const idsProntos = manual.ids !== null || manual.erro !== null;
  const carregando = <p className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-sm font-semibold text-slate-300">Carregando...</p>;

  return (
    <div className="space-y-4">
      <CabecalhoPagina
        icone={CheckCircle2}
        titulo="Ruas Finalizadas"
        descricao="O que já terminou, separado por processo. Clique no nº do processo (ou em Abrir) para ver tudo e agir."
      />
      <AbasProcessos
        chave="@crivellaro:aba_finalizados_v1"
        rotulo="Processos finalizados"
        abas={[
          { id: 'ruas', desc: 'Processos finalizados nas ruas' },
          { id: 'manual', desc: 'Processos lançados à mão' },
          { id: 'monte', desc: 'Execuções do monte finalizadas' },
          { id: 'umidade', desc: 'Execuções da umidade finalizadas' },
        ]}
        conteudo={{
          ruas: idsProntos
            ? <HistoricoRuasFinalizadas isMaster={isMaster} excluirIds={manual.ids} titulo="Rua — processos finalizados" />
            : carregando,
          manual: manual.ids
            ? <HistoricoRuasFinalizadas isMaster={isMaster} somenteIds={manual.ids} titulo="Manual — processos finalizados" />
            : manual.erro ? <p className="rounded-xl bg-rose-500/10 p-4 text-sm text-rose-300">{manual.erro}</p> : carregando,
          monte: <MonteUmidade tipo="MONTE" modo="finalizados" usuario={usuario} perfil={perfil} galpaoPadrao={galpao} />,
          umidade: <MonteUmidade tipo="UMIDADE" modo="finalizados" usuario={usuario} perfil={perfil} galpaoPadrao={galpao} />,
        }}
      />
    </div>
  );
};
