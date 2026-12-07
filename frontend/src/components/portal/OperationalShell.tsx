import React, { useState } from 'react';
import {
  Home,
  ClipboardList,
  Settings2,
  FileSpreadsheet,
  Database,
  Link2,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  Menu,
  X,
  ArrowUpRight,
  Truck,
  Shield,
} from 'lucide-react';
import { Logo02 } from './Logo02';
import { useGalpoesAreas } from '../../hooks/useGalpoesAreas';
import { AuthSession, GalpaoOption } from '../../hooks/useAuthSession';

export type PortalTab =
  | 'inicio'
  | 'processo'
  | 'patio'
  | 'ruas_finalizadas'
  | 'maquinas'
  | 'importacao'
  | 'cadastros'
  | 'gestao'
  | 'dashboard'
  | 'acessos';

interface OperationalShellProps {
  session: AuthSession;
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  onChangeGalpao: (galpao: GalpaoOption) => void;
  onLogout: () => void;
  emAndamentoCount?: number;
  children: React.ReactNode;
}

const MENU_ITEMS: { id: PortalTab; label: string; desc: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'inicio', label: 'Início / Central', desc: 'Visão modular e alertas de auditoria', icon: Home },
  { id: 'processo', label: 'Iniciar Processo (Caçamba)', desc: 'Lançar caçamba, turnos e gerar processo', icon: Truck },
  { id: 'patio', label: 'Apontamento Pátio', desc: 'Lançamento e controle em tempo real', icon: ClipboardList },
  { id: 'ruas_finalizadas', label: 'Ruas Finalizadas', desc: 'Histórico auditado e produtividade por galpão', icon: CheckCircle2 },
  { id: 'maquinas', label: 'Máquinas e Equipamentos', desc: 'Prensas, empilhadeiristas e tratoristas', icon: Settings2 },
  { id: 'importacao', label: 'Importar Planilha Excel', desc: 'Carga em lote com auditoria prévia', icon: FileSpreadsheet },
  { id: 'cadastros', label: 'Cadastros Mestres', desc: 'Ruas, máquinas, colaboradores e atividades', icon: Database },
  { id: 'gestao', label: 'Gestão & Vínculos', desc: 'Regras operacionais e vínculos', icon: Link2 },
  { id: 'dashboard', label: 'BI Executivo', desc: 'Indicadores de HH e produtividade', icon: BarChart3 },
  { id: 'acessos', label: 'Gestão de Acessos', desc: 'Usuários, senhas e perfis (Master)', icon: Shield },
];

const GALPOES: GalpaoOption[] = ['G2 - Piloto', 'G1', 'G3', 'G4'];

