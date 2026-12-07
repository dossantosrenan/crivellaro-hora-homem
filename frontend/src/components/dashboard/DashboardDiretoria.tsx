import React from 'react';
import { useFechamentoRua } from '../../hooks/useFechamentoRua';

export const DashboardDiretoria: React.FC = () => {
  const { historicoFechados } = useFechamentoRua();

  // Agregações inteligentes para a Diretoria
  const totalRuasFinalizadas = historicoFechados.length;
  const pesoTotalGeral = historicoFechados.reduce((acc, r) => acc + r.pesoTotalKg, 0);

  // Mapeamento de Produção por Colaborador
  const prodPorColaborador: { [nome: string]: { kg: number; horas: number; funcao: string } } = {};

  historicoFechados.forEach(rua => {
    rua.detalhesColaboradores.forEach(colib => {
      if (!prodPorColaborador[colib.nome]) {
        prodPorColaborador[colib.nome] = { kg: 0, horas: 0, funcao: colib.funcao };
      }
      prodPorColaborador[colib.nome].kg += colib.producaoKg;
      prodPorColaborador[colib.nome].horas += colib.horasLiquidas;
    });
  });

  const top10Colaboradores = Object.entries(prodPorColaborador)
    .sort((a, b) => b[1].kg - a[1].kg)
    .slice(0, 10);

  return (
    <div className="p-6 bg-gray-900 text-white min-h-screen">
      <h1 className="text-2xl font-extrabold text-emerald-400 mb-6">📊 BI Executivo — Crivellaro Ambiental</h1>
      
      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-gray-800 p-4 rounded-xl border border-gray-700">
          <p className="text-xs text-gray-400 font-bold">Ruas Finalizadas</p>
          <p className="text-3xl font-black text-emerald-400">{totalRuasFinalizadas}</p>
        </div>
        <div className="bg-gray-800 p-4 rounded-xl border border-gray-700">
          <p className="text-xs text-gray-400 font-bold">Peso Total Processado</p>
          <p className="text-3xl font-black text-blue-400">{pesoTotalGeral.toLocaleString()} kg</p>
        </div>
        <div className="bg-gray-800 p-4 rounded-xl border border-gray-700">
          <p className="text-xs text-gray-400 font-bold">Separação de Maquinário</p>
          <p className="text-sm font-semibold text-amber-400 mt-2">Empilhadeiras & Tratores Rastreados</p>
        </div>
        <div className="bg-gray-800 p-4 rounded-xl border border-gray-700">
          <p className="text-xs text-gray-400 font-bold">Status do Banco</p>
          <p className="text-sm font-semibold text-emerald-400 mt-2">Sincronizado & Seguro</p>
        </div>
      </div>

      {/* Top 10 Produção */}
      <div className="bg-gray-800 p-6 rounded-2xl border border-gray-700">
        <h2 className="text-lg font-bold mb-4 text-gray-200">🏆 Top 10 Colaboradores por Produção (kg)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-300">
            <thead className="bg-gray-700 text-xs uppercase text-gray-200">
              <tr>
                <th className="p-3">Colaborador</th>
                <th className="p-3">Função / Categoria</th>
                <th className="p-3">Horas Investidas</th>
                <th className="p-3">Produção Total (kg)</th>
              </tr>
            </thead>
            <tbody>
              {top10Colaboradores.length > 0 ? (
                top10Colaboradores.map(([nome, dados], idx) => (
                  <tr key={idx} className="border-b border-gray-700 hover:bg-gray-750">
                    <td className="p-3 font-bold text-white">{nome}</td>
                    <td className="p-3">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        dados.funcao === 'EMPILHADERISTA' ? 'bg-blue-900 text-blue-200' :
                        dados.funcao === 'TRATORISTA' ? 'bg-amber-900 text-amber-200' : 'bg-emerald-900 text-emerald-200'
                      }`}>
                        {dados.funcao}
                      </span>
                    </td>
                    <td className="p-3">{dados.horas.toFixed(1)}h</td>
                    <td className="p-3 font-black text-emerald-400">{dados.kg.toLocaleString()} kg</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="p-4 text-center text-gray-500">
                    Nenhuma rua finalizada registrada até o momento. Finalize uma rua na operação para popular o BI.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
