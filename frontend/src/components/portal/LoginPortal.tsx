import React, { useState } from 'react';
import {
  ArrowRight,
  Recycle,
  Factory,
  Truck,
  Store,
  Users,
  ShieldCheck,
  Activity,
  CheckCircle2,
} from 'lucide-react';
import { Logo02 } from './Logo02';
import { GalpaoOption, AuthSession } from '../../hooks/useAuthSession';

interface LoginPortalProps {
  onLogin: (usuario: string, galpao: GalpaoOption, perfil: AuthSession['perfil']) => void;
}

const CICLO_ETAPAS = [
  { label: 'Coleta', icon: Truck },
  { label: 'Triagem / Reciclagem', icon: Recycle },
  { label: 'Indústria', icon: Factory },
  { label: 'Distribuição', icon: Truck },
  { label: 'Varejo', icon: Store },
  { label: 'Consumidor', icon: Users },
];

const GALPOES: GalpaoOption[] = ['G2 - Piloto', 'G1', 'G3', 'G4'];

export const LoginPortal: React.FC<LoginPortalProps> = ({ onLogin }) => {
  const [galpao, setGalpao] = useState<GalpaoOption>('G2 - Piloto');
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [perfil, setPerfil] = useState<AuthSession['perfil']>('Supervisor');
  const [erro, setErro] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!usuario.trim()) {
      setErro('Informe seu usuário ou matrícula operacional.');
      return;
    }
    setErro('');
    onLogin(usuario.trim(), galpao, perfil);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-transparent">
      {/* Painel Esquerdo: Identidade & Economia Circular */}
      <div className="lg:w-1/2 bg-gradient-to-br from-[#063729] via-[#084232] to-[#0B4F3B] text-white p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-emerald-400/10 blur-3xl pointer-events-none" />
        <div className="absolute -left-24 -bottom-24 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <Logo02 />

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs font-semibold tracking-wider">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            TELEMETRIA &amp; HORA-HOMEM • OPERAÇÃO INTEGRADA
          </div>

          <h1 className="text-3xl lg:text-4xl font-extrabold leading-tight tracking-tight">
            Gestão de Horas-Homem e Produtividade com visão de ponta a ponta
          </h1>

          <p className="text-emerald-100/80 text-sm lg:text-base max-w-xl">
            Controle operacional em tempo real, rateio automático via Sweep-Line Engine e auditoria
            contínua de pátio para os galpões Crivellaro Ambiental.
          </p>
        </div>

        {/* Ciclo Sustentável Crivellaro */}
        <div className="relative z-10 my-8 bg-white/5 border border-white/10 rounded-2xl p-5 backdrop-blur-sm">
          <div className="text-xs font-bold uppercase tracking-widest text-emerald-300 mb-4">
            Ciclo Sustentável Crivellaro
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {CICLO_ETAPAS.map((etapa, idx) => {
              const Icon = etapa.icon;
              return (
                <div
                  key={etapa.label}
                  className="flex items-center gap-2.5 bg-emerald-950/50 border border-emerald-400/20 rounded-xl px-3 py-2.5 transition-transform hover:scale-[1.02]"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-medium text-emerald-50 leading-tight">
                    {idx + 1}. {etapa.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Badges de Status */}
        <div className="relative z-10 flex flex-wrap gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Galpão G2 Ativo
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold text-emerald-100">
            Sweep-Line Engine
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold text-emerald-100">
            Auditoria em Tempo Real
          </span>
        </div>
      </div>

      {/* Painel Direito: Autenticação Corporativa */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200/80 p-8">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-[#0B3B2D]">Bem-vindo</h2>
            <p className="text-sm text-slate-500 mt-1">
              Entre com suas credenciais ou perfil operacional
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Galpão de Operação
              </label>
              <div className="grid grid-cols-2 gap-2">
                {GALPOES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGalpao(g)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                      galpao === g
                        ? 'bg-[#064E3B] text-white border-[#064E3B] shadow-sm'
                        : 'bg-[#F4F7F6] text-slate-700 border-slate-200 hover:border-emerald-400'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Perfil de Acesso
              </label>
              <select
                value={perfil}
                onChange={(e) => setPerfil(e.target.value as AuthSession['perfil'])}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="Supervisor">Supervisor de Pátio</option>
                <option value="Operador">Operador</option>
                <option value="Auditoria">Auditoria / BI</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Usuário / Matrícula
              </label>
              <input
                type="text"
                value={usuario}
                onChange={(e) => setUsuario(e.target.value)}
                placeholder="Ex: renan.santos ou MAT-014"
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Senha
              </label>
              <input
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7F6] px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {erro && (
              <div className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {erro}
              </div>
            )}

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white font-semibold py-3 px-4 text-sm shadow-md shadow-emerald-600/20 transition-all"
            >
              Entrar
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Acesso auditado. Todas as ações de apontamento, importação e alteração cadastral são
              registradas no log imutável de auditoria.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
