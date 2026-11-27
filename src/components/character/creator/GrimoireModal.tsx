import { motion, useReducedMotion } from "motion/react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  RACAS,
  bonusProficiencia,
  formatarModificador,
  modificador,
} from "../../../data/dnd";
import {
  ATTRIBUTE_CONFIG,
  CLASS_BONUSES,
  RACE_BONUSES,
  type ClassDefinition,
} from "../../../data/personaRules";
import type { DerivedCharacterStats } from "../../../domain/characterRules";
import type { Campaign } from "../../../services/api";
import type { Attributes, Skill } from "../../../types/character";
import { ClassInfoBox } from "../ClassInfoBox";
import type { montarInfoClasse } from "../classInfoUtils";
import {
  playMagicSealSound,
  playScrollRollUpSound,
  playScrollUnrollSound,
} from "./grimoireSound";

export interface CharacterDraftState {
  nome: string;
  raca: string;
  classe: string;
  origem: string;
  qualidades: string;
  idade: string;
  nivel: number;
  historia: string;
  aparencia: string;
  defeito: string;
  forca: number;
  destreza: number;
  constituicao: number;
  inteligencia: number;
  sabedoria?: number;
  carisma: number;
}

export type DraftTextField =
  | "nome"
  | "origem"
  | "qualidades"
  | "idade"
  | "historia"
  | "aparencia"
  | "defeito";

export interface CampaignRulesStatus {
  campaignId: string;
  status: "idle" | "loading" | "ready" | "error";
  message?: string;
}

export interface GrimoireModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void> | void;
  saving: boolean;
  draft: CharacterDraftState;
  updateDraft: <K extends keyof CharacterDraftState>(
    field: K,
    value: CharacterDraftState[K],
  ) => void;
  updateAttribute: (field: keyof Attributes, value: number) => void;
  textProps: (field: DraftTextField) => {
    value: string;
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  };
  eligibleCampaigns: Campaign[];
  campaigns: Campaign[];
  selectedCampaignId: string;
  onSelectCampaign: (campaignId: string) => void;
  campaignRulesState: CampaignRulesStatus;
  campaignRulesReady: boolean;
  onRetryCampaignRules: () => void;
  creatorJoinCode: string;
  onChangeJoinCode: (value: string) => void;
  creatorCodeBusy: boolean;
  creatorCodeError: string;
  creatorCodeSuccess: string;
  onJoinCampaignByCode: () => Promise<boolean | void> | boolean | void;
  classesParaCriacao: ClassDefinition[];
  onSelectClass: (nome: string) => void;
  infoClasse: ReturnType<typeof montarInfoClasse>;
  liveCharacterStats: DerivedCharacterStats;
  hpMaxInicial: number;
  mpMaxInicial: number;
  classHpBonus: number;
  classMpBonus: number;
  customHpMax: number | null;
  setCustomHpMax: (value: number | null) => void;
  customMpMax: number | null;
  setCustomMpMax: (value: number | null) => void;
  skillsDraft: Skill[];
  onToggleSkill: (skillId: string) => void;
  selectedAbilities: string[];
  onToggleAbility: (nome: string) => void;
  classRevalidationNotice: string;
  portraitPreview: string;
  onPortraitChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onPortraitFileDrop?: (file: File) => void;
}

type ScrollSectionMode = 1 | 2 | 3 | "all";

const STEPS: {
  page: 1 | 2 | 3;
  roman: string;
  title: string;
  subtitle: string;
  badge: string;
}[] = [
  {
    page: 1,
    roman: "I",
    title: "Campanha & Identidade",
    subtitle: "Pacto de mesa, linhagem, vocação e retrato",
    badge: "Origens",
  },
  {
    page: 2,
    roman: "II",
    title: "Atributos & Vitalidade",
    subtitle: "Engastes de bronze e reservas vitais",
    badge: "Poder",
  },
  {
    page: 3,
    roman: "III",
    title: "Perícias & Selo",
    subtitle: "Runas de proficiência, talentos e consagração",
    badge: "Consagração",
  },
];

function rotuloAtributo(valor: string): string {
  const porChave = ATTRIBUTE_CONFIG.find((item) => String(item.key) === valor);
  return porChave ? porChave.label : valor;
}

