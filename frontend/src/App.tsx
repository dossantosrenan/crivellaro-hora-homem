import React, { useState } from 'react';
import { Topbar } from './components/layout/Topbar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { ContextualBackButton } from './components/layout/ContextualBackButton';
import { DashboardView } from './components/dashboard/DashboardView';
import { PatioView } from './components/patio/PatioView';
import { CadastrosView } from './components/cadastros/CadastrosView';
import { GestaoAvancadaView } from './components/gestao/GestaoAvancadaView';
import { AppTab, useNavigationStack } from './hooks/useNavigationStack';

export function App() {
  const { current, canGoBack, navigateTo, goBack } = useNavigationStack('dashboard');
  const [emAndamentoCount, setEmAndamentoCount] = useState(0);

  const handleNavigate = (tab: AppTab, label: string) => {
    navigateTo({ tab, label });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 pb-20 md:pb-8">
      <Topbar
        activeTab={current.tab}
        onNavigate={handleNavigate}
        emAndamentoCount={emAndamentoCount}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        <ContextualBackButton
          canGoBack={canGoBack}
          onBack={goBack}
          currentLabel={current.label}
        />

        {current.tab === 'dashboard' && (
          <DashboardView onEmAndamentoChange={setEmAndamentoCount} />
        )}
        {current.tab === 'patio' && <PatioView />}
        {current.tab === 'cadastros' && <CadastrosView />}
        {current.tab === 'gestao' && <GestaoAvancadaView />}
      </main>

      <MobileBottomNav activeTab={current.tab} onNavigate={handleNavigate} />
    </div>
  );
}

export default App;
