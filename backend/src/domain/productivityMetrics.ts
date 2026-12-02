export type FaixaProdutividade = 'ALTA' | 'MEDIA' | 'BAIXA';

export interface ProductivityResult {
  rendimento: number; // Unid/HH ou kg/HH
  esforco: number; // HH/Unid ou HH/kg
  aderenciaSLA: number; // % em relação à metaPorHH
  faixa: FaixaProdutividade;
}

function round4(val: number): number {
  return Math.round(val * 10_000) / 10_000;
}

/**
 * Calcula Rendimento (Produção / HH), Esforço (HH / Produção) e Aderência ao SLA.
 * 100% puro, sem dependências externas.
 */
export function calcularMetricasProdutividade(
  quantidade: number,
  hhRateado: number,
  metaPorHH: number
): ProductivityResult {
  if (hhRateado <= 0 || quantidade <= 0) {
    return {
      rendimento: 0,
      esforco: 0,
      aderenciaSLA: 0,
      faixa: 'BAIXA',
    };
  }

  const rendimento = round4(quantidade / hhRateado);
  const esforco = round4(hhRateado / quantidade);
  const aderenciaSLA =
    metaPorHH > 0 ? round4((rendimento / metaPorHH) * 100) : 100;

  let faixa: FaixaProdutividade = 'MEDIA';
  if (aderenciaSLA >= 100) {
    faixa = 'ALTA';
  } else if (aderenciaSLA < 75) {
    faixa = 'BAIXA';
  }

  return {
    rendimento,
    esforco,
    aderenciaSLA,
    faixa,
  };
}
