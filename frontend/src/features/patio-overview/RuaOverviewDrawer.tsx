import React, { useState, useEffect, useRef } from 'react';
import { PreencherDadosProcesso, camposFaltando } from '../preencher-processo/PreencherDadosProcesso';
import { RegistroPorDia } from '../registro-dias/RegistroPorDia';
import { DadosProcessoChips } from '../detalhe-processo/DadosProcessoChips';
import { useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import { nomeDoCadastro } from '../colaboradores/identidadeColaborador';
import { dataHoraSeg, diaLocal } from '../registro-dias/registroDias';
import {
  X,
  Play,
  Pause,
  Clock,
  MapPin,
  Package,
  Camera,
  UserPlus,
  Edit3,
  Check,
  Truck,
  ArrowLeft,
  PauseCircle,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  ProcessoCacamba,
  AlocacaoOperador,
  calcSessionNetMinutes,
  calcProcessActiveMinutes,
  getCollaboratorRole,
  formatMinutesToHHMM,
} from '../../services/sessionAllocationEngine';
import { PauseReasonModal } from './PauseReasonModal';
import { FinalizarRuaButton } from '../finalizar-rua/FinalizarRuaButton';
import { LancarAlmocoEquipe } from '../almoco-equipe/LancarAlmocoEquipe';
import { ExcluirProcessoButton } from '../excluir-processo/ExcluirProcessoButton';
import { EVIDENCE_CATEGORIES, EvidenceCategory, LiveCameraModal } from './LiveCameraModal';
import { MidiasEvidencia } from '../evidencias/MidiasEvidencia';
import { LISTA_COLABORADORES_ID } from '../colaboradores/ColaboradoresSugestoes';
import { SugestoesDoGalpao } from '../colaboradores-galpao/SugestoesDoGalpao';
import { atualizarColaboradoresHoje } from '../colaboradores-galpao/useColaboradoresHoje';

interface RuaPhoto {
  id: string;
  ownerKey: string;
  processoId: string | null;
  dataUrl: string;
  timestamp: string;
  createdAt: number;
  location: string;
  rua: string;
  category?: EvidenceCategory;
  observation?: string;
}

interface RuaOverviewDrawerProps {
  isOpen: boolean;
  rua: string;
  processo: ProcessoCacamba | null;
  alocacoes: AlocacaoOperador[];
  onClose: () => void;
  onPauseOperator: (alocacaoId: string, motivo: string) => void;
  onPauseOperation: (motivo: string) => void;
  onResumeOperation: () => void;
  onFinalizeProcess: (pesoKg?: number, fimIso?: string) => void;
  /** Master escolhe a hora do fim ao finalizar (processo esquecido aberto). */
  master?: boolean;
  /** Galpão ativo (usado no histórico de Ruas Finalizadas). */
  galpao?: string;
  onResumeOperator: (operadorNome: string) => void;
  onEditCollaborator: (oldName: string, newName: string) => void;
  onRemoveCollaborator: (collaboratorName: string) => void;
  /** Processo finalizado: vem também a entrada/saída escolhidas na tela. */
  onAddOperator?: (operadorNome: string, horario?: { inicio: string; fim: string | null }) => void;
  /** Opcional: lançar o almoço da equipe depois (quando esqueceram de parar). */
  onLancarAlmoco?: (ajustes: { alocacaoId: string; descontoMin: number }[]) => void;
  /** Opcional (só Master): excluir o processo; chamado depois de apagado no servidor. */
  onProcessoExcluido?: () => void;
  /** Quem não é Master: "Excluir Processo" vira um pedido para o Master aprovar. */
  excluirPedeAprovacao?: boolean;
  /** Opcional (só Master): botões extras no topo, ex.: Editar Tudo. */
  acoesMaster?: React.ReactNode;
  /** Opcional (só Master): "Alterar / Editar" abre a edição completa em vez da barra de peso. */
  onAbrirEdicaoCompleta?: () => void;
  /** Opcional: grava o peso alterado na barra "Alterar / Editar". */
  onEditarPeso?: (pesoKg: number) => void;
  /** Opcional: rua aberta pela aba Colaboradores sem dados — o apontador completa aqui (campo vazio). */
  onPreencherDados?: (patch: Partial<ProcessoCacamba>) => void;
}

const EVIDENCE_DB_NAME = 'crivellaro-operational-evidence';
const EVIDENCE_STORE_NAME = 'photos';

interface StoredEvidence {
  id: string;
  processoId: string | null;
  rua: string;
  categoria: EvidenceCategory;
  observacao: string;
  dataUrl: string;
  localizacao: string;
  capturadaEm: string;
}

function openEvidenceDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('Armazenamento de evidências indisponível neste navegador.'));
      return;
    }

    const request = window.indexedDB.open(EVIDENCE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(EVIDENCE_STORE_NAME)) {
        const store = database.createObjectStore(EVIDENCE_STORE_NAME, { keyPath: 'id' });
        store.createIndex('ownerKey', 'ownerKey', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Falha ao abrir evidências.'));
  });
}

