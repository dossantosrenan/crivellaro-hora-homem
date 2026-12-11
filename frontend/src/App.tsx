import React, { useState } from 'react';
// O módulo antigo de apontamentos (DashboardView) saiu do BI Executivo: só mostrava planilhas antigas, sem dados da operação.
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
import { BIExecutivo } from './features/bi-executivo/BIExecutivo';
import { LancamentoManual } from './features/lancamento-manual/LancamentoManual';
import { MonteUmidade } from './features/monte-umidade/MonteUmidade';
import { AbasIniciarProcesso } from './features/processo-abas/AbasIniciarProcesso';
import { CadastrosRapidos } from './features/cadastros-rapidos/CadastrosRapidos';
import { PaginaFinalizados } from './features/historico-ruas/PaginaFinalizados';
import { PaginaEmExecucao } from './features/em-execucao/PaginaEmExecucao';
import { PaginaFotosVideos } from './features/fotos-videos/PaginaFotosVideos';
import { PaginaColaboradores } from './features/colaboradores-galpao/PaginaColaboradores';
import { PaginaProcessoMaster } from './features/processo-master/PaginaProcessoMaster';
import { useEmAndamentoAoVivo } from './features/operacao-ao-vivo/useEmAndamentoAoVivo';
import { useAuthSession } from './hooks/useAuthSession';
import { ColaboradoresSugestoes } from './features/colaboradores/ColaboradoresSugestoes';
import { FinalizarProcessosMaster } from './features/finalizar-processos/FinalizarProcessosMaster';
import { FerramentasMaster } from './features/master-dados/FerramentasMaster';
import { PedidosCorrecao } from './features/aprovacoes/PedidosCorrecao';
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
            aviso={<PedidosCorrecao perfil={session.perfil} />}
          >
            <ColaboradoresSugestoes />
            {session.perfil === 'Master' && <FerramentasMaster aba={aba} />}
            {aba === 'dashboard' && (
              // 4 botões (Ruas em execução, Manual, Monte, Umidade): cada um abre o BI só daquele processo.
              <BIExecutivo isMaster={session.perfil === 'Master'} />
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
            {(aba === 'rua' || aba === 'manual' || aba === 'monte' || aba === 'umidade') && (
              // Master: uma aba por assunto, cada uma com Livres, Em execução e Finalizados.
              <PaginaProcessoMaster key={aba} tipo={aba === 'rua' ? 'ruas' : aba} galpao={session.galpao} perfil={session.perfil} usuario={session.usuario} />
            )}
            {aba === 'em_execucao' && (
              // O que está rodando, nos 4 tópicos; clicar abre o Centro de Operação.
              <PaginaEmExecucao galpao={session.galpao} perfil={session.perfil} usuario={session.usuario} />
            )}
            {aba === 'ruas_finalizadas' && (
              // O que já terminou, nos 4 tópicos (Rua, Manual, Monte, Umidade), sem misturar.
              <PaginaFinalizados isMaster={session.perfil === 'Master'} galpao={session.galpao} perfil={session.perfil} usuario={session.usuario} />
            )}
            {aba === 'colaboradores' && (
              // Quantas pessoas há hoje em cada galpão; transferir entre galpões sem perder a hora.
              <PaginaColaboradores galpaoAtivo={session.galpao} perfil={session.perfil} />
            )}
            {aba === 'fotos_videos' && (
              // Arquivo central: fotos e vídeos tirados dentro de cada processo, com nº e caçamba.
              <PaginaFotosVideos />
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
            {aba === 'cadastros' && ehPerfilCampo(session.perfil) && (
              // Apontador: só os cadastros rápidos (colaborador, cliente e material novos).
              <CadastrosRapidos perfil={session.perfil} />
            )}
            {aba === 'cadastros' && !ehPerfilCampo(session.perfil) && (
              <div className="space-y-6">
                {/* Cadastros rápidos (clientes, colaboradores e materiais novos) — antes ficavam no Iniciar Processo. */}
                {session.perfil === 'Master' && <CadastrosRapidos perfil={session.perfil} />}
                <CadastrosView />
              </div>
            )}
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
