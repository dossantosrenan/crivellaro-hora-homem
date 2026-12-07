/**
 * <GraficoBarrasPercentual /> — o gráfico que a gerência usa no Excel:
 * colunas do maior para o menor (valor dentro da coluna) + linha laranja com o % do total
 * (etiquetas amarelas), eixo da esquerda = valor, eixo da direita = %.
 * Rótulo do eixo X em duas linhas (ex.: material em cima, cliente embaixo).
 */
import React from 'react';
import { Bar, CartesianGrid, ComposedChart, LabelList, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface ItemBarraPct { linha1: string; linha2?: string; valor: number; pct: number }

const AZUL = '#5b9bd5';
const AZUL_ESCURO = '#2e75b6';
const LARANJA = '#ed7d31';
const AMARELO = '#ffc000';
const TEXTO = '#cbd5e1';
const TEXTO_2 = '#94a3b8';
const pctBR = (v: number) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** Rótulo do eixo X em duas linhas. */
const TickDuasLinhas = ({ x, y, payload, dados }: { x?: number; y?: number; payload?: { index: number }; dados: ItemBarraPct[] }) => {
  const item = dados[payload?.index ?? 0];
  if (!item) return null;
  const corta = (s: string) => (s.length > 16 ? `${s.slice(0, 15)}…` : s);
  return (
    <g transform={`translate(${x ?? 0},${y ?? 0})`}>
      <text dy={14} textAnchor="middle" fill={TEXTO} fontSize={11}>{corta(item.linha1)}</text>
      {item.linha2 && <text dy={30} textAnchor="middle" fill={TEXTO_2} fontSize={11}>{corta(item.linha2)}</text>}
    </g>
  );
};

/** Valor dentro da coluna, embaixo, em caixinha azul (igual ao Excel). */
const EtiquetaValor = (formato: (v: number) => string) => (props: { x?: number; y?: number; width?: number; height?: number; value?: number }) => {
  const { x = 0, y = 0, width = 0, height = 0, value = 0 } = props;
  if (!value) return null;
  const txt = formato(value);
  const w = Math.max(24, txt.length * 7 + 10);
  const base = y + height;
  return (
    <g>
      <rect x={x + width / 2 - w / 2} y={base - 24} width={w} height={20} fill={AZUL_ESCURO} rx={2} />
      <text x={x + width / 2} y={base - 10} textAnchor="middle" fill="#fff" fontSize={11} fontWeight={700}>{txt}</text>
    </g>
  );
};

/** % acima do ponto da linha, em caixa amarela. */
const EtiquetaPct = (props: { x?: number; y?: number; value?: number }) => {
  const { x = 0, y = 0, value = 0 } = props;
  const txt = pctBR(value);
  const w = txt.length * 7 + 10;
  return (
    <g>
      <rect x={x - w / 2} y={y - 26} width={w} height={19} fill={AMARELO} rx={2} />
      <text x={x} y={y - 12} textAnchor="middle" fill="#1f2937" fontSize={11} fontWeight={800}>{txt}</text>
    </g>
  );
};

export const GraficoBarrasPercentual: React.FC<{
  dados: ItemBarraPct[];
  nomeValor: string;
  formato: (v: number) => string;
  max?: number;
  vazio?: string;
}> = ({ dados, nomeValor, formato, max = 12, vazio }) => {
  const top = dados.slice(0, max);
  if (top.length === 0) return <p className="py-12 text-center text-xs text-slate-500">{vazio ?? 'Sem dados'}</p>;
  const duasLinhas = top.some(d => d.linha2);
  const maxPct = Math.max(...top.map(d => d.pct), 1);
  return (
    <ResponsiveContainer width="100%" height={340}>
      <ComposedChart data={top} margin={{ top: 32, right: 8, bottom: duasLinhas ? 24 : 8, left: 0 }}>
        <CartesianGrid vertical={false} stroke="rgba(148,163,184,0.15)" />
        <XAxis dataKey="linha1" interval={0} height={duasLinhas ? 44 : 28} axisLine={{ stroke: '#475569' }} tickLine={false}
          tick={(p: { x?: number; y?: number; payload?: { index: number } }) => <TickDuasLinhas {...p} dados={top} />} />
        <YAxis yAxisId="v" tick={{ fill: TEXTO_2, fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis yAxisId="p" orientation="right" domain={[0, Math.ceil(maxPct * 1.15)]} tick={{ fill: TEXTO_2, fontSize: 11 }}
          axisLine={false} tickLine={false} tickFormatter={(v: number) => `${v}%`} />
        <Tooltip
          contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 12, fontSize: 12, color: TEXTO }}
          labelFormatter={(_: unknown, p: { payload?: ItemBarraPct }[]) => {
            const d = p?.[0]?.payload;
            return d ? [d.linha1, d.linha2].filter(Boolean).join(' • ') : '';
          }}
          formatter={(v: number, nome: string) => (nome === '% do total' ? [pctBR(v), nome] : [formato(v), nome])}
        />
        <Legend iconType="rect" iconSize={10} wrapperStyle={{ fontSize: 12, color: TEXTO }} />
        <Bar yAxisId="v" dataKey="valor" name={nomeValor} fill={AZUL} barSize={44} isAnimationActive={false}>
          <LabelList dataKey="valor" content={EtiquetaValor(formato)} />
        </Bar>
        <Line yAxisId="p" dataKey="pct" name="% do total" type="linear" stroke={LARANJA} strokeWidth={3} dot={false} isAnimationActive={false}>
          <LabelList dataKey="pct" content={EtiquetaPct} />
        </Line>
      </ComposedChart>
    </ResponsiveContainer>
  );
};