export const OperationalShell: React.FC<OperationalShellProps> = ({
  session,
  activeTab,
  onSelectTab,
  onChangeGalpao,
  onLogout,
  emAndamentoCount = 0,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { galpoes, addGalpaoArea } = useGalpoesAreas();

  const renderCentralOperacional = () => (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-[#0B3B2D] to-[#064E3B] rounded-2xl p-6 text-white shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-300">
              Central Operacional • {session.galpao}
            </span>
            <h1 className="text-2xl font-extrabold mt-1">
              Olá, {session.usuario}
            </h1>
            <p className="text-sm text-emerald-100/80 mt-1">
              Selecione um módulo abaixo para iniciar os apontamentos, importar planilhas ou consultar o BI.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectTab('processo')}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-bold shadow-lg transition-all"
            >
              <Truck className="w-4 h-4" />
              Iniciar Processo de Caçamba
            </button>
            <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5">
              <div className="text-[11px] uppercase tracking-wider text-emerald-200">Em Andamento</div>
              <div className="text-xl font-extrabold">{emAndamentoCount}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Cards Modulares de Acesso Rápido */}
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {MENU_ITEMS.filter((m) => m.id !== 'inicio').map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className="group text-left bg-white rounded-2xl p-5 border border-slate-200 hover:border-emerald-500 hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div className="flex items-start justify-between">
                  <div className="p-2.5 rounded-xl bg-emerald-50 text-[#064E3B] group-hover:bg-[#059669] group-hover:text-white transition-colors">
                    <Icon className="w-5 h-5" />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition-colors" />
                </div>
                <div className="mt-4">
                  <h3 className="font-bold text-[#0B3B2D] text-base">{item.label}</h3>
                  <p className="text-xs text-slate-500 mt-1">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Painel de Avisos e Alertas de Auditoria */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-[#0B3B2D] text-sm uppercase tracking-wider">
                Avisos &amp; Alertas de Auditoria
              </h3>
              <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-amber-100 text-amber-800">
                2 Ativos
              </span>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-amber-900">
                    Superlotação na Rua 2.02
                  </div>
                  <p className="text-[11px] text-amber-800/80 mt-0.5">
                    Equipes acima de 4 operadores na Rua 2.02 geram alerta automático na importação.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-emerald-900">
                    Sweep-Line Engine Ativa
                  </div>
                  <p className="text-[11px] text-emerald-800/80 mt-0.5">
                    Rateio proporcional e dedução de almoço operando normalmente no {session.galpao}.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={() => onSelectTab('importacao')}
            className="mt-5 w-full py-2.5 px-4 rounded-xl bg-[#064E3B] hover:bg-[#0B3B2D] text-white text-xs font-semibold transition-colors"
          >
            Abrir Importação de Planilha Excel
          </button>
        </div>
      </div>
    </div>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#093326] text-white select-none">
      {/* Header Sidebar */}
      <div className="p-4 flex items-center justify-between border-b border-white/10">
        <Logo02 compact={collapsed} />
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:flex p-1.5 rounded-lg hover:bg-white/10 text-emerald-200"
          title={collapsed ? 'Expandir menu' : 'Recolher menu'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Seletor de Galpão */}
      {!collapsed && (
        <div className="px-4 py-3 border-b border-white/10">
          <label className="block text-[10px] font-bold uppercase tracking-widest text-emerald-300/80 mb-1.5">
            Galpão Ativo
          </label>
          <select
            value={session.galpao}
            onChange={(e) => onChangeGalpao(e.target.value as GalpaoOption)}
            className="w-full bg-[#06261C] border border-emerald-500/30 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-emerald-400"
          >
            {galpoes.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const nova = prompt('Nome do novo Galpão ou Área (ex: Doca, Manutenção, G5):');
              if (nova && nova.trim()) {
                addGalpaoArea(nova.trim());
                onChangeGalpao(nova.trim());
              }
            }}
            className="mt-1.5 w-full text-left text-[11px] font-bold text-emerald-300 hover:text-emerald-200 transition-colors"
          >
            + Adicionar Galpão / Área
          </button>
        </div>
      )}

      {/* Menu Modular */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {MENU_ITEMS.filter((item) => item.id !== 'acessos' || session.perfil === 'Master').map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelectTab(item.id);
                setMobileOpen(false);
              }}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#10B981] text-white shadow-sm'
                  : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
              {!collapsed && item.id === 'patio' && emAndamentoCount > 0 && (
                <span className="ml-auto px-1.5 py-0.5 text-[10px] rounded-full bg-white/20 text-white">
                  {emAndamentoCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Usuário & Trocar usuário */}
      <div className="p-3 border-t border-white/10 space-y-2">
        {!collapsed && (
          <div className="px-2 py-1">
            <div className="text-xs font-bold text-white truncate">{session.usuario}</div>
            <div className="text-[11px] text-emerald-300/80">{session.perfil}</div>
          </div>
        )}
        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-emerald-100 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!collapsed && <span>Trocar usuário</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-transparent">
      {/* Sidebar Desktop */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Sidebar Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Conteúdo Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar Mobile / Breadcrumb */}
        <header className="bg-white border-b border-slate-200 px-4 lg:px-8 py-3 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen((o) => !o)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="text-sm font-bold text-[#0B3B2D]">
              {MENU_ITEMS.find((m) => m.id === activeTab)?.label}
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {session.galpao}
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-8 py-6">
          {activeTab === 'inicio' ? renderCentralOperacional() : children}
        </main>

        <footer className="bg-white border-t border-slate-200 px-6 py-3 text-center text-xs text-slate-500">
          Crivellaro Ambiental • Telemetria Industrial HH • Versão 2.0
        </footer>
      </div>
    </div>
  );
};
