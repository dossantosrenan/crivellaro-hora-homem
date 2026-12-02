import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface ContextualBackButtonProps {
  canGoBack: boolean;
  onBack: () => void;
  currentLabel: string;
}

export const ContextualBackButton: React.FC<ContextualBackButtonProps> = ({
  canGoBack,
  onBack,
  currentLabel,
}) => {
  if (!canGoBack) return null;

  return (
    <button
      onClick={onBack}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-[#153254] hover:text-[#10B981] transition-colors mb-3"
    >
      <ArrowLeft className="w-4 h-4" />
      <span>Voltar ({currentLabel})</span>
    </button>
  );
};
