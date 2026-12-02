import { useState, useCallback } from 'react';
import { FaixaProdutividade } from '../types';

export interface CrossFiltersState {
  dataInicio: string;
  dataFim: string;
  ruaId: string;
  maquinaId: string;
  colaboradorId: string;
  atividadeId: string;
  faixa: FaixaProdutividade | '';
}

const INITIAL_FILTERS: CrossFiltersState = {
  dataInicio: '',
  dataFim: '',
  ruaId: '',
  maquinaId: '',
  colaboradorId: '',
  atividadeId: '',
  faixa: '',
};

export function useCrossFilters() {
  const [filters, setFilters] = useState<CrossFiltersState>(INITIAL_FILTERS);

  const setFilter = useCallback(
    <K extends keyof CrossFiltersState>(key: K, value: CrossFiltersState[K]) => {
      setFilters((prev) => ({
        ...prev,
        [key]: prev[key] === value ? '' : value,
      }));
    },
    []
  );

  const clearFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
  }, []);

  const toQueryString = useCallback(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [filters]);

  const hasActiveFilters = Object.values(filters).some(Boolean);

  return {
    filters,
    setFilter,
    setFilters,
    clearFilters,
    toQueryString,
    hasActiveFilters,
  };
}
