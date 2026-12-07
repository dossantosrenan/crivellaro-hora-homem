/** Campo de senha com o "olhinho" para mostrar/esconder o que foi digitado. */
import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>;

export const CampoSenha: React.FC<Props> = ({ className = '', ...props }) => {
  const [mostrar, setMostrar] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={mostrar ? 'text' : 'password'} className={`${className} pr-11`} />
      <button
        type="button"
        onClick={() => setMostrar(m => !m)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-emerald-700"
        title={mostrar ? 'Esconder senha' : 'Mostrar senha'}
        aria-label={mostrar ? 'Esconder senha' : 'Mostrar senha'}
      >
        {mostrar ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
      </button>
    </div>
  );
};