export function GrimoireModal({
  open,
  onClose,
  onSubmit,
  saving,
  draft,
  updateDraft,
  updateAttribute,
  textProps,
  eligibleCampaigns,
  campaigns,
  selectedCampaignId,
  onSelectCampaign,
  campaignRulesState,
  campaignRulesReady,
  onRetryCampaignRules,
  creatorJoinCode,
  onChangeJoinCode,
  creatorCodeBusy,
  creatorCodeError,
  creatorCodeSuccess,
  onJoinCampaignByCode,
  classesParaCriacao,
  onSelectClass,
  infoClasse,
  liveCharacterStats,
  hpMaxInicial,
  mpMaxInicial,
  classHpBonus,
  classMpBonus,
  customHpMax,
  setCustomHpMax,
  customMpMax,
  setCustomMpMax,
  skillsDraft,
  onToggleSkill,
  selectedAbilities,
  onToggleAbility,
  classRevalidationNotice,
  portraitPreview,
  onPortraitChange,
  onPortraitFileDrop,
}: GrimoireModalProps) {
  const reduceMotion = useReducedMotion();
  const [currentSection, setCurrentSection] = useState<ScrollSectionMode>(1);
  const [sabedoriaLocal, setSabedoriaLocal] = useState<number>(draft.sabedoria ?? 10);
  const [isDraggingToken, setIsDraggingToken] = useState(false);
  const [isRollingUp, setIsRollingUp] = useState(false);
  const [stepGateError, setStepGateError] = useState("");
  const [hoveredRaceHint, setHoveredRaceHint] = useState(false);
  const [hoveredClassHint, setHoveredClassHint] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const campaignCodeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setIsRollingUp(false);
      setCurrentSection(1);
      setStepGateError("");
      playScrollUnrollSound();
    }
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open]);

  useEffect(() => {
    if (selectedCampaignId) {
      setStepGateError("");
    }
  }, [selectedCampaignId]);

  if (!open) return null;

  const nivelNum = Math.max(1, Math.min(20, Number(draft.nivel) || 1));
  const currentHpValue = customHpMax !== null ? customHpMax : hpMaxInicial;
  const currentMpValue = customMpMax !== null ? customMpMax : mpMaxInicial;
  const hpBarPercent = Math.max(8, Math.min(100, Math.round((currentHpValue / 300) * 100)));
  const mpBarPercent = Math.max(8, Math.min(100, Math.round((currentMpValue / 300) * 100)));

  const raceBonusDescription = draft.raca
    ? RACE_BONUSES[draft.raca]?.descricao ?? "Linhagem ancestral de Elementum."
    : "Selecione uma raça para inspecionar sua herança ancestral.";

  const classBonusDescription = draft.classe
    ? CLASS_BONUSES[draft.classe]?.descricao ??
      infoClasse?.descricao ??
      "Caminho marcial ou arcano de Elementum."
    : "Selecione uma classe para revelar seus bônus e talentos.";

  const selectedCampaignObj = campaigns.find((c) => c.id === selectedCampaignId);

  async function goToSection(targetSection: ScrollSectionMode) {
    if (targetSection === currentSection) return;

    if (targetSection !== 1 && !selectedCampaignId) {
      if (creatorJoinCode.trim()) {
        const linked = await onJoinCampaignByCode();
        if (linked === true) {
          setStepGateError("");
          setCurrentSection(targetSection);
          playScrollUnrollSound();
          return;
        }
        setCurrentSection(1);
        campaignCodeInputRef.current?.focus();
        return;
      }

      setStepGateError(
        "Informe e vincule o código da campanha (ou selecione uma campanha ativa) antes de avançar para a próxima página.",
      );
      setCurrentSection(1);
      campaignCodeInputRef.current?.focus();
      return;
    }

    setStepGateError("");
    setCurrentSection(targetSection);
    playScrollUnrollSound();
  }

  function handleRequestClose() {
    if (saving || isRollingUp) return;
    if (reduceMotion) {
      onClose();
      return;
    }
    setIsRollingUp(true);
    playScrollRollUpSound();
    closeTimerRef.current = window.setTimeout(() => {
      setIsRollingUp(false);
      onClose();
    }, 280);
  }

  function stepAge(delta: number) {
    const parsed = parseInt(String(draft.idade).replace(/\D+/g, ""), 10);
    const base = Number.isFinite(parsed) ? parsed : 20;
    const next = Math.max(1, Math.min(999, base + delta));
    updateDraft("idade", `${next} anos`);
  }

  function handleTokenDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDraggingToken(false);
    const file = event.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/") && onPortraitFileDrop) {
      onPortraitFileDrop(file);
    }
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    playMagicSealSound();
    await onSubmit(event);
  }

  const submitButtonLabel = saving
    ? "Salvando..."
    : !selectedCampaignId
      ? "Selecione uma campanha"
      : campaignRulesState.status === "loading"
        ? "Carregando regras..."
        : "Salvar personagem";

  const isSectionVisible = (sec: 1 | 2 | 3) =>
    currentSection === "all" || currentSection === sec;

  const modalContent = (
    <div
      className={`nordic-creator-overlay${isRollingUp ? " is-closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="grimoire-creator-heading"
    >
      <div className="nordic-creator-backdrop" onClick={handleRequestClose} aria-hidden="true" />

      <motion.div
        className="nordic-creator-modal"
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 12 }}
        animate={
          isRollingUp
            ? { opacity: 0, scale: 0.98, y: 8 }
            : { opacity: 1, scale: 1, y: 0 }
        }
        transition={{
          duration: reduceMotion ? 0.08 : 0.25,
          ease: [0.16, 1, 0.3, 1],
        }}
      >
        <form className="nordic-creator-form" onSubmit={handleFormSubmit}>
          {/* ====================================================================
              TOP BAR: Refined Hierarchy & Modern Stepper
             ==================================================================== */}
          <header className="nordic-creator-header">
            <div className="nordic-header-main">
              <div className="nordic-header-titles">
                <div className="nordic-header-kicker">
                  <span className="nordic-kicker-rune" aria-hidden="true">ᛟ</span>
                  <span className="creator-kicker">
                    Criação de Personagem · {currentSection === "all" ? "Visão Completa" : `Etapa ${STEPS[Number(currentSection) - 1].roman} de III`}
                  </span>
                </div>
                <h2 id="grimoire-creator-heading">Criação de personagem</h2>
                {selectedCampaignId ? (
                  <p className="creator-subtitle">
                    Campanha vinculada:{" "}
                    <strong>{selectedCampaignObj?.nome || "Carregando..."}</strong>
                    {selectedCampaignObj?.sistema ? ` · ${selectedCampaignObj.sistema}` : ""}
                  </p>
                ) : (
                  <p className="creator-subtitle">
                    Configure os traços e atributos do seu herói para dar início à jornada.
                  </p>
                )}
              </div>

              <div className="nordic-header-controls">
                <span className="creator-badge">Elementum RPG</span>
                <button
                  type="button"
                  className="nordic-close-btn"
                  onClick={handleRequestClose}
                  disabled={saving}
                  aria-label="Fechar janela de criação"
                  title="Fechar"
                >
                  <span aria-hidden="true">✕</span>
                </button>
              </div>
            </div>

            {/* Stepper Navigation */}
            <nav className="nordic-stepper-nav" aria-label="Etapas da Criação">
              {STEPS.map((step) => {
                const isActive = currentSection === step.page;
                const isLocked = step.page !== 1 && !selectedCampaignId;
                const isPassed = !isLocked && typeof currentSection === "number" && currentSection > step.page;

                return (
                  <button
                    key={step.page}
                    type="button"
                    className={`nordic-step-pill${isActive ? " is-active" : ""}${
                      isLocked ? " is-locked" : ""
                    }${isPassed ? " is-passed" : ""}`}
                    onClick={() => void goToSection(step.page)}
                    aria-current={isActive ? "step" : undefined}
                    title={
                      isLocked
                        ? "Vincule o código da campanha na Etapa I para desbloquear"
                        : step.subtitle
                    }
                  >
                    <div className="nordic-step-indicator" aria-hidden="true">
                      {isPassed ? "✓" : step.roman}
                    </div>
                    <div className="nordic-step-texts">
                      <span className="nordic-step-roman">
                        Etapa {step.roman}
                        {isLocked ? " (bloqueado)" : ""}
                      </span>
                      <span className="nordic-step-label">{step.title}</span>
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                className={`nordic-step-pill nordic-step-pill--all${
                  currentSection === "all" ? " is-active" : ""
                }${!selectedCampaignId ? " is-locked" : ""}`}
                onClick={() => void goToSection("all")}
                aria-current={currentSection === "all" ? "step" : undefined}
                title={
                  !selectedCampaignId
                    ? "Vincule o código da campanha na Etapa I para desbloquear"
                    : "Exibir todas as seções simultaneamente"
                }
              >
                <div className="nordic-step-indicator" aria-hidden="true">≡</div>
                <div className="nordic-step-texts">
                  <span className="nordic-step-roman">
                    Visão Geral {!selectedCampaignId ? " (bloqueado)" : ""}
                  </span>
                  <span className="nordic-step-label">Todas as Etapas</span>
                </div>
              </button>
            </nav>
          </header>

          {/* ====================================================================
              BODY VIEWPORT: Generous spacing & clean Scandinavian panels
             ==================================================================== */}
          <div className="nordic-creator-viewport">
            {/* ETAPA 1: CAMPANHA & IDENTIDADE */}
            <section
              className={`nordic-step-panel grimoire-spread${
                isSectionVisible(1) ? " is-visible grimoire-spread--active" : " is-hidden grimoire-spread--hidden"
              }`}
              data-page="1"
            >
              <div className="nordic-columns-grid">
                {/* COLUNA ESQUERDA: Pacto de Campanha & Dados Centrais */}
                <div className="nordic-card">
                  <div className="nordic-card-header">
                    <span className="nordic-card-tag">Pacto de Mesa</span>
                    <h3>1. Campanha & Identidade</h3>
                    <p className="nordic-card-hint">
                      Conecte-se à mesa do Mestre informando o código de convite ou escolhendo entre suas campanhas ativas.
                    </p>
                  </div>

                  {/* Vínculo por código */}
                  <div className="nordic-campaign-box">
                    <label className="field" htmlFor="creator-campaign-code-input">
                      <span className="nordic-field-label">Vincular por código de convite</span>
                      <div className="nordic-code-input-row">
                        <input
                          ref={campaignCodeInputRef}
                          id="creator-campaign-code-input"
                          type="text"
                          placeholder="Ex.: ABC12345"
                          value={creatorJoinCode}
                          aria-label="Código de convite da campanha"
                          onChange={(e) => {
                            setStepGateError("");
                            onChangeJoinCode(e.target.value.toUpperCase());
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (creatorJoinCode.trim() && !creatorCodeBusy) {
                                void onJoinCampaignByCode();
                              }
                            }
                          }}
                          disabled={creatorCodeBusy}
                        />
                        <button
                          type="button"
                          className="btn-primary nordic-action-btn"
                          disabled={creatorCodeBusy || !creatorJoinCode.trim()}
                          onClick={() => void onJoinCampaignByCode()}
                        >
                          {creatorCodeBusy ? "Vinculando..." : "Vincular Código"}
                        </button>
                      </div>
                    </label>

                    {stepGateError && (
                      <p className="creator-code-error nordic-gate-alert" role="alert">
                        {stepGateError}
                      </p>
                    )}
                    {creatorCodeError && (
                      <p className="creator-code-error" role="alert">
                        {creatorCodeError}
                      </p>
                    )}
                    {creatorCodeSuccess && (
                      <p className="creator-code-success">{creatorCodeSuccess}</p>
                    )}

                    {/* Seleção de campanhas ativas */}
                    {eligibleCampaigns.length > 0 ? (
                      <div className="nordic-campaign-picker">
                        <label className="field" htmlFor="nordic-campaign-select">
                          <span className="nordic-field-label">Vincular a uma campanha (opcional)</span>
                          <select
                            id="nordic-campaign-select"
                            value={selectedCampaignId}
                            onChange={(event) => onSelectCampaign(event.target.value)}
                          >
                            <option value="">Selecione a campanha antes de criar...</option>
                            {eligibleCampaigns.map((campaign) => (
                              <option key={campaign.id} value={campaign.id}>
                                {campaign.nome}
                              </option>
                            ))}
                          </select>
                        </label>

                        {selectedCampaignId &&
                          campaignRulesState.campaignId === selectedCampaignId &&
                          campaignRulesState.status === "loading" && (
                            <span role="status" className="nordic-rules-status">
                              Carregando regras da campanha...
                            </span>
                          )}

                        {selectedCampaignId &&
                          campaignRulesState.campaignId === selectedCampaignId &&
                          campaignRulesState.status === "error" && (
                            <span className="dashboard-status" role="alert">
                              {campaignRulesState.message}{" "}
                              <button
                                type="button"
                                className="btn-ghost"
                                onClick={onRetryCampaignRules}
                              >
                                Tentar carregar novamente
                              </button>
                            </span>
                          )}

                        <div className="nordic-camp-chips">
                          {eligibleCampaigns.map((camp) => {
                            const isSelected = selectedCampaignId === camp.id;
                            return (
                              <button
                                key={camp.id}
                                type="button"
                                className={`nordic-camp-chip${isSelected ? " is-selected" : ""}`}
                                onClick={() => onSelectCampaign(camp.id)}
                              >
                                <div className="nordic-camp-chip-title">
                                  <strong>{camp.nome}</strong>
                                  <span className="nordic-camp-chip-tag">
                                    {camp.sistema || "Elementum"}
                                  </span>
                                </div>
                                {camp.descricao && <p>{camp.descricao}</p>}
                                <small>Ouro inicial: {camp.ouro_inicial ?? 0} PO</small>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="nordic-empty-campaign-alert" role="alert">
                        <p>
                          Você ainda não participa de nenhuma campanha ativa. Digite o código de convite acima para ingressar na mesa do seu Mestre.
                        </p>
                        <Link to="/campanhas" className="btn-ghost">
                          Ver minhas campanhas
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* Campos de Identidade Básica */}
                  <div className="nordic-form-fields">
                    <label className="field field-wide" htmlFor="nome-personagem">
                      <span className="nordic-field-label">Nome do personagem</span>
                      <input
                        id="nome-personagem"
                        className="nordic-input-highlight"
                        placeholder="Ex.: Ragnar Lodbrok, Freydis, Sor Vaelen..."
                        {...textProps("nome")}
                      />
                    </label>

                    <div className="nordic-duo-fields">
                      {/* Raça */}
                      <div
                        className="field"
                        onMouseEnter={() => setHoveredRaceHint(true)}
                        onMouseLeave={() => setHoveredRaceHint(false)}
                      >
                        <label htmlFor="grimoire-raca-select">
                          <span className="nordic-field-label">Raça</span>
                        </label>
                        <select
                          id="grimoire-raca-select"
                          aria-label="Raça"
                          value={draft.raca}
                          onChange={(e) => updateDraft("raca", e.target.value)}
                        >
                          <option value="">Selecione...</option>
                          {RACAS.map((raca) => (
                            <option key={raca} value={raca}>
                              {raca}
                            </option>
                          ))}
                        </select>
                        {hoveredRaceHint && (
                          <div className="nordic-hover-hint" role="tooltip">
                            <strong>{draft.raca || "Linhagens"}:</strong> {raceBonusDescription}
                          </div>
                        )}
                      </div>

                      {/* Classe */}
                      <div
                        className="field"
                        onMouseEnter={() => setHoveredClassHint(true)}
                        onMouseLeave={() => setHoveredClassHint(false)}
                      >
                        <label htmlFor="grimoire-classe-select">
                          <span className="nordic-field-label">Classe</span>
                        </label>
                        <select
                          id="grimoire-classe-select"
                          aria-label="Classe"
                          value={draft.classe}
                          onChange={(e) => onSelectClass(e.target.value)}
                        >
                          <option value="">
                            {!selectedCampaignId
                              ? "Vincule uma campanha primeiro..."
                              : campaignRulesState.status === "loading" &&
                                  classesParaCriacao.length === 0
                                ? "Carregando classes liberadas..."
                                : classesParaCriacao.length === 0
                                  ? "Nenhuma classe liberada pelo Mestre"
                                  : "Selecione..."}
                          </option>
                          {classesParaCriacao.map((classe) => (
                            <option key={classe.id} value={classe.nome}>
                              {classe.nome}
                            </option>
                          ))}
                        </select>
                        {hoveredClassHint && (
                          <div className="nordic-hover-hint" role="tooltip">
                            <strong>{draft.classe || "Vocação"}:</strong> {classBonusDescription}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="field field-wide">
                      <span className="nordic-field-label">Sobre a classe</span>
                      <ClassInfoBox
                        info={infoClasse}
                        mensagemVazia="Escolha uma classe para ver a descrição e os bônus."
                      />
                    </div>

                    <div className="nordic-duo-fields">
                      {/* Nível */}
                      <div className="field">
                        <label htmlFor="nivel-personagem">
                          <span className="nordic-field-label">Nível</span>
                        </label>
                        <div className="nordic-stepper-box">
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Diminuir nível"
                            onClick={() => updateDraft("nivel", Math.max(1, nivelNum - 1))}
                          >
                            −
                          </button>
                          <input
                            id="nivel-personagem"
                            aria-label="Nível"
                            type="number"
                            min={1}
                            max={20}
                            value={draft.nivel}
                            onChange={(event) =>
                              updateDraft("nivel", Number(event.target.value) || 1)
                            }
                          />
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Aumentar nível"
                            onClick={() => updateDraft("nivel", Math.min(20, nivelNum + 1))}
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Idade */}
                      <div className="field">
                        <label htmlFor="idade-personagem">
                          <span className="nordic-field-label">Idade</span>
                        </label>
                        <div className="nordic-stepper-box">
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Diminuir idade"
                            onClick={() => stepAge(-1)}
                          >
                            −
                          </button>
                          <input
                            id="idade-personagem"
                            aria-label="Idade"
                            placeholder="24 anos"
                            {...textProps("idade")}
                          />
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Aumentar idade"
                            onClick={() => stepAge(1)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="nordic-duo-fields">
                      <label className="field" htmlFor="origem-personagem">
                        <span className="nordic-field-label">Origem</span>
                        <input
                          id="origem-personagem"
                          placeholder="Reino, clã, guilda..."
                          {...textProps("origem")}
                        />
                      </label>

                      <label className="field" htmlFor="defeito-personagem">
                        <span className="nordic-field-label">Defeito</span>
                        <input
                          id="defeito-personagem"
                          placeholder="Fraqueza ou fardo..."
                          {...textProps("defeito")}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {/* COLUNA DIREITA: Retrato com Super Destaque & Crônica */}
                <div className="nordic-card">
                  <div className="nordic-card-header">
                    <span className="nordic-card-tag">Feições & Traços</span>
                    <h3>2. Retrato e Crônica</h3>
                    <p className="nordic-card-hint">
                      Defina a aparência visual do herói e registre as marcas da sua história.
                    </p>
                  </div>

                  {/* Retrato Destaque Heroico Refinado */}
                  <div className="field field-wide">
                    <span className="nordic-field-label">Foto do personagem (opcional)</span>
                    <label
                      className={`nordic-portrait-uploader${
                        isDraggingToken ? " is-dragging" : ""
                      }`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingToken(true);
                      }}
                      onDragLeave={() => setIsDraggingToken(false)}
                      onDrop={handleTokenDrop}
                    >
                      <div className="nordic-portrait-frame">
                        {portraitPreview ? (
                          <img
                            className="creator-photo-preview nordic-portrait-img"
                            src={portraitPreview}
                            alt="Prévia da foto"
                          />
                        ) : (
                          <div className="nordic-portrait-empty" aria-hidden="true">
                            <span className="nordic-portrait-rune">ᚠ</span>
                            <small>Sem Retrato</small>
                          </div>
                        )}
                      </div>

                      <div className="nordic-portrait-info">
                        <strong>Retrato ou Token do Personagem</strong>
                        <p>
                          Arraste uma imagem diretamente para a moldura ou clique para carregar do seu dispositivo.
                        </p>
                        <span className="nordic-upload-badge" aria-hidden="true">
                          ✦ Escolher Imagem
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="grimoire-file-input-sr"
                          onChange={onPortraitChange}
                        />
                      </div>
                    </label>
                  </div>

                  <div className="nordic-notes-block">
                    <label className="field field-wide" htmlFor="qualidades-personagem">
                      <span className="nordic-field-label">Qualidades</span>
                      <textarea
                        id="qualidades-personagem"
                        className="nordic-textarea"
                        rows={2}
                        placeholder="Leal, vigilante, estrategista, juramentado..."
                        {...textProps("qualidades")}
                      />
                    </label>

                    <label className="field field-wide" htmlFor="aparencia-personagem">
                      <span className="nordic-field-label">Aparência</span>
                      <textarea
                        id="aparencia-personagem"
                        className="nordic-textarea"
                        rows={3}
                        placeholder="Olhos penetrantes, cicatriz de batalha, cota de malha gasta..."
                        {...textProps("aparencia")}
                      />
                    </label>

                    <label className="field field-wide" htmlFor="historia-personagem">
                      <span className="nordic-field-label">História do personagem</span>
                      <textarea
                        id="historia-personagem"
                        className="nordic-textarea nordic-textarea--tall"
                        rows={4}
                        placeholder="Descreva a jornada e as origens que o trouxeram até aqui..."
                        {...textProps("historia")}
                      />
                    </label>
                  </div>

                  {currentSection !== "all" && (
                    <div className="nordic-panel-footer">
                      <button
                        type="button"
                        className="btn-ghost nordic-sec-btn"
                        onClick={handleRequestClose}
                        disabled={saving}
                      >
                        ✕ Fechar
                      </button>
                      <button
                        type="button"
                        className="btn-primary nordic-action-btn"
                        aria-label="Desenrolar Seção II: Atributos & Vitalidade"
                        disabled={creatorCodeBusy}
                        onClick={() => void goToSection(2)}
                      >
                        {creatorCodeBusy
                          ? "Validando..."
                          : "Avançar: Atributos & Vitalidade ➔"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* ETAPA 2: ATRIBUTOS & VITALIDADE */}
            <section
              className={`nordic-step-panel grimoire-spread${
                isSectionVisible(2) ? " is-visible grimoire-spread--active" : " is-hidden grimoire-spread--hidden"
              }`}
              data-page="2"
            >
              <div className="nordic-columns-grid">
                {/* COLUNA ESQUERDA: Atributos Primários */}
                <div className="nordic-card">
                  <div className="nordic-card-header">
                    <span className="nordic-card-tag">Forja da Linhagem</span>
                    <h3>3. Atributos Primários</h3>
                    <p className="nordic-card-hint">
                      Distribua os pilares físicos e mentais. O engaste de bronze destaca o bônus ou penalidade no teste.
                    </p>
                  </div>

                  <div className="nordic-attributes-grid">
                    {ATTRIBUTE_CONFIG.map(({ key, label, abbr }) => {
                      const baseVal = Number(draft[key]) || 10;
                      const finalVal = liveCharacterStats.attributesFinal[key];
                      const bonusVal = liveCharacterStats.attributeBonuses[key];
                      const modStr = formatarModificador(modificador(finalVal));

                      return (
                        <div key={key} className="nordic-attr-cell">
                          <div className="nordic-attr-badge">
                            <span className="nordic-attr-abbr">{abbr}</span>
                            <span className="nordic-attr-mod">{modStr}</span>
                          </div>

                          <div className="nordic-attr-body">
                            <label htmlFor={`attr-${key}`} className="nordic-attr-title">
                              <span>{label}</span>
                            </label>

                            <div className="nordic-stepper-box">
                              <button
                                type="button"
                                className="nordic-stepper-btn"
                                aria-label={`Diminuir ${label}`}
                                onClick={() =>
                                  updateAttribute(key, Math.max(1, baseVal - 1))
                                }
                              >
                                −
                              </button>
                              <input
                                id={`attr-${key}`}
                                aria-label={label}
                                type="number"
                                min={1}
                                max={20}
                                value={draft[key]}
                                onChange={(event) =>
                                  updateAttribute(key, Number(event.target.value) || 1)
                                }
                              />
                              <button
                                type="button"
                                className="nordic-stepper-btn"
                                aria-label={`Aumentar ${label}`}
                                onClick={() =>
                                  updateAttribute(key, Math.min(20, baseVal + 1))
                                }
                              >
                                +
                              </button>
                            </div>

                            <small className="nordic-attr-meta">
                              Total: <strong>{finalVal}</strong>
                              {bonusVal !== 0
                                ? ` (${bonusVal > 0 ? "+" : ""}${bonusVal} bônus)`
                                : ""}
                            </small>
                          </div>
                        </div>
                      );
                    })}

                    {/* Sabedoria */}
                    <div className="nordic-attr-cell">
                      <div className="nordic-attr-badge">
                        <span className="nordic-attr-abbr">SAB</span>
                        <span className="nordic-attr-mod">
                          {formatarModificador(modificador(sabedoriaLocal))}
                        </span>
                      </div>

                      <div className="nordic-attr-body">
                        <label htmlFor="attr-sabedoria" className="nordic-attr-title">
                          <span>Sabedoria</span>
                        </label>

                        <div className="nordic-stepper-box">
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Diminuir Sabedoria"
                            onClick={() =>
                              setSabedoriaLocal((val) => Math.max(1, val - 1))
                            }
                          >
                            −
                          </button>
                          <input
                            id="attr-sabedoria"
                            aria-label="Sabedoria"
                            type="number"
                            min={1}
                            max={20}
                            value={sabedoriaLocal}
                            onChange={(event) =>
                              setSabedoriaLocal(
                                Math.max(1, Math.min(20, Number(event.target.value) || 10)),
                              )
                            }
                          />
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Aumentar Sabedoria"
                            onClick={() =>
                              setSabedoriaLocal((val) => Math.min(20, val + 1))
                            }
                          >
                            +
                          </button>
                        </div>

                        <small className="nordic-attr-meta">
                          Total: <strong>{sabedoriaLocal}</strong> · Percepção e Espírito
                        </small>
                      </div>
                    </div>
                  </div>
                </div>

                {/* COLUNA DIREITA: Vitalidade e Mana */}
                <div className="nordic-card">
                  <div className="nordic-card-header">
                    <span className="nordic-card-tag">Reservas de Batalha</span>
                    <h3>4. Vitalidade e Mana</h3>
                    <p className="nordic-card-hint">
                      Valores padrão de 200 PV / 200 PM ajustados pela classe. Você pode personalizá-los livremente.
                    </p>
                  </div>

                  <div className="nordic-vitals-stack">
                    {/* CARD PV */}
                    <div className="creator-vital-card creator-vital-card--hp nordic-vital-card">
                      <div className="creator-vital-header">
                        <span className="nordic-vital-title">Pontos de Vida (PV Máximo)</span>
                        <div className="nordic-stepper-box">
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Reduzir PV em 10"
                            onClick={() =>
                              setCustomHpMax(Math.max(1, currentHpValue - 10))
                            }
                          >
                            −10
                          </button>
                          <input
                            id="hp-max-input"
                            type="number"
                            className="creator-vital-input"
                            min={1}
                            max={9999}
                            value={currentHpValue}
                            aria-label="Pontos de Vida (PV Máximo)"
                            onChange={(e) => {
                              const val = e.target.value;
                              setCustomHpMax(
                                val === "" ? null : Math.max(1, Number(val)),
                              );
                            }}
                          />
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Aumentar PV em 10"
                            onClick={() =>
                              setCustomHpMax(Math.min(9999, currentHpValue + 10))
                            }
                          >
                            +10
                          </button>
                        </div>
                      </div>

                      <div className="nordic-meter-track" aria-hidden="true">
                        <div
                          className="nordic-meter-bar nordic-meter-bar--hp"
                          style={{ width: `${hpBarPercent}%` }}
                        />
                        <span className="nordic-meter-label">
                          {currentHpValue} / {currentHpValue} PV
                        </span>
                      </div>

                      <p className="creator-vital-breakdown">
                        Base: 200 PV{" "}
                        {classHpBonus !== 0
                          ? `· Ajuste da Classe: ${classHpBonus > 0 ? `+${classHpBonus}` : classHpBonus}`
                          : "· Sem bônus de classe"}
                      </p>
                    </div>

                    {/* CARD PM */}
                    <div className="creator-vital-card creator-vital-card--mp nordic-vital-card">
                      <div className="creator-vital-header">
                        <span className="nordic-vital-title">Pontos de Mana (PM Máximo)</span>
                        <div className="nordic-stepper-box">
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Reduzir PM em 10"
                            onClick={() =>
                              setCustomMpMax(Math.max(0, currentMpValue - 10))
                            }
                          >
                            −10
                          </button>
                          <input
                            id="mp-max-input"
                            type="number"
                            className="creator-vital-input"
                            min={0}
                            max={9999}
                            value={currentMpValue}
                            aria-label="Pontos de Mana (PM Máximo)"
                            onChange={(e) => {
                              const val = e.target.value;
                              setCustomMpMax(
                                val === "" ? null : Math.max(0, Number(val)),
                              );
                            }}
                          />
                          <button
                            type="button"
                            className="nordic-stepper-btn"
                            aria-label="Aumentar PM em 10"
                            onClick={() =>
                              setCustomMpMax(Math.min(9999, currentMpValue + 10))
                            }
                          >
                            +10
                          </button>
                        </div>
                      </div>

                      <div className="nordic-meter-track" aria-hidden="true">
                        <div
                          className="nordic-meter-bar nordic-meter-bar--mp"
                          style={{ width: `${mpBarPercent}%` }}
                        />
                        <span className="nordic-meter-label">
                          {currentMpValue} / {currentMpValue} PM
                        </span>
                      </div>

                      <p className="creator-vital-breakdown">
                        Base: 200 PM{" "}
                        {classMpBonus !== 0
                          ? `· Ajuste da Classe: ${classMpBonus > 0 ? `+${classMpBonus}` : classMpBonus}`
                          : "· Sem bônus de classe"}
                      </p>
                    </div>
                  </div>

                  {currentSection !== "all" && (
                    <div className="nordic-panel-footer">
                      <button
                        type="button"
                        className="btn-ghost nordic-sec-btn"
                        onClick={() => void goToSection(1)}
                      >
                        ⬅ Etapa Anterior
                      </button>
                      <button
                        type="button"
                        className="btn-primary nordic-action-btn"
                        aria-label="Desenrolar Seção III: Perícias & Selo"
                        onClick={() => void goToSection(3)}
                      >
                        Avançar: Perícias & Selo ➔
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* ETAPA 3: PERÍCIAS, HABILIDADES & REVISÃO */}
            <section
              className={`nordic-step-panel grimoire-spread${
                isSectionVisible(3) ? " is-visible grimoire-spread--active" : " is-hidden grimoire-spread--hidden"
              }`}
              data-page="3"
            >
              <div className="nordic-columns-grid">
                {/* COLUNA ESQUERDA: Perícias */}
                <div className="nordic-card">
                  <div className="nordic-card-header">
                    <span className="nordic-card-tag">Treinamento & Proficiências</span>
                    <h3>5. Perícias</h3>
                    <p className="creator-skill-hint">
                      Marque as perícias treinadas (+{bonusProficiencia(nivelNum)} de bônus no nível {nivelNum}):
                    </p>
                  </div>

                  <div className="creator-skill-grid nordic-skills-grid">
                    {skillsDraft.map((skill) => (
                      <label
                        className={`creator-skill-option nordic-skill-card${
                          skill.treinada ? " creator-skill-option--on is-trained" : ""
                        }`}
                        key={skill.id}
                        title={skill.descricao || undefined}
                      >
                        <input
                          type="checkbox"
                          checked={skill.treinada}
                          onChange={() => onToggleSkill(skill.id)}
                        />
                        <span className="nordic-checkbox-box" aria-hidden="true">
                          {skill.treinada ? "✓" : ""}
                        </span>

                        <span className="creator-skill-text">
                          <span className="creator-skill-name">{skill.nome}</span>
                          <small>{rotuloAtributo(String(skill.atributo))}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* COLUNA DIREITA: Habilidades de Classe, Resumo do Juramento e Selo */}
                <div className="nordic-card">
                  <div className="nordic-card-header">
                    <span className="nordic-card-tag">Vocação & Consagração</span>
                    <h3>6. Habilidades & Selo de Criação</h3>
                    <p className="nordic-card-hint">
                      Habilidades desbloqueadas pela classe e conferência dos dados finais.
                    </p>
                  </div>

                  {classRevalidationNotice && (
                    <p className="creator-revalidation-alert" role="status">
                      {classRevalidationNotice}
                    </p>
                  )}

                  <div className="nordic-abilities-area">
                    {infoClasse?.habilidadesIniciais &&
                    infoClasse.habilidadesIniciais.length > 0 ? (
                      <>
                        <p className="creator-skill-hint">
                          Escolha as habilidades iniciais para seu personagem (Nível 1):
                        </p>
                        <div className="creator-ability-grid">
                          {infoClasse.habilidadesIniciais.map((hab) => {
                            const isSelected = selectedAbilities.includes(hab.nome);
                            return (
                              <label
                                key={hab.nome}
                                className={`creator-skill-option nordic-ability-card${
                                  isSelected ? " creator-skill-option--on is-selected" : ""
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => onToggleAbility(hab.nome)}
                                />
                                <span className="nordic-checkbox-box" aria-hidden="true">
                                  {isSelected ? "✓" : ""}
                                </span>
                                <span className="creator-skill-text">
                                  <span className="creator-skill-name">{hab.nome}</span>
                                  {hab.descricao && <small>{hab.descricao}</small>}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </>
                    ) : (
                      <p className="creator-skill-hint">
                        {draft.classe
                          ? "Esta classe não possui habilidades iniciais de nível 1 cadastradas no catálogo."
                          : "Escolha uma classe para visualizar as habilidades iniciais disponíveis."}
                      </p>
                    )}

                    {infoClasse?.desbloqueiosFuturos &&
                      infoClasse.desbloqueiosFuturos.length > 0 && (
                        <div className="creator-future-abilities nordic-future-block">
                          <h5>Desbloqueios futuros da classe</h5>
                          <ul>
                            {infoClasse.desbloqueiosFuturos.map((hab) => (
                              <li key={hab.nome}>
                                <strong>{hab.nome}</strong> (Nível {hab.nivel})
                                {hab.descricao && <span> — {hab.descricao}</span>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                  </div>

                  {/* Revisão do Juramento */}
                  <div className="creator-panel creator-review-panel nordic-review-box">
                    <h4>Resumo do Juramento</h4>
                    <div className="creator-review-grid nordic-review-grid">
                      <div>
                        <strong>Campanha:</strong>{" "}
                        {selectedCampaignObj?.nome || (
                          <span style={{ color: "#e58282" }}>Nenhuma selecionada</span>
                        )}
                      </div>
                      <div>
                        <strong>Personagem:</strong> {draft.nome || "Novo personagem"} (Nível {nivelNum})
                      </div>
                      <div>
                        <strong>Raça e Classe:</strong> {draft.raca || "Humano"} · {draft.classe || "Aventureiro"}
                      </div>
                      <div>
                        <strong>Recursos Iniciais:</strong> {currentHpValue} PV · {currentMpValue} PM · {selectedCampaignObj?.ouro_inicial ?? 0} PO
                      </div>
                      <div>
                        <strong>Perícias Treinadas ({skillsDraft.filter((s) => s.treinada).length}):</strong>{" "}
                        {skillsDraft
                          .filter((s) => s.treinada)
                          .map((s) => s.nome)
                          .join(", ") || "Nenhuma"}
                      </div>
                      <div>
                        <strong>Habilidades ({selectedAbilities.length}):</strong>{" "}
                        {selectedAbilities.join(", ") || "Nenhuma"}
                      </div>
                    </div>
                  </div>

                  {/* Ações Finais */}
                  <div className="nordic-panel-footer nordic-panel-footer--final">
                    <div className="nordic-footer-left">
                      {currentSection !== "all" && (
                        <button
                          type="button"
                          className="btn-ghost nordic-sec-btn"
                          onClick={() => void goToSection(2)}
                          disabled={saving}
                        >
                          ⬅ Etapa Anterior
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-ghost nordic-sec-btn"
                        onClick={handleRequestClose}
                        disabled={saving}
                      >
                        ✕ Cancelar
                      </button>
                    </div>

                    <button
                      type="submit"
                      className="btn-primary nordic-submit-btn"
                      aria-label={submitButtonLabel}
                      disabled={saving || !selectedCampaignId || !campaignRulesReady}
                    >
                      <span className="nordic-submit-icon" aria-hidden="true">
                        ᛉ
                      </span>
                      <span className="nordic-submit-text">{submitButtonLabel}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </form>
      </motion.div>
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(modalContent, document.body)
    : modalContent;
}
