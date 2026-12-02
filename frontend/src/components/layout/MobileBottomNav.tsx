import React from 'react';
import { BarChart3, ClipboardCheck, Database, Users } from 'lucide-react';
import { AppTab } from '../../hooks/useNavigationStack';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onNavigate: (tab: AppTab, label: string) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onNavigate,
}) => {
  const items: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'BI', icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'patio', label: 'Pátio', icon: <ClipboardCheck className="w-5 h-5" /> },
    { id: 'cadastros', label: 'Cadastros', icon: <Database className="w-5 h-5" /> },
    { id: 'gestao', label: 'Vínculos', icon: <Users className="w-5 h-5" /> },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 flex justify-around items-center h-16 shadow-lg">
      {items.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onNavigate(item.id, item.label)}
            className={`flex flex-col items-center justify-center w-full h-full gap-1 text-xs font-medium transition-colors ${
              active ? 'text-[#153254] font-semibold' : 'text-slate-500'
            }`}
          >
            <div className={active ? 'text-[#10B981]' : 'text-slate-400'}>
              {item.icon}
            </div>
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
