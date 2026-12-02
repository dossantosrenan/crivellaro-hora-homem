import React, { useState } from 'react';
import { DashboardView } from './components/dashboard/DashboardView';
import { PatioView } from './components/patio/PatioView';
import { CadastrosView } from './components/cadastros/CadastrosView';
import { GestaoAvancadaView } from './components/gestao/GestaoAvancadaView';
import { LoginPortal } from './components/portal/LoginPortal';
import { OperationalShell, PortalTab } from './components/portal/OperationalShell';
import { ExcelBatchUploader } from './components/importacao/ExcelBatchUploader';
import { useAuthSession } from './hooks/useAuthSession';

export function App() {
  const { session, login, updateGalpao, logout } = useAuthSession();
  const [activeTab, setActiveTab] = useState<PortalTab>('inicio');
  const [emAndamentoCount, setEmAndamentoCount] = useState(0);

  if (!session) {
    return <LoginPortal onLogin={login} />;
  }

  return (
    <OperationalShell
      session={session}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onChangeGalpao={updateGalpao}
      onLogout={logout}
      emAndamentoCount={emAndamentoCount}
    >
      {activeTab === 'dashboard' && (
        <DashboardView onEmAndamentoChange={setEmAndamentoCount} />
      )}
      {activeTab === 'patio' && <PatioView />}
      {activeTab === 'importacao' && (
        <ExcelBatchUploader
          autor={session.usuario}
          onImportSuccess={() => setActiveTab('dashboard')}
        />
      )}
      {activeTab === 'cadastros' && <CadastrosView />}
      {activeTab === 'gestao' && <GestaoAvancadaView />}
    </OperationalShell>
  );
}

export default App;