async function loadLocalEvidence(ownerKey: string): Promise<RuaPhoto[]> {
  const database = await openEvidenceDatabase();
  return new Promise((resolve, reject) => {
    const request = database
      .transaction(EVIDENCE_STORE_NAME, 'readonly')
      .objectStore(EVIDENCE_STORE_NAME)
      .index('ownerKey')
      .getAll(ownerKey);
    request.onsuccess = () => {
      resolve((request.result as RuaPhoto[]).sort((a, b) => b.createdAt - a.createdAt));
      database.close();
    };
    request.onerror = () => {
      database.close();
      reject(request.error ?? new Error('Falha ao carregar evidências.'));
    };
  });
}

async function saveLocalEvidence(photo: RuaPhoto): Promise<void> {
  const database = await openEvidenceDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(EVIDENCE_STORE_NAME, 'readwrite');
    transaction.objectStore(EVIDENCE_STORE_NAME).put(photo);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error('Falha ao salvar evidência.'));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error('Salvamento de evidência cancelado.'));
    };
  });
}

async function deleteLocalEvidence(id: string): Promise<void> {
  const database = await openEvidenceDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(EVIDENCE_STORE_NAME, 'readwrite');
    transaction.objectStore(EVIDENCE_STORE_NAME).delete(id);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error('Falha ao excluir evidência.'));
    };
  });
}

async function saveRemoteEvidence(photo: RuaPhoto): Promise<void> {
  await api.post('/operations/evidence', {
    id: photo.id,
    processoId: photo.processoId,
    rua: photo.rua,
    categoria: photo.category ?? EVIDENCE_CATEGORIES[0],
    observacao: photo.observation ?? '',
    dataUrl: photo.dataUrl,
    localizacao: photo.location,
    capturadaEm: new Date(photo.createdAt).toISOString(),
  });
}

