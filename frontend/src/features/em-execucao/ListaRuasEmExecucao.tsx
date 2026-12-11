/**
 * <ListaRuasEmExecucao /> — tela "Em Execução" → Rua (e os processos do Manual lançados abertos).
 * Só lista o que está rodando; clicar abre o Centro de Operação da rua (o mesmo de sempre).
 */
import React from 'react';
import { MapPin } from 'lucide-react';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import type { RuaStart } from '../start-ruas/inicioPeloStart';
import { horaCurta } from '../start-ruas/inicioPeloStart';
import { normalizarRua } from '../ruas/ruas';
import { CartaoEmExecucao, GradeCartoes, ListaVazia } from './CartaoEmExecucao';

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export const ListaRuasEmExecucao: React.FC<{
  processos: ProcessoCacamba[];
  alocacoes: AlocacaoOperador[];
  startsSemProcesso: RuaStart[];
  titulo?: string;
  syncStatus?: string;
  onAbrir: (p: ProcessoCacamba) => void;
  children?: React.ReactNode;
}> = ({ processos, alocacoes, startsSemProcesso, titulo, syncStatus, onAbrir, children }) => {
  const ordenados = [...processos].sort((a, b) => normalizarRua(a.rua).localeCompare(normalizarRua(b.rua)));
  const ativosDe = (p: ProcessoCacamba) =>
    new Set(alocacoes.filter(a => a.processo_id === p.id && a.status === 'ATIVO' && !a.data_hora_fim).map(a => a.operador_nome.trim().toLowerCase())).size;
  const pessoasDe = (p: ProcessoCacamba) =>
    new Set(alocacoes.filter(a => a.processo_id === p.id).map(a => a.operador_nome.trim().toLowerCase())).size;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-black text-white">
          <MapPin className="h-5 w-5 text-emerald-400" />
          {titulo ?? 'Ruas em execução'} ({ordenados.length})
        </h3>
        {syncStatus && syncStatus !== 'sincronizado' && (
          <span className="rounded-full border border-amber-400/40 px-3 py-1 text-xs font-bold text-amber-200">
            {syncStatus === 'sincronizando' ? 'Salvando no banco central...' : 'Banco central indisponível'}
          </span>
        )}
      </div>

      {ordenados.length === 0 && startsSemProcesso.length === 0 ? (
        <ListaVazia texto="Nada em execução agora." />
      ) : (
        <GradeCartoes>
          {ordenados.map(p => {
            const ativos = ativosDe(p);
            return (
              <CartaoEmExecucao
                key={p.id}
                titulo={`Rua ${p.rua}`}
                subtitulo={`${p.numero_processo ? `Processo #${p.numero_processo}` : "Falta preencher os dados do processo"}${p.galpao ? ` · ${p.galpao}` : ''}`}
                situacao={p.status === 'PAUSADO' ? 'pausado' : 'execucao'}
                linhas={[
                  `Caçamba ${p.cacamba || '—'} · ${p.material}${p.peso_kg ? ` · ${p.peso_kg.toLocaleString('pt-BR')} kg` : ''}`,
                  p.cliente_id && `Cliente: ${p.cliente_id}`,
                  `${ativos} trabalhando agora · ${pessoasDe(p)} na equipe`,
                  `Início: ${dataHora(p.execucao_iniciada_em ?? p.criado_em)}`,
                ]}
                onClick={() => onAbrir(p)}
              />
            );
          })}
          {startsSemProcesso.map(st => (
            <CartaoEmExecucao
              key={st.id}
              titulo={`Rua ${st.rua}`}
              subtitulo={st.galpao ?? undefined}
              situacao="start"
              seloExtra={horaCurta(st.iniciado_em)}
              linhas={['Start dado, falta abrir o processo.', 'Abra em Iniciar Processo → Rua.']}
            />
          ))}
        </GradeCartoes>
      )}
      {children}
    </div>
  );
};
