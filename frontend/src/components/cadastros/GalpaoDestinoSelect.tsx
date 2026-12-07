import React from 'react';
import { GalpaoID } from '../../types/fechamentoRua';

interface GalpaoDestinoSelectProps {
  value: GalpaoID;
  onChange: (galpao: GalpaoID) => void;
}

export const GalpaoDestinoSelect: React.FC<GalpaoDestinoSelectProps> = ({
  value,
  onChange,
}) => {
  return (
    <div className="mb-4">
      <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
        Galpão Alvo / Área
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as GalpaoID)}
        className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-medium bg-white"
      >
        <option value="G1">Galpão G1</option>
        <option value="G2">Galpão G2 (Piloto / Operação)</option>
        <option value="G3">Galpão G3</option>
        <option value="G4">Galpão G4</option>
      </select>
    </div>
  );
};
