/**
 * Gráficos da "Visão geral" do BI Executivo (Rua, Manual, Monte e Umidade):
 *  - Pareto: barras do maior para o menor (% do total) + linha do % acumulado, um eixo só (0–100%).
 *    As barras em laranja são os gargalos: os poucos itens que somam 80% do total.
 *  - Pizza (rosca) clicável, com o % de cada fatia na legenda.
 *  - Barras por dia: clicar num dia abre os processos daquele dia.
 * Clicar em qualquer barra/fatia chama onClicar: a tela aplica o filtro e mostra os processos.
 */
import React from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { Fatia, Pareto } from './visaoGeralEngine';
import { CORTE_PARETO } from './visaoGeralEngine';

/** Verde do BI: vivo e legível no fundo escuro (com texto escuro por cima). */
export const VERDE = '#22c55e';
/** Classes do botão/aba escolhido (verde cheio, letra escura = contraste alto). */
export const CLS_ESCOLHIDO = 'border-green-400 bg-green-500 text-slate-950 shadow-[0_0_0_2px_rgba(34,197,94,0.35)]';
export const CLS_LIVRE = 'border-slate-600 text-slate-200 hover:border-green-400 hover:bg-slate-800';

const GARGALO = '#f97316';
const DEMAIS = '#64748b';
const LINHA = '#e2e8f0';
const TEXTO = '#e2e8f0';
const TEXTO_2 = '#94a3b8';
const GRADE = 'rgba(148,163,184,0.15)';
const SUPERFICIE = '#0f172a';
// Paleta categórica validada para fundo escuro (mesma ordem do resto do app).
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

const tooltipEstilo = {
  contentStyle: { background: SUPERFICIE, border: '1px solid #334155', borderRadius: 12, fontSize: 13, color: TEXTO },
  itemStyle: { color: TEXTO },
  labelStyle: { color: TEXTO, fontWeight: 800 },
  cursor: { fill: 'rgba(148,163,184,0.10)' },
};
const pctBR = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const corta = (s: string, n = 14) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const CartaoGrafico: React.FC<{ titulo: string; subtitulo?: React.ReactNode; acoes?: React.ReactNode; children: React.ReactNode }> = ({
  titulo, subtitulo, acoes, children,
}) => (
  <div className="rounded-2xl border border-slate-700/70 bg-slate-900/80 p-4">
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="text-sm font-black text-white">{titulo}</h3>
        {subtitulo && <p className="mt-0.5 text-xs text-slate-400">{subtitulo}</p>}
      </div>
      {acoes}
    </div>
    {children}
  </div>
);

