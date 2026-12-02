import React from 'react';
import { BarChart3, ClipboardCheck, Database, Activity, Users } from 'lucide-react';
import { AppTab } from '../../hooks/useNavigationStack';

interface TopbarProps {
  activeTab: AppTab;
  onNavigate: (tab: AppTab, label: string) => void;
  emAndamentoCount: number;
}

export const Topbar: React.FC<TopbarProps> = ({
  activeTab,
  onNavigate,
  emAndamentoCount,
}) => {
  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'BI Executivo', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'patio', label: 'Apontamento Pátio', icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: 'cadastros', label: 'Cadastros Mestres', icon: <Database className="w-4 h-4" /> },
    { id: 'gestao', label: 'Gestão & Vínculos', icon: <Users className="w-4 h-4" /> },
  ];

  return (
    <header className="sticky top-0 z-40 bg-[#153254] text-white shadow-md border-b border-white/10">
      <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
        {/* Logotipo Vetorial Crivellaro Ambiental */}
        <div className="flex items-center gap-3">
          <svg
            width="40"
            height="40"
            viewBox="0 0 40 40"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Monograma CA Crivellaro Ambiental"
            className="shrink-0"
          >
            <rect width="40" height="40" rx="8" fill="#FFFFFF" fillOpacity="0.1" />
            <rect x="1" y="1" width="38" height="38" rx="7" stroke="#10B981" strokeWidth="1.5" />
            <path
              d="M17.5 13.5C15.5 11.8 12.3 12 10.6 14.1C8.9 16.2 9.1 19.6 11.1 21.5C12.8 23.1 15.6 23.2 17.5 21.7"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M21.5 23L25.5 12.5L29.5 23M22.8 19.8H28.2"
              stroke="#10B981"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M11 28H29"
              stroke="#FFFFFF"
              strokeOpacity="0.4"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <div>
            <div className="font-bold tracking-wider text-sm sm:text-base leading-tight">
              CRIVELLARO AMBIENTAL
            </div>
            <div className="text-[11px] text-emerald-300/90 font-medium tracking-wide uppercase">
              Telemetria &amp; Hora-Homem
            </div>
          </div>
        </div>

        {/* Navegação Desktop */}
        <nav className="hidden md:flex items-center gap-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id, item.label)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-white text-[#153254] shadow-sm'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Indicador de Telemetria ao Vivo */}
        <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-full text-xs font-medium">
          <Activity className="w-3.5 h-3.5 text-[#10B981] animate-pulse" />
          <span className="hidden sm:inline">Em Pátio:</span>
          <span className="font-bold text-[#10B981]">{emAndamentoCount}</span>
        </div>
      </div>
    </header>
  );
};
