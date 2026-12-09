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
import { QuadroProcessosColaboradores } from './features/processos-colaboradores/QuadroProcessosColaboradores';
import { LancamentoManual } from './features/lancamento-manual/LancamentoManual';
import { MonteUmidade } from './features/monte-umidade/MonteUmidade';
import { AbasIniciarProcesso } from './features/processo-abas/AbasIniciarProcesso';
import { CadastrosRapidos } from './features/cadastros-rapidos/CadastrosRapidos';
import { HistoricoRuasFinalizadas } from './features/historico-ruas/HistoricoRuasFinalizadas';
import { useEmAndamentoAoVivo } from './features/operacao-ao-vivo/useEmAndamentoAoVivo';
import { SecaoRecolhivel } from './features/operacao-ao-vivo/SecaoRecolhivel';
import { useAuthSession } from './hooks/useAuthSession';
import { PainelBIAvancado } from './features/bi-avancado/PainelBIAvancado';
import { ColaboradoresSugestoes } from './features/colaboradores/ColaboradoresSugestoes';
import { FinalizarProcessosMaster } from './features/finalizar-processos/FinalizarProcessosMaster';
import { FerramentasMaster } from './features/master-dados/FerramentasMaster';
import { abaInicial, ehPerfilCampo, podeVerAba } from './features/acessos/permissoes';

export function App() {
  const { session, users, loading, login, updateGalpao, logout, upsertUser, deleteUser } = useAuthSession();
  const [activeTab, setActiveTab] = useState<PortalTab>('inicio');
  const [emAndamentoCount, setEmAndamentoCount] = useState(0);
  // Operador/Líder não vê o contador: não consulta o banco à toa (poupa o plano gratuito).
  const emAndamentoAoVivo = useEmAndamentoAoVivo(!!session && !ehPerfilCampo(session.perfil));
  // Cada perfil só vê as abas liberadas (Operador/Supervisor: só Iniciar Processo).
  const aba: PortalTab = session && !podeVerAba(session.perfil, activeTab) ? abaInicial(session.perfil) : activeTab;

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
            activeTab={aba}
            onSelectTab={setActiveTab}
            onChangeGalpao={updateGalpao}
            onLogout={logout}
            emAndamentoCount={emAndamentoAoVivo ?? emAndamentoCount}
          >
            <ColaboradoresSugestoes />
            {session.perfil === 'Master' && <FerramentasMaster aba={aba} />}
            {aba === 'dashboard' && (
              <>
                {/* 1) Processos + colaboradores (ligados pelo nº do processo), 2) ruas em execução e livres, 3) gráficos com filtros. */}
                <QuadroProcessosColaboradores isMaster={session.perfil === 'Master'} />
                <PainelOperacaoAoVivo />
                <PainelBIAvancado />
                <SecaoRecolhivel titulo="Análises do módulo de apontamentos (antigo)" descricao="Usa os apontamentos/planilhas importadas. A operação real das ruas está no painel acima.">
                  <DashboardView onEmAndamentoChange={setEmAndamentoCount} />
                </SecaoRecolhivel>
              </>
            )}
            {aba === 'processo' && (
              <AbasIniciarProcesso
                conteudo={{
                  ruas: <DynamicProcessManager galpao={session.galpao} perfil={session.perfil} />,
                  manual: <LancamentoManual galpaoPadrao={session.galpao} />,
                  monte: <MonteUmidade tipo="MONTE" usuario={session.usuario} perfil={session.perfil} galpaoPadrao={session.galpao} />,
                  umidade: <MonteUmidade tipo="UMIDADE" usuario={session.usuario} perfil={session.perfil} galpaoPadrao={session.galpao} />,
                  cadastros: <CadastrosRapidos perfil={session.perfil} />,
                }}
              />
            )}
            {aba === 'patio' && <PatioView />}
            {aba === 'ruas_finalizadas' && (
              // Uma lista só: o Master corrige/exclui dentro do próprio processo.
              <HistoricoRuasFinalizadas isMaster={session.perfil === 'Master'} />
            )}
            {aba === 'maquinas' && (
              <MaquinasEquipamentosView galpaoAtivo={session.galpao} />
            )}
            {aba === 'importacao' && (
              <ExcelBatchUploader
                autor={session.usuario}
                onImportSuccess={() => setActiveTab('dashboard')}
              />
            )}
            {aba === 'cadastros' && <CadastrosView />}
            {aba === 'gestao' && <GestaoAvancadaView />}
            {aba === 'finalizar_processos' && session.perfil === 'Master' && <FinalizarProcessosMaster />}
            {aba === 'acessos' && session.perfil === 'Master' && (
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