/** Botões para escolher o que o gráfico mostra (ex.: Cliente | Material | Rua...). */
export function Chips<T extends string>({ opcoes, valor, onChange, rotulo }: {
  opcoes: { id: T; rotulo: string }[]; valor: T; onChange: (v: T) => void; rotulo: string;
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-1">
      {opcoes.map(o => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} aria-pressed={valor === o.id}
          className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${valor === o.id ? CLS_ESCOLHIDO : CLS_LIVRE}`}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

export const Indicador: React.FC<{ icone: React.ElementType; rotulo: string; valor: string; detalhe?: string; destaque?: boolean }> = ({
  icone: Icone, rotulo, valor, detalhe, destaque,
}) => (
  <div className={`rounded-xl border p-3 ${destaque ? 'border-green-500/50 bg-green-500/10' : 'border-slate-700/70 bg-slate-900/80'}`}>
    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
      <Icone className={`h-3.5 w-3.5 ${destaque ? 'text-green-400' : ''}`} /> {rotulo}
    </div>
    <div className="mt-1 text-2xl font-black tabular-nums text-white">{valor}</div>
    {detalhe && <div className="text-xs text-slate-400">{detalhe}</div>}
  </div>
);

const Vazio: React.FC<{ texto?: string }> = ({ texto }) => (
  <p className="flex h-[220px] items-center justify-center px-4 text-center text-sm text-slate-500">{texto ?? 'Sem dados no período.'}</p>
);

/** Frase curta que explica o Pareto (ex.: "3 de 12 clientes concentram 80% das horas-homem"). */
export function frasePareto(p: Pareto, coisa: string, medida: string): string {
  if (!p.itens.length) return '';
  const nomes = p.itens.filter(i => i.gargalo && !i.outros).slice(0, 3).map(i => i.nome);
  const mais = p.gargalos > nomes.length ? ` e mais ${p.gargalos - nomes.length}` : '';
  return `${p.gargalos} de ${p.categorias} ${coisa} somam ${CORTE_PARETO}% ${medida}: ${nomes.join(', ')}${mais}.`;
}

export const GraficoPareto: React.FC<{
  pareto: Pareto;
  formato: (v: number) => string;
  onClicar?: (nome: string) => void;
  selecionado?: string;
  vazio?: string;
}> = ({ pareto, formato, onClicar, selecionado, vazio }) => {
  if (!pareto.itens.length) return <Vazio texto={vazio} />;
  const dados = pareto.itens;
  const inclinado = dados.length > 6;
  const clicavel = (nome: string, outros?: boolean) => !!onClicar && !outros && nome !== '';
  return (
    <>
      <ResponsiveContainer width="100%" height={inclinado ? 320 : 290}>
        <ComposedChart data={dados} margin={{ top: 22, right: 12, bottom: inclinado ? 40 : 4, left: 0 }}>
          <CartesianGrid vertical={false} stroke={GRADE} />
          <XAxis dataKey="nome" interval={0} axisLine={{ stroke: '#475569' }} tickLine={false}
            tick={{ fill: TEXTO, fontSize: 12 }} tickFormatter={(s: string) => corta(s)}
            angle={inclinado ? -35 : 0} textAnchor={inclinado ? 'end' : 'middle'} height={inclinado ? 60 : 28} />
          <YAxis domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tickFormatter={(v: number) => `${v}%`}
            tick={{ fill: TEXTO_2, fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
          <ReferenceLine y={CORTE_PARETO} stroke="#facc15" strokeDasharray="5 4"
            label={{ value: `${CORTE_PARETO}%`, position: 'insideTopRight', fill: '#facc15', fontSize: 11, fontWeight: 800 }} />
          <Tooltip {...tooltipEstilo}
            formatter={(v: number, nome: string, item: { payload?: (typeof dados)[number] }) => (nome === '% acumulado'
              ? [pctBR(v), nome]
              : [`${formato(item.payload?.valor ?? 0)} (${pctBR(v)} do total)`, item.payload?.gargalo ? 'Gargalo' : 'Valor'])} />
          <Bar dataKey="pct" name="% do total" radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}
            onClick={(d: { nome?: string; outros?: boolean }) => d?.nome && clicavel(d.nome, d.outros) && onClicar?.(d.nome)}>
            {dados.map(d => (
              <Cell key={d.nome} fill={d.gargalo ? GARGALO : DEMAIS}
                stroke={selecionado === d.nome ? VERDE : SUPERFICIE} strokeWidth={selecionado === d.nome ? 3 : 2}
                cursor={clicavel(d.nome, d.outros) ? 'pointer' : 'default'} />
            ))}
            <LabelList dataKey="valor" position="top"
              content={(p: { x?: number | string; y?: number | string; width?: number | string; index?: number }) => {
                const d = dados[p.index ?? 0];
                if (!d?.gargalo) return null;
                return <text x={Number(p.x ?? 0) + Number(p.width ?? 0) / 2} y={Number(p.y ?? 0) - 6} textAnchor="middle" fill={TEXTO} fontSize={11} fontWeight={800}>{formato(d.valor)}</text>;
              }} />
          </Bar>
          <Line dataKey="acumulado" name="% acumulado" type="monotone" stroke={LINHA} strokeWidth={2}
            dot={{ r: 4, fill: LINHA, stroke: SUPERFICIE, strokeWidth: 2 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: GARGALO }} /> Gargalo (soma {CORTE_PARETO}%)</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: DEMAIS }} /> Demais</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ background: LINHA }} /> % acumulado</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-yellow-400" /> linha dos {CORTE_PARETO}%</span>
        {onClicar && <span className="text-slate-500">Clique numa barra para ver os processos.</span>}
      </div>
    </>
  );
};

/** Rosca clicável; no máximo 6 fatias (o resto chega já agrupado em "Outros"). */
export const PizzaClicavel: React.FC<{
  dados: Fatia[];
  formato: (v: number) => string;
  onClicar?: (nome: string) => void;
  selecionado?: string;
  vazio?: string;
}> = ({ dados, formato, onClicar, selecionado, vazio }) => {
  const total = dados.reduce((t, f) => t + f.valor, 0);
  if (!total) return <Vazio texto={vazio} />;
  const pode = (nome: string) => !!onClicar && nome !== 'Outros';
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="h-[200px] w-full sm:w-1/2">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={dados} dataKey="valor" nameKey="nome" innerRadius={52} outerRadius={88} paddingAngle={2}
              stroke={SUPERFICIE} strokeWidth={2} isAnimationActive={false}
              onClick={(d: { nome?: string }) => d?.nome && pode(d.nome) && onClicar?.(d.nome)}>
              {dados.map((f, i) => (
                <Cell key={f.nome} fill={SERIES[i % SERIES.length]} cursor={pode(f.nome) ? 'pointer' : 'default'}
                  stroke={selecionado === f.nome ? VERDE : SUPERFICIE} strokeWidth={selecionado === f.nome ? 3 : 2} />
              ))}
            </Pie>
            <Tooltip {...tooltipEstilo} formatter={(v: number, nome: string) => [`${formato(v)} (${pctBR((v / total) * 100)})`, nome]} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-1 sm:w-1/2">
        {dados.map((f, i) => (
          <li key={f.nome}>
            <button type="button" disabled={!pode(f.nome)} onClick={() => onClicar?.(f.nome)}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs ${selecionado === f.nome ? 'bg-green-500/15 ring-1 ring-green-400' : pode(f.nome) ? 'hover:bg-slate-800' : ''}`}>
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-100" title={f.nome}>{f.nome}</span>
              <span className="font-black tabular-nums text-white">{pctBR((f.valor / total) * 100)}</span>
              <span className="w-20 text-right tabular-nums text-slate-400">{formato(f.valor)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Uma barra por dia; clicar abre os processos do dia. */
export const BarrasPorDia: React.FC<{
  dados: { dia: string; valor: number; detalhe?: string }[];
  formato: (v: number) => string;
  nome: string;
  onClicar?: (dia: string) => void;
  diaAtivo?: string | null;
}> = ({ dados, formato, nome, onClicar, diaAtivo }) => {
  if (!dados.length) return <Vazio />;
  const linhas = dados.map(d => ({ ...d, rotulo: d.dia.split('-').reverse().slice(0, 2).join('/') }));
  return (
    <ResponsiveContainer width="100%" height={230}>
      <BarChart data={linhas} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRADE} />
        <XAxis dataKey="rotulo" tick={{ fill: TEXTO, fontSize: 12 }} axisLine={{ stroke: '#475569' }} tickLine={false} />
        <YAxis tick={{ fill: TEXTO_2, fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
        <Tooltip {...tooltipEstilo} formatter={(v: number, _n: string, item: { payload?: (typeof linhas)[number] }) =>
          [`${formato(v)}${item.payload?.detalhe ? ` • ${item.payload.detalhe}` : ''}`, nome]} />
        <Bar dataKey="valor" name={nome} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}
          onClick={(d: { dia?: string }) => d?.dia && onClicar?.(d.dia)}>
          {linhas.map(d => (
            <Cell key={d.dia} fill={diaAtivo === d.dia ? VERDE : SERIES[0]} cursor={onClicar ? 'pointer' : 'default'} />
          ))}
          {linhas.length <= 15 && (
            <LabelList dataKey="valor" position="top" fill={TEXTO} fontSize={11} fontWeight={700} formatter={(v: number) => formato(v)} />
          )}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
};
