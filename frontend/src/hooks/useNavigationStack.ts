import { useState, useCallback, useEffect } from 'react';

export type AppTab = 'dashboard' | 'patio' | 'cadastros' | 'gestao';

export interface NavEntry {
  tab: AppTab;
  label: string;
  contextId?: string;
}

export function useNavigationStack(initialTab: AppTab = 'dashboard') {
  const [stack, setStack] = useState<NavEntry[]>([
    { tab: initialTab, label: 'BI Executivo' },
  ]);

  const current = stack[stack.length - 1];
  const canGoBack = stack.length > 1;

  const navigateTo = useCallback((entry: NavEntry) => {
    setStack((prev) => {
      const top = prev[prev.length - 1];
      if (top.tab === entry.tab && top.contextId === entry.contextId) {
        return prev;
      }
      const next = [...prev, entry];
      window.location.hash = `${entry.tab}${entry.contextId ? `/${entry.contextId}` : ''}`;
      return next;
    });
  }, []);

  const goBack = useCallback(() => {
    setStack((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.slice(0, -1);
      const top = next[next.length - 1];
      window.location.hash = `${top.tab}${top.contextId ? `/${top.contextId}` : ''}`;
      return next;
    });
  }, []);

  useEffect(() => {
    const hash = window.location.hash.replace('#', '');
    if (hash === 'patio') {
      setStack([{ tab: 'patio', label: 'Apontamento Pátio' }]);
    } else if (hash === 'cadastros') {
      setStack([{ tab: 'cadastros', label: 'Cadastros Mestres' }]);
    }
  }, []);

  return { current, stack, canGoBack, navigateTo, goBack };
}
