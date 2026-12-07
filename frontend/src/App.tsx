import React, { useState } from 'react';
import { DashboardView } from './components/dashboard/DashboardView';
import { PatioView } from './components/patio/PatioView';
import { CadastrosView } from './components/cadastros/CadastrosView';
import { GestaoAvancadaView } from './components/gestao/GestaoAvancadaView';
import { LoginPortal } from './components/portal/LoginPortal';
import { OperationalShell, PortalTab } from './components/portal/OperationalShell';
import { ExcelBatchUploader } from './components/importacao/ExcelBatchUploader';
import { BackgroundVideo } from './components/portal/BackgroundVideo';
import { DynamicProcessManager } from './components/processo/DynamicProcessManager';
import { MaquinasEquipamentosView } from './features/maquinas/MaquinasEquipamentosView';
import { AccessManagement } from './components/portal/AccessManagement';
import { LimparDadosTeste } from './features/dados-teste/LimparDadosTeste';
import { PainelOperacaoAoVivo } from './features/operacao-ao-vivo/PainelOperacaoAoVivo';
import { RelatorioHHColaboradores } from './features/hh-colaborador/RelatorioHHColaboradores';
import { CorrecaoProcessosMaster } from './features/correcao-processos/CorrecaoProcessosMaster';
import { HistoricoRuasFinalizadas } from './features/historico-ruas/HistoricoRuasFinalizadas';
import { useEmAndamentoAoVivo } from './features/operacao-ao-vivo/useEmAndamentoAoVivo';
import { SecaoRecolhivel } from './features/operacao-ao-vivo/SecaoRecolhivel';
import { useAuthSession } from './hooks/useAuthSession';
import { PainelBIAvancado } from './features/bi-avancado/PainelBIAvancado';
import { ColaboradoresSugestoes } from './features/colaboradores/ColaboradoresSugestoes';

export function App() {
  const { session, users, loading, login, updateGalpao, logout, upsertUser, deleteUser } = useAuthSession();
  const [activeTab, setActiveTab] = useState<PortalTab>('inicio');
  const [emAndamentoCount, setEmAndamentoCount] = useState(0);
  const emAndamentoAoVivo = useEmAndamentoAoVivo(!!session);

  return (
    <>
      <BackgroundVideo />
      <div className="relative z-10">
        {loading ? (
          <div className="min-h-screen flex items-center justify-center bg-slate-950 text-sm font-semibold text-emerald-300">
            Verificando sessão segura...
          </div>
        ) : !session ? (
          <LoginPortal onLogin={login} />
        ) : (
          <OperationalShell
            session={session}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            onChangeGalpao={updateGalpao}
            onLogout={logout}
            emAndamentoCount={emAndamentoAoVivo ?? emAndamentoCount}
          >
            <ColaboradoresSugestoes />
            {activeTab === 'dashboard' && (
              <>
                <PainelOperacaoAoVivo />
                <PainelBIAvancado />
                <RelatorioHHColaboradores />
                <SecaoRecolhivel titulo="Análises do módulo de apontamentos (antigo)" descricao="Usa os apontamentos/planilhas importadas. A operação real das ruas está no painel acima.">
                  <DashboardView onEmAndamentoChange={setEmAndamentoCount} />
                </SecaoRecolhivel>
              </>
            )}
            {activeTab === 'processo' && <DynamicProcessManager galpao={session.galpao} />}
            {activeTab === 'patio' && <PatioView />}
            {activeTab === 'ruas_finalizadas' && (
              <>
                {session.perfil === 'Master' && <CorrecaoProcessosMaster />}
                <HistoricoRuasFinalizadas />
              </>
            )}
            {activeTab === 'maquinas' && (
              <MaquinasEquipamentosView galpaoAtivo={session.galpao} />
            )}
            {activeTab === 'importacao' && (
              <ExcelBatchUploader
                autor={session.usuario}
                onImportSuccess={() => setActiveTab('dashboard')}
              />
            )}
            {activeTab === 'cadastros' && <CadastrosView />}
            {activeTab === 'gestao' && <GestaoAvancadaView />}
            {activeTab === 'acessos' && session.perfil === 'Master' && (
              <>
                <AccessManagement users={users} onSaveUser={upsertUser} onDeleteUser={deleteUser} currentUserId={session.id} />
                <LimparDadosTeste />
              </>
            )}
          </OperationalShell>
        )}
      </div>
    </>
  );
}

export default App;
