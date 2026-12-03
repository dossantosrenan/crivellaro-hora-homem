import React, { useState } from 'react';
import { DashboardView } from './components/dashboard/DashboardView';
import { PatioView } from './components/patio/PatioView';
import { CadastrosView } from './components/cadastros/CadastrosView';
import { GestaoAvancadaView } from './components/gestao/GestaoAvancadaView';
import { LoginPortal } from './components/portal/LoginPortal';
import { OperationalShell, PortalTab } from './components/portal/OperationalShell';
import { ExcelBatchUploader } from './components/importacao/ExcelBatchUploader';
import { BackgroundVideo } from './components/portal/BackgroundVideo';
import { CacambaProcessoForm } from './components/processo/CacambaProcessoForm';
import { DynamicProcessManager } from './components/processo/DynamicProcessManager';
import { AccessManagement } from './components/portal/AccessManagement';
import { useAuthSession } from './hooks/useAuthSession';

export function App() {
  const { session, users, login, updateGalpao, logout, upsertUser } = useAuthSession();
  const [activeTab, setActiveTab] = useState<PortalTab>('inicio');
  const [emAndamentoCount, setEmAndamentoCount] = useState(0);

  return (
    <>
      <BackgroundVideo />
      <div className="relative z-10">
        {!session ? (
          <LoginPortal onLogin={login} />
        ) : (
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
            {activeTab === 'processo' && (
              <div className="space-y-6">
                <DynamicProcessManager />
                <CacambaProcessoForm
                  galpao={session.galpao}
                  autor={session.usuario}
                  onOpenDashboard={() => setActiveTab('dashboard')}
                />
              </div>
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
            {activeTab === 'acessos' && session.perfil === 'Master' && (
              <AccessManagement users={users} onSaveUser={upsertUser} />
            )}
          </OperationalShell>
        )}
      </div>
    </>
  );
}

export default App;