async function loadEvidence(ownerKey: string, processId: string | null, rua: string) {
  const localPhotos = await loadLocalEvidence(ownerKey).catch(() => []);
  const query = new URLSearchParams(processId ? { processoId: processId } : { rua });

  try {
    let remotePhotos = await api.get<StoredEvidence[]>(`/operations/evidence?${query}`);
    const remoteIds = new Set(remotePhotos.map(photo => photo.id));
    let legacyPhotos = localPhotos.filter(photo => !remoteIds.has(photo.id));
    let migrationFailed = false;
    const excluidas = new Set<string>();

    for (const photo of legacyPhotos) {
      try {
        await saveRemoteEvidence(photo);
      } catch (e) {
        // Excluída na aba Fotos e Vídeos: apaga a cópia deste navegador em vez de reenviar.
        if (e instanceof Error && /foi exclu[íi]da/i.test(e.message)) {
          excluidas.add(photo.id);
          await deleteLocalEvidence(photo.id).catch(() => undefined);
        } else {
          migrationFailed = true;
        }
      }
    }
    legacyPhotos = legacyPhotos.filter(photo => !excluidas.has(photo.id));

    if (!migrationFailed && legacyPhotos.length > 0) {
      remotePhotos = await api.get<StoredEvidence[]>(`/operations/evidence?${query}`);
    }

    const mappedRemote: RuaPhoto[] = remotePhotos.map(photo => ({
      id: photo.id,
      ownerKey: photo.processoId ? `processo:${photo.processoId}` : `rua:${photo.rua}`,
      processoId: photo.processoId,
      dataUrl: photo.dataUrl,
      timestamp: new Date(photo.capturadaEm).toLocaleString('pt-BR'),
      createdAt: new Date(photo.capturadaEm).getTime(),
      location: photo.localizacao,
      rua: photo.rua,
      category: photo.categoria,
      observation: photo.observacao,
    }));
    const visibleIds = new Set(mappedRemote.map(photo => photo.id));
    return {
      items: [...mappedRemote, ...legacyPhotos.filter(photo => !visibleIds.has(photo.id))]
        .sort((a, b) => b.createdAt - a.createdAt),
      warning: migrationFailed ? 'Algumas fotos antigas continuam apenas neste navegador; verifique a conexão para migrá-las.' : null,
    };
  } catch {
    return {
      items: localPhotos,
      warning: 'Banco central indisponível. Estas evidências ainda estão apenas neste navegador.',
    };
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** ISO → valor do <input type="datetime-local"> (hora local, com segundos). */
function paraInputLocal(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export const RuaOverviewDrawer: React.FC<RuaOverviewDrawerProps> = ({
  isOpen,
  rua,
  processo,
  alocacoes,
  onClose,
  onPauseOperator,
  onPauseOperation,
  onResumeOperation,
  onFinalizeProcess,
  master = false,
  onResumeOperator,
  onEditCollaborator,
  onRemoveCollaborator,
  onAddOperator,
  galpao,
  onLancarAlmoco,
  onProcessoExcluido,
  excluirPedeAprovacao,
  acoesMaster,
  onAbrirEdicaoCompleta,
  onEditarPeso,
  onPreencherDados,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());
  const nomesCadastrados = useColaboradoresCadastrados().map(c => c.nome);
  const [pauseTarget, setPauseTarget] = useState<{ id: string | null; nome: string } | null>(null);
  const [novoNome, setNovoNome] = useState('');
  const [novaFuncao, setNovaFuncao] = useState('Operador de Triagem');
  const [isEditing, setIsEditing] = useState(false);
  const [editPeso, setEditPeso] = useState('');
  const [photos, setPhotos] = useState<RuaPhoto[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [viewingPhotoId, setViewingPhotoId] = useState<string | null>(null);
  const [editingCollaborator, setEditingCollaborator] = useState<string | null>(null);
  const [editedCollaboratorName, setEditedCollaboratorName] = useState('');
  const [collaboratorError, setCollaboratorError] = useState<string | null>(null);
  const photoOwnerKey = processo ? `processo:${processo.id}` : `rua:${rua}`;
  /** Processo já finalizado (aberto pela aba Ruas Finalizadas): mesma tela, sem pausar/finalizar. */
  const finalizado = processo?.status === 'FINALIZADO';
  const [novaEntrada, setNovaEntrada] = useState('');
  const [novaSaida, setNovaSaida] = useState('');
  useEffect(() => {
    if (!finalizado || !processo) return;
    setNovaEntrada(paraInputLocal(processo.criado_em));
    setNovaSaida(paraInputLocal(processo.finalizado_em));
  }, [finalizado, processo?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (processo) setEditPeso(String(processo.peso_kg));
  }, [processo]);

  useEffect(() => {
    let active = true;
    setPhotos([]);
    setPhotoError(null);
    loadEvidence(photoOwnerKey, processo?.id ?? null, rua)
      .then(result => {
        if (active) {
          setPhotos(result.items);
          setPhotoError(result.warning);
        }
      })
      .catch(() => {
        if (active) setPhotoError('Não foi possível carregar as evidências desta rua/processo.');
      });
    return () => {
      active = false;
    };
  }, [photoOwnerKey, processo?.id, rua]);

  if (!isOpen) return null;

  const nowIso = new Date(nowMs).toISOString();
  // A tela-mãe já entrega só as sessões desta rua/processo (inclusive as "órfãs"
  // abertas nesta rua). Antes elas eram filtradas de novo aqui e sumiam das listas.
  const processAlocacoes = processo ? alocacoes : [];
  const sessionsByCollaborator = new Map<string, AlocacaoOperador[]>();
  for (const alocacao of processAlocacoes) {
    const sessions = sessionsByCollaborator.get(alocacao.operador_nome) ?? [];
    sessions.push(alocacao);
    sessionsByCollaborator.set(alocacao.operador_nome, sessions);
  }
  const latestSessionByCollaborator = new Map<string, AlocacaoOperador>();
  for (const [name, sessions] of sessionsByCollaborator) {
    latestSessionByCollaborator.set(
      name,
      [...sessions].sort(
        (a, b) => new Date(b.data_hora_inicio).getTime() - new Date(a.data_hora_inicio).getTime()
      )[0]
    );
  }
  const currentCollaboratorSessions = Array.from(latestSessionByCollaborator.values());
  const emExecucao = currentCollaboratorSessions.filter(a => a.status === 'ATIVO');
  const emPausa = currentCollaboratorSessions.filter(a => a.status === 'PAUSADO');
  const elapsedProcMin = !processo ? 0
    : finalizado && !processo.tempo_execucao_ms && processo.finalizado_em
      ? Math.max(0, Math.round((new Date(processo.finalizado_em).getTime() - new Date(processo.criado_em).getTime()) / 60000))
      : calcProcessActiveMinutes(processo, nowIso);
  const tempoPorColaborador = Array.from(sessionsByCollaborator, ([nome, sessions]) => ({
    nome,
    funcao: getCollaboratorRole(nome),
    minutos: sessions.reduce((total, session) => total + calcSessionNetMinutes(session, nowIso), 0),
  })).sort((a, b) => b.minutos - a.minutos);
  const maxMinutosColaborador = Math.max(1, ...tempoPorColaborador.map(item => item.minutos));
  const roleSummaries = ['Operador', 'Empilhadeirista', 'Tratorista'].map(funcao => {
    const collaborators = tempoPorColaborador.filter(item => item.funcao === funcao);
    return {
      funcao,
      total: collaborators.length,
      ativos: collaborators.filter(item => latestSessionByCollaborator.get(item.nome)?.status === 'ATIVO').length,
      pausados: collaborators.filter(item => latestSessionByCollaborator.get(item.nome)?.status === 'PAUSADO').length,
      minutos: collaborators.reduce((total, item) => total + item.minutos, 0),
    };
  });
  const viewingPhotoIndex = photos.findIndex(photo => photo.id === viewingPhotoId);
  const viewingPhoto = viewingPhotoIndex >= 0 ? photos[viewingPhotoIndex] : null;
  const operationStartDate = processo
    ? new Date(processo.criado_em).toLocaleString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;
  // Rua de vários dias: em que dia da rua estamos e quando cada pessoa entrou pela 1ª vez.
  const diasDaRua = processo
    ? Array.from(new Set(processAlocacoes.map(a => diaLocal(new Date(a.data_hora_inicio).getTime())).concat(finalizado ? [] : [diaLocal(nowMs)]))).sort()
    : [];
  const primeiraEntrada = (nome: string) =>
    Math.min(...(sessionsByCollaborator.get(nome) ?? []).map(s => new Date(s.data_hora_inicio).getTime()));

  const persistCapturedPhoto = (
    dataUrl: string,
    timestamp: string,
    location: string,
    category: EvidenceCategory,
    observation: string
  ) => {
    const photo: RuaPhoto = {
      id: `foto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ownerKey: photoOwnerKey,
      processoId: processo?.id ?? null,
      dataUrl,
      timestamp,
      createdAt: Date.now(),
      location,
      rua,
      category,
      observation,
    };
    setPhotos(prev => [photo, ...prev]);
    setPhotoError(null);
    void saveRemoteEvidence(photo)
      .then(() => saveLocalEvidence(photo).catch(() => undefined))
      .catch(() => saveLocalEvidence(photo)
        .then(() => setPhotoError('Foto salva apenas neste navegador; o banco central está indisponível.'))
        .catch(() => setPhotoError('Não foi possível salvar a foto. Verifique a conexão e o espaço disponível.'))
      );
  };

  const handleCapturePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const timestamp = new Date().toLocaleString('pt-BR');
      const savePhoto = (loc: string) => {
        persistCapturedPhoto(dataUrl, timestamp, loc, EVIDENCE_CATEGORIES[0], '');
      };
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          pos => savePhoto(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`),
          () => savePhoto(`Pátio • Rua ${rua} (GPS indisponível)`),
          { timeout: 3000 }
        );
      } else {
        savePhoto(`Pátio • Rua ${rua}`);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoNome.trim() || !onAddOperator) return;
    // Grafia do cadastro (aba Colaboradores): "paulo fidelis" vira "Paulo Fidélis" — não duplica.
    const nome = nomeDoCadastro(novoNome, nomesCadastrados) ?? novoNome.trim().replace(/\s+/g, ' ');
    const label =
      novaFuncao === 'Operador de Triagem'
        ? nome
        : `${nome} (${novaFuncao})`;
    if (finalizado) {
      if (!novaEntrada) return;
      const inicio = new Date(novaEntrada).toISOString();
      const fim = novaSaida ? new Date(novaSaida).toISOString() : null;
      if (fim && fim <= inicio) { window.alert('A saída precisa ser depois da entrada.'); return; }
      onAddOperator(label, { inicio, fim });
    } else {
      onAddOperator(label);
    }
    setNovoNome('');
  };

  const beginCollaboratorEdit = (name: string) => {
    const roleSuffix = name.match(/\s+\((?:Empilhadeirista|Tratorista|Operador de Prensa|Operador de Triagem)\)$/i)?.[0] ?? '';
    setEditingCollaborator(name);
    setEditedCollaboratorName(roleSuffix ? name.slice(0, -roleSuffix.length).trim() : name);
    setCollaboratorError(null);
  };

  const saveCollaboratorName = (oldName: string) => {
    const baseName = editedCollaboratorName.trim();
    if (!baseName) {
      setCollaboratorError('Informe o nome do colaborador.');
      return;
    }
    const roleSuffix = oldName.match(/\s+\((?:Empilhadeirista|Tratorista|Operador de Prensa|Operador de Triagem)\)$/i)?.[0] ?? '';
    const newName = `${baseName}${roleSuffix}`;
    const duplicate = Array.from(latestSessionByCollaborator.keys()).some(
      name => name.toLowerCase() === newName.toLowerCase() && name !== oldName
    );
    if (duplicate) {
      setCollaboratorError('Já existe um colaborador com esse nome nesta operação.');
      return;
    }
    onEditCollaborator(oldName, newName);
    setEditingCollaborator(null);
    setCollaboratorError(null);
  };

  const removeCollaborator = (name: string) => {
    const pergunta = finalizado
      ? `Excluir ${name} deste processo? Apaga as entradas e saídas dele neste processo.`
      : `Remover ${name} da equipe? As horas já trabalhadas serão preservadas no relatório.`;
    if (!window.confirm(pergunta)) return;
    onRemoveCollaborator(name);
  };

  const removePhoto = async (photo: RuaPhoto) => {
    if (!window.confirm(`Excluir esta foto ${photo.category ? `(${photo.category})` : ''}?`)) return;
    try {
      await api.del(`/operations/evidence/${encodeURIComponent(photo.id)}`);
      await deleteLocalEvidence(photo.id).catch(() => undefined);
      setPhotos(current => current.filter(item => item.id !== photo.id));
      setViewingPhotoId(current => current === photo.id ? null : current);
      setPhotoError(null);
    } catch {
      setPhotoError('Não foi possível excluir esta foto. Tente novamente.');
    }
  };

  const renderCollaboratorControls = (name: string) => editingCollaborator === name ? (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <input
        autoFocus
        value={editedCollaboratorName}
        onChange={event => setEditedCollaboratorName(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') saveCollaboratorName(name);
          if (event.key === 'Escape') setEditingCollaborator(null);
        }}
        aria-label={`Editar nome de ${name}`}
        className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
      />
      <button
        type="button"
        onClick={() => saveCollaboratorName(name)}
        title="Salvar nome"
        aria-label="Salvar nome do colaborador"
        className="rounded-lg bg-emerald-600 p-2 text-white hover:bg-emerald-500"
      >
        <Check className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => {
          setEditingCollaborator(null);
          setCollaboratorError(null);
        }}
        title="Cancelar edição"
        aria-label="Cancelar edição do colaborador"
        className="rounded-lg bg-slate-800 p-2 text-slate-300 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
      {collaboratorError && <p className="w-full text-right text-xs text-rose-300">{collaboratorError}</p>}
    </div>
  ) : (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => beginCollaboratorEdit(name)}
        title="Editar colaborador"
        aria-label={`Editar colaborador ${name}`}
        className="rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
      >
        <Edit3 className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => removeCollaborator(name)}
        title="Remover da equipe"
        aria-label={`Remover colaborador ${name} da equipe`}
        className="rounded-lg bg-rose-950/60 p-2 text-rose-300 hover:bg-rose-900 hover:text-white"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col overflow-hidden">
      {/* Top Full-Screen Command Bar */}
      <div className="px-6 py-4 bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 border-b border-emerald-500/30 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-400 text-white text-xs font-black"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar</span>
          </button>
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
            <MapPin className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-black text-white">
                Centro de Operação — Rua {rua}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                {emExecucao.length} ativo(s)
              </span>
              {processo && (
                <span className={`px-2 py-0.5 rounded-full text-xs font-black ${
                  finalizado
                    ? 'bg-slate-700/60 text-slate-200 border border-slate-500/40'
                    : processo.status === 'PAUSADO'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                    : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/20'
                }`}>
                  {finalizado ? 'RUA FINALIZADA' : processo.status === 'PAUSADO' ? 'OPERAÇÃO PAUSADA' : 'OPERAÇÃO EM EXECUÇÃO'}
                </span>
              )}
            </div>
            {processo ? (
              <div className="mt-2 space-y-1.5">
                <DadosProcessoChips
                  compacto
                  dados={{
                    numero: processo.numero_processo,
                    cacamba: processo.cacamba,
                    cliente: processo.cliente_id,
                    galpao: processo.galpao,
                    material: processo.material,
                    molhado: processo.molhado,
                    pesoKg: processo.peso_kg,
                  }}
                />
                {!finalizado && onPreencherDados && (
                  <PreencherDadosProcesso key={processo.id} processo={processo} onSalvar={onPreencherDados} />
                )}
                {operationStartDate && (
                  <p className="text-sm font-semibold text-slate-200">
                    <span className="capitalize">Iniciada em {operationStartDate}</span>
                    {finalizado && processo.finalizado_em && (
                      <span className="ml-2 text-slate-300">• Finalizada em {dataHoraSeg(new Date(processo.finalizado_em).getTime())}</span>
                    )}
                    {diasDaRua.length > 1 && (
                      <span className="ml-2 rounded-md border border-sky-400/40 bg-sky-500/10 px-2 py-0.5 text-xs font-black text-sky-200">
                        Dia {diasDaRua.length} da rua
                      </span>
                    )}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400 mt-0.5">Nenhum processo ativo nesta rua</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {processo && (
            <div className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              <span>Execução: {formatMinutesToHHMM(elapsedProcMin)}</span>
            </div>
          )}

          {/* Camera-Only Photo Button (Live WebRTC, no file upload) */}
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black shadow-lg"
          >
            <Camera className="w-4 h-4" />
            <span>Tirar Foto (Câmera)</span>
          </button>

          {processo && (
            <>
              {finalizado ? null : processo.status === 'PAUSADO' ? (
                <button
                  type="button"
                  onClick={onResumeOperation}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
                >
                  <Play className="w-4 h-4" />
                  <span>Retomar Operação</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPauseTarget({ id: null, nome: `Equipe da Rua ${rua}` })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
                >
                  <PauseCircle className="w-4 h-4" />
                  <span>Pausar Operação</span>
                </button>
              )}
              {onLancarAlmoco && (
                <LancarAlmocoEquipe rua={rua} alocacoes={alocacoes} onAplicar={onLancarAlmoco} />
              )}
              {acoesMaster}
              {onProcessoExcluido && (
                <ExcluirProcessoButton
                  processoId={processo.id}
                  numeroProcesso={processo.numero_processo}
                  rua={rua}
                  onExcluido={onProcessoExcluido}
                  pedirAprovacao={excluirPedeAprovacao}
                />
              )}
              {!finalizado && onPreencherDados && camposFaltando(processo).length > 0 ? (
                <button type="button" disabled title="Preencha os dados do processo antes de finalizar"
                  className="botao-secundario">Finalizar Rua — falta {camposFaltando(processo).join(', ')}</button>
              ) : !finalizado && (
                <FinalizarRuaButton
                  processo={processo}
                  alocacoes={alocacoes}
                  galpao={galpao}
                  master={master}
                  onConfirm={(pesoKg, fimIso) => onFinalizeProcess(pesoKg, fimIso)}
                />
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => (onAbrirEdicaoCompleta && processo ? onAbrirEdicaoCompleta() : setIsEditing(v => !v))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
          >
            <Edit3 className="w-4 h-4" />
            <span>{isEditing ? 'Fechar Edição' : 'Alterar / Editar'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-200 hover:bg-rose-600/30 text-xs font-black"
          >
            <X className="w-4 h-4" />
            <span>Fechar Tela</span>
          </button>
        </div>
      </div>

      {/* Main Full-Screen Content */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-7xl w-full mx-auto">
        {/* Inline Edit Bar */}
        {isEditing && processo && (
          <div className="p-4 rounded-2xl bg-slate-900 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Package className="w-5 h-5 text-amber-400" />
              <span className="text-xs font-bold text-white">
                Editar Peso do Processo #{processo.numero_processo}:
              </span>
              <input
                type="number"
                value={editPeso}
                onChange={e => setEditPeso(e.target.value)}
                className="w-28 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const peso = Number(String(editPeso).replace(',', '.'));
                if (!Number.isFinite(peso) || peso <= 0) return;
                if (peso !== processo.peso_kg) onEditarPeso?.(peso);
                setIsEditing(false);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              <Check className="w-4 h-4" />
              <span>Salvar Alteração</span>
            </button>
          </div>
        )}

        {/* Quick Add Collaborator with Role (Triagem, Empilhadeirista, Prensa, Tratorista) */}
        {processo && onAddOperator && (
          <form
            onSubmit={handleQuickAdd}
            className="p-4 rounded-2xl bg-slate-900/90 border border-emerald-500/25 flex flex-wrap items-center gap-3"
          >
            <div className="flex items-center gap-2 text-xs font-black text-emerald-300">
              <Truck className="w-4 h-4" />
              <span>Adicionar Efetivo na Rua {rua}:</span>
            </div>
            <select
              value={novaFuncao}
              onChange={e => setNovaFuncao(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            >
              <option value="Operador de Triagem">Operador de Triagem</option>
              <option value="Empilhadeirista">Empilhadeirista</option>
              <option value="Operador de Prensa">Operador de Prensa</option>
              <option value="Tratorista">Tratorista (Pátio Externo)</option>
            </select>
            <input
              type="text"
              value={novoNome}
              onChange={e => setNovoNome(e.target.value)}
              placeholder="Nome do colaborador..."
              list={LISTA_COLABORADORES_ID}
              autoComplete="off"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
            {finalizado && (
              <>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                  Entrada
                  <input type="datetime-local" step={1} value={novaEntrada} onChange={e => setNovaEntrada(e.target.value)}
                    className="px-2 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white" />
                </label>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                  Saída
                  <input type="datetime-local" step={1} value={novaSaida} onChange={e => setNovaSaida(e.target.value)}
                    className="px-2 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white" />
                </label>
              </>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Adicionar Colaborador</span>
            </button>
          </form>
        )}

        {/* Vários de uma vez: quem está hoje no galpão do processo (toque para marcar). */}
        {processo && onAddOperator && !finalizado && (
          <SugestoesDoGalpao
            galpao={processo.galpao ?? galpao}
            jaNaEquipe={emExecucao.map(a => a.operador_nome)}
            onAdicionar={nomes => {
              for (const n of nomes) onAddOperator(novaFuncao === 'Operador de Triagem' ? n : `${n} (${novaFuncao})`);
              // A aba Colaboradores lê de novo depois que a rua sincronizar.
              window.setTimeout(atualizarColaboradoresHoje, 2500);
            }}
          />
        )}

        {/* Processo finalizado: equipe inteira, com editar e excluir de cada colaborador. */}
        {finalizado && (
          <div className="bg-slate-900/70 border border-slate-500/30 rounded-2xl p-5 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
              ⚪ Equipe do processo ({currentCollaboratorSessions.length})
            </h4>
            {currentCollaboratorSessions.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">Nenhum colaborador neste processo. Adicione acima.</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                {currentCollaboratorSessions.map(a => {
                  const sessoes = sessionsByCollaborator.get(a.operador_nome) ?? [];
                  const total = sessoes.reduce((t, x) => t + calcSessionNetMinutes(x, nowIso), 0);
                  return (
                    <div key={a.id} className="p-4 rounded-xl bg-slate-950/60 border border-slate-700 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-black text-white">{a.operador_nome}</p>
                        <p className="text-xs text-emerald-300 font-bold mt-0.5">Trabalhou: {formatMinutesToHHMM(total)}</p>
                        {sessoes.sort((x, y) => x.data_hora_inicio.localeCompare(y.data_hora_inicio)).map(x => (
                          <p key={x.id} className="text-xs text-slate-400 mt-0.5">
                            Entrou: {dataHoraSeg(new Date(x.data_hora_inicio).getTime())}
                            {x.data_hora_fim && <> • saiu: {dataHoraSeg(new Date(x.data_hora_fim).getTime())}</>}
                            {x.motivo_parada && <span className="text-amber-300"> • {x.motivo_parada}</span>}
                          </p>
                        ))}
                      </div>
                      {renderCollaboratorControls(a.operador_nome)}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Two-Column Operational Grid */}
        <div className={`grid grid-cols-1 lg:grid-cols-2 gap-6 ${finalizado ? 'hidden' : ''}`}>
          {/* Bloco 1: Em Execução */}
          <div className="bg-slate-900/70 border border-emerald-500/25 rounded-2xl p-5 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              🟢 Em Execução ({emExecucao.length})
            </h4>

            {emExecucao.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhum colaborador trabalhando ativamente nesta rua.
              </p>
            ) : (
              <div className="space-y-2.5">
                {emExecucao.map(a => {
                  const netMin = calcSessionNetMinutes(a, nowIso);
                  return (
                    <div
                      key={a.id}
                      className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-500/30 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-black text-white">{a.operador_nome}</p>
                        <p className="text-xs text-emerald-300 font-bold mt-0.5">
                          Tempo ativo: {formatMinutesToHHMM(netMin)}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Entrou: {dataHoraSeg(new Date(a.data_hora_inicio).getTime())}
                        </p>
                        {diaLocal(primeiraEntrada(a.operador_nome)) !== diaLocal(new Date(a.data_hora_inicio).getTime()) && (
                          <p className="text-xs text-sky-300 mt-0.5">
                            Na rua desde {dataHoraSeg(primeiraEntrada(a.operador_nome))} (continuação)
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {renderCollaboratorControls(a.operador_nome)}
                        <button
                          type="button"
                          onClick={() => setPauseTarget({ id: a.id, nome: a.operador_nome })}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md"
                        >
                          <Pause className="w-4 h-4" />
                          <span>PARAR HORA</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloco 2: Em Pausa / Parados */}
          <div className="bg-slate-900/70 border border-amber-500/25 rounded-2xl p-5 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
              🟡 Em Pausa / Parados ({emPausa.length})
            </h4>

            {emPausa.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhum colaborador em pausa nesta rua.
              </p>
            ) : (
              <div className="space-y-4">
                {/* Separados por motivo da parada */}
                {Array.from(
                  emPausa.reduce((m, a) => {
                    const motivo = a.motivo_parada || 'Pausa operacional';
                    m.set(motivo, [...(m.get(motivo) ?? []), a]);
                    return m;
                  }, new Map<string, AlocacaoOperador[]>()),
                ).sort((x, y) => y[1].length - x[1].length).map(([motivo, grupo]) => (
                  <div key={motivo} className="space-y-2">
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-500/10 px-3 py-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-amber-300">{motivo}</span>
                      <span className="flex items-center gap-2">
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-black text-amber-200">
                          {grupo.length} {grupo.length === 1 ? 'pessoa' : 'pessoas'}
                        </span>
                        {grupo.length > 1 && (
                          <button
                            type="button"
                            onClick={() => grupo.forEach(g => onResumeOperator(g.operador_nome))}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-black text-white hover:bg-emerald-500"
                          >
                            <Play className="h-3 w-3" /> Retomar todos
                          </button>
                        )}
                      </span>
                    </div>
                    {grupo.map(a => {
                      const idleMin = a.data_hora_fim
                        ? Math.max(0, Math.round((nowMs - new Date(a.data_hora_fim).getTime()) / 60000))
                        : 0;
                      return (
                        <div
                          key={a.id}
                          className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/30 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-black text-white">{a.operador_nome}</p>
                            <p className="text-xs text-amber-300 font-semibold mt-0.5">
                              Motivo: {a.motivo_parada || 'Pausa operacional'}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5">
                              Parado há: {formatMinutesToHHMM(idleMin)}
                              {a.data_hora_fim && <> • parou em {dataHoraSeg(new Date(a.data_hora_fim).getTime())}</>}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Entrou: {dataHoraSeg(new Date(a.data_hora_inicio).getTime())}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {renderCollaboratorControls(a.operador_nome)}
                            <button
                              type="button"
                              onClick={() => onResumeOperator(a.operador_nome)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
                            >
                              <Play className="w-4 h-4" />
                              <span>Retomar Trabalho</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {processo && <RegistroPorDia sessoes={processAlocacoes} agoraMs={nowMs} />}

        <section className="bg-slate-900/70 border border-sky-500/25 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                Visão operacional da Rua {rua}
              </h4>
              <p className="text-xs text-slate-400 mt-1">
                Tempo ativo da operação e tempo trabalhado por colaborador, sem contar pausas.
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase text-slate-500">Rua em execução</p>
              <p className="text-xl font-black text-white">{formatMinutesToHHMM(elapsedProcMin)}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-xs font-bold uppercase text-slate-500">Equipe da operação</p>
              <p className="mt-1 text-lg font-black text-white">{sessionsByCollaborator.size}</p>
              <p className="text-xs text-slate-400">colaborador(es) registrado(s)</p>
            </div>
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-3">
              <p className="text-xs font-bold uppercase text-emerald-400">Trabalhando agora</p>
              <p className="mt-1 text-lg font-black text-white">{emExecucao.length}</p>
              <p className="text-xs text-slate-400">colaborador(es) em execução</p>
            </div>
            <div className="rounded-xl border border-amber-500/20 bg-amber-950/20 p-3">
              <p className="text-xs font-bold uppercase text-amber-400">Parados agora</p>
              <p className="mt-1 text-lg font-black text-white">{emPausa.length}</p>
              <p className="text-xs text-slate-400">colaborador(es) em pausa</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {roleSummaries.map(summary => (
              <div key={summary.funcao} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <p className="text-xs font-black text-sky-300">{summary.funcao}</p>
                <p className="mt-1 text-sm font-bold text-white">
                  {summary.total} pessoa(s) • {formatMinutesToHHMM(summary.minutos)} trabalhados
                </p>
                <p className="text-xs text-slate-400">
                  {summary.ativos} em execução • {summary.pausados} parado(s)
                </p>
              </div>
            ))}
          </div>

          {tempoPorColaborador.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              As horas dos colaboradores aparecerão aqui quando iniciarem o trabalho.
            </p>
          ) : (
            <div className="space-y-3" role="list" aria-label={`Tempo trabalhado por colaborador na Rua ${rua}`}>
              {tempoPorColaborador.map(item => (
                <div key={item.nome} role="listitem" className="grid grid-cols-[minmax(100px,1fr)_2fr_auto] items-center gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{item.nome}</p>
                    <p className="text-xs text-slate-400">{item.funcao}</p>
                  </div>
                  <div
                    className="h-2.5 overflow-hidden rounded-full bg-slate-800"
                    role="progressbar"
                    aria-label={`${item.nome}: ${Math.round(item.minutos)} minutos trabalhados`}
                    aria-valuemin={0}
                    aria-valuemax={Math.ceil(maxMinutosColaborador)}
                    aria-valuenow={Math.round(item.minutos)}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-[width]"
                      style={{ width: `${Math.min(100, (item.minutos / maxMinutosColaborador) * 100)}%` }}
                    />
                  </div>
                  <p className="whitespace-nowrap text-right text-xs font-black text-emerald-300">
                    {Math.round(item.minutos)} min
                    <span className="block text-xs font-medium text-slate-400">
                      {formatMinutesToHHMM(item.minutos)}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Camera Photos Section */}
        <div className="bg-slate-900/70 border border-sky-500/25 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-sky-400">
              📸 Evidências da Rua {rua}{processo ? ` • Processo #${processo.numero_processo}` : ''}
            </h4>
            <span className="text-xs text-slate-400">{photos.length} foto(s)</span>
          </div>
          {photoError && <p className="text-xs text-rose-300">{photoError}</p>}
          {photos.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhuma evidência registrada para esta rua/processo.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {photos.map(p => (
                <div
                  key={p.id}
                  className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950"
                >
                  <img
                    src={p.dataUrl}
                    alt={`Evidência ${p.category ?? ''} da Rua ${p.rua}`}
                    className="w-full h-40 object-cover"
                  />
                  <div className="p-2.5 text-xs text-slate-300 space-y-0.5">
                    <p className="font-black text-sky-300">{p.category ?? 'Evidência'}</p>
                    <p className="font-bold text-white">🕒 {p.timestamp}</p>
                    <p className="text-sky-300">📍 {p.location}</p>
                    {p.observation && <p className="pt-1 text-slate-300">Obs.: {p.observation}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingPhotoId(p.id)}
                        className="inline-flex items-center rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/20"
                      >
                        Visualizar foto
                      </button>
                      <button
                        type="button"
                        onClick={() => void removePhoto(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir foto
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {/* Vídeos de evidência (qualquer perfil grava e exclui). */}
          <div className="border-t border-slate-800 pt-3">
            <MidiasEvidencia key={`${processo?.id ?? 'rua'}-${rua}`} dono={{ processoId: processo?.id ?? null, rua }} />
          </div>
        </div>
      </div>

      <PauseReasonModal
        isOpen={Boolean(pauseTarget)}
        operadorNome={pauseTarget?.nome ?? ''}
        onSelectReason={(motivo) => {
          if (pauseTarget) {
            if (pauseTarget.id) onPauseOperator(pauseTarget.id, motivo);
            else onPauseOperation(motivo);
            setPauseTarget(null);
          }
        }}
        onClose={() => setPauseTarget(null)}
      />

      <LiveCameraModal
        isOpen={cameraOpen}
        rua={rua}
        onCapture={(dataUrl, timestamp, location, category, observation) => {
          persistCapturedPhoto(dataUrl, timestamp, location, category, observation);
        }}
        onClose={() => setCameraOpen(false)}
      />

      {viewingPhoto && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Visualização da evidência ${viewingPhoto.category ?? ''}`}
          onClick={() => setViewingPhotoId(null)}
        >
          <div
            className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950"
            onClick={event => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
              <div>
                <p className="text-sm font-black text-white">
                  {viewingPhoto.category ?? 'Evidência'} • Rua {viewingPhoto.rua}
                </p>
                <p className="text-xs text-slate-400">
                  {viewingPhoto.timestamp} • {viewingPhotoIndex + 1} de {photos.length}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void removePhoto(viewingPhoto)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-4 w-4" />
                  Excluir foto
                </button>
                <button
                  type="button"
                  onClick={() => setViewingPhotoId(null)}
                  aria-label="Fechar visualização"
                  className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center gap-2 bg-black p-2 sm:gap-4 sm:p-4">
              <button
                type="button"
                disabled={viewingPhotoIndex <= 0}
                onClick={() => setViewingPhotoId(photos[viewingPhotoIndex - 1]?.id ?? null)}
                aria-label="Foto anterior"
                className="rounded-lg p-2 text-white hover:bg-slate-800 disabled:opacity-30"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <img
                src={viewingPhoto.dataUrl}
                alt={`Visualização ampliada da evidência ${viewingPhoto.category ?? ''} da Rua ${viewingPhoto.rua}`}
                className="max-h-[70vh] max-w-full object-contain"
              />
              <button
                type="button"
                disabled={viewingPhotoIndex >= photos.length - 1}
                onClick={() => setViewingPhotoId(photos[viewingPhotoIndex + 1]?.id ?? null)}
                aria-label="Próxima foto"
                className="rounded-lg p-2 text-white hover:bg-slate-800 disabled:opacity-30"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>
            <div className="space-y-1 border-t border-slate-800 px-4 py-3 text-xs text-slate-300">
              <p>📍 {viewingPhoto.location}</p>
              {viewingPhoto.observation && <p>Observação: {viewingPhoto.observation}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
