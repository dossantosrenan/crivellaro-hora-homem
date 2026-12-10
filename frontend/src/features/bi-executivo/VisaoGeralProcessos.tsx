/**
 * <VisaoGeralProcessos /> — o que o BI Executivo mostra logo de cara (Rua e Manual):
 * indicadores do período + Pareto dos gargalos de horas-homem + pizzas + horas por dia.
 *
 * Usa os MESMOS processos da lista (mesmo filtro), então tudo bate.
 * Clicar numa barra, fatia ou dia aplica o filtro e abre os processos daquilo.
 */
import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Gauge, Scale, Timer } from 'lucide-react';
import type { montarHistorico } from '../historico-ruas/historicoRuasEngine';
import { formatarMinutos } from '../finalizar-rua/fechamentoRuaEngine';
import { agruparOutros } from '../operacao-ao-vivo/operacaoAoVivoEngine';
import { pareto, visaoGeral, type DimensaoHH } from './visaoGeralEngine';
import { BarrasPorDia, CartaoGrafico, Chips, frasePareto, GraficoPareto, Indicador, PizzaClicavel } from './GraficosVisaoGeral';

type Historico = ReturnType<typeof montarHistorico>;

const DIMENSOES: { id: DimensaoHH; rotulo: string; plural: string }[] = [
  { id: 'cliente', rotulo: 'Cliente', plural: 'clientes' },
  { id: 'material', rotulo: 'Material', plural: 'materiais' },
  { id: 'rua', rotulo: 'Rua', plural: 'ruas' },
  { id: 'colaborador', rotulo: 'Colaborador', plural: 'colaboradores' },
  { id: 'processo', rotulo: 'Processo', plural: 'processos' },
  { id: 'funcao', rotulo: 'Função', plural: 'funções' },
];
const CHAVE_DIM = 'crivellaro.bi.paretoDimensao';
const kg = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} kg`;
const horas = (min: number) => formatarMinutos(Math.round(min));
const horasCurto = (min: number) => `${(min / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;

export const VisaoGeralProcessos: React.FC<{
  historico: Historico | null;
  agora: number;
  /** Ex.: "10/12/2026" ou "01/12 a 10/12/2026". */
  periodo: string;
  rotuloFinalizados?: string;
  selecionado: Partial<Record<DimensaoHH, string>>;
  onFiltrar: (dim: DimensaoHH, valor: string) => void;
  onDia: (dia: string) => void;
  diaAtivo: string | null;
}> = ({ historico, agora, periodo, rotuloFinalizados = 'Ruas finalizadas', selecionado, onFiltrar, onDia, diaAtivo }) => {
  const [dim, setDim] = useState<DimensaoHH>(() => {
    try { const v = localStorage.getItem(CHAVE_DIM); if (DIMENSOES.some(d => d.id === v)) return v as DimensaoHH; } catch { /* sem armazenamento */ }
    return 'cliente';
  });
  const escolherDim = (d: DimensaoHH) => { setDim(d); try { localStorage.setItem(CHAVE_DIM, d); } catch { /* sem armazenamento */ } };

  const v = useMemo(() => (historico ? visaoGeral(historico.itens, agora) : null), [historico, agora]);
  const p = useMemo(() => (v ? pareto(v.hh[dim]) : null), [v, dim]);
  if (!historico || !v || !p) return <p className="text-sm text-slate-400">Carregando...</p>;

  const r = historico.resumo;
  const d = DIMENSOES.find(x => x.id === dim)!;
  const rotuloItem = (nome: string) => (dim === 'rua' ? `Rua ${nome}` : dim === 'processo' ? `#${nome}` : nome);
  const paretoRotulado = { ...p, itens: p.itens.map(i => ({ ...i, nome: i.outros ? i.nome : rotuloItem(i.nome) })) };
  const desrotular = (nome: string) => nome.replace(/^Rua /, '').replace(/^#/, '');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Indicador icone={Timer} rotulo="Total HH" valor={formatarMinutos(r.totalMinutosHH)} destaque detalhe="horas-homem finalizadas" />
        <Indicador icone={Scale} rotulo="Total kg" valor={r.totalKg.toLocaleString('pt-BR')} />
        <Indicador icone={Gauge} rotulo="Kg por HH" valor={r.kgPorHH.toLocaleString('pt-BR')} destaque />
        <Indicador icone={CheckCircle2} rotulo={rotuloFinalizados} valor={String(r.ruas)} />
        <Indicador icone={Clock} rotulo="Tempo médio de rua" valor={formatarMinutos(r.duracaoMediaMin)} />
      </div>
      {r.abertos > 0 && (
        <p className="text-xs font-semibold text-amber-300">
          {r.abertos} processo(s) ainda aberto(s). Os indicadores contam só os finalizados; os gráficos contam as horas de todos ({horas(v.totalMinutos)}).
        </p>
      )}

      <CartaoGrafico
        titulo={`Pareto — onde vão as horas-homem, por ${d.rotulo.toLowerCase()} (${periodo})`}
        subtitulo={p.itens.length ? frasePareto(p, d.plural, 'das horas-homem') : undefined}
        acoes={<Chips rotulo="Pareto por" opcoes={DIMENSOES} valor={dim} onChange={escolherDim} />}>
        <GraficoPareto pareto={paretoRotulado} formato={horasCurto} selecionado={selecionado[dim] ? rotuloItem(selecionado[dim]!) : undefined}
          onClicar={nome => onFiltrar(dim, desrotular(nome))} vazio="Nenhuma hora lançada neste filtro." />
      </CartaoGrafico>

      <div className="grid gap-4 lg:grid-cols-2">
        <CartaoGrafico titulo="Horas-homem por material" subtitulo="Clique numa fatia para ver os processos daquele material.">
          <PizzaClicavel dados={agruparOutros(v.hh.material)} formato={horasCurto} selecionado={selecionado.material}
            onClicar={nome => onFiltrar('material', nome)} vazio="Nenhuma hora lançada neste filtro." />
        </CartaoGrafico>
        <CartaoGrafico titulo="Kg por cliente" subtitulo="Só processos finalizados. Clique para ver os processos do cliente.">
          <PizzaClicavel dados={agruparOutros(v.kgCliente)} formato={kg} selecionado={selecionado.cliente}
            onClicar={nome => onFiltrar('cliente', nome)} vazio="Nenhum processo finalizado neste filtro." />
        </CartaoGrafico>
      </div>

      {v.porDia.length > 1 && (
        <CartaoGrafico titulo="Horas-homem por dia" subtitulo="Clique num dia para ver só os processos dele.">
          <BarrasPorDia nome="Horas-homem" formato={h => horasCurto(h * 60)} onClicar={onDia} diaAtivo={diaAtivo}
            dados={v.porDia.map(x => ({ dia: x.dia, valor: Math.round((x.minutos / 60) * 10) / 10, detalhe: `${x.processos} processo(s) • ${kg(x.kg)}` }))} />
        </CartaoGrafico>
      )}
    </div>
  );
};
