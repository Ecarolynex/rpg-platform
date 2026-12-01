import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { CREDIT_HEROES } from "./creditsData";
import "./Credits.css";

const TOTAL_HEROES = CREDIT_HEROES.length;
const STEP_ANGLE = 360 / TOTAL_HEROES;

function normalizeIndex(step: number): number {
  return ((step % TOTAL_HEROES) + TOTAL_HEROES) % TOTAL_HEROES;
}

export default function Credits() {
  const [rotationStep, setRotationStep] = useState(0);
  const [dragAngle, setDragAngle] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [pulseCount, setPulseCount] = useState(0);

  const dragStartX = useRef<number | null>(null);
  const movedDuringPointer = useRef(false);

  const activeIndex = normalizeIndex(rotationStep);
  const activeHero = CREDIT_HEROES[activeIndex];
  const turntableAngle = -rotationStep * STEP_ANGLE + dragAngle;

  const rotateBy = useCallback((delta: number) => {
    setRotationStep((prev) => prev + delta);
  }, []);

  const goToIndex = useCallback(
    (targetIndex: number) => {
      const current = normalizeIndex(rotationStep);
      if (current === targetIndex) {
        setPulseCount((c) => c + 1);
        return;
      }

      let diff = targetIndex - current;
      if (diff > TOTAL_HEROES / 2) diff -= TOTAL_HEROES;
      if (diff < -TOTAL_HEROES / 2) diff += TOTAL_HEROES;
      setRotationStep((prev) => prev + diff);
    },
    [rotationStep],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        rotateBy(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        rotateBy(1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rotateBy]);

  const handleStagePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    dragStartX.current = event.clientX;
    movedDuringPointer.current = false;
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const normX = (event.clientX - rect.left) / rect.width - 0.5;
    const normY = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Number((normX * 4.5).toFixed(2)),
      y: Number((-normY * 3).toFixed(2)),
    });

    if (dragStartX.current === null) return;
    const deltaX = event.clientX - dragStartX.current;
    if (Math.abs(deltaX) > 6) {
      movedDuringPointer.current = true;
    }
    setDragAngle(deltaX * 0.28);
  };

  const finishDrag = () => {
    if (dragStartX.current === null) return;
    const threshold = 18;
    if (dragAngle <= -threshold) {
      rotateBy(1);
    } else if (dragAngle >= threshold) {
      rotateBy(-1);
    }
    dragStartX.current = null;
    setDragAngle(0);
    setIsDragging(false);
  };

  const handleStagePointerLeave = () => {
    setTilt({ x: 0, y: 0 });
    if (isDragging) finishDrag();
  };

  return (
    <section className="credits-page" aria-label="Créditos do RPG Platform">
      <div className="credits-backdrop" aria-hidden="true">
        <div className="credits-backdrop-vignette" />
        <div className="credits-backdrop-arch" />
        <div className="credits-backdrop-spotlight" />
        <div className="credits-backdrop-embers" />
      </div>

      <header className="credits-header">
        <span className="credits-eyebrow">Salão dos Fundadores</span>
        <h1 className="credits-heading">Guardiões da Forja</h1>
      </header>

      <div className="credits-stage-wrap">
        <button
          type="button"
          className="credits-nav-btn credits-nav-btn--prev"
          aria-label="Personagem anterior"
          onClick={() => rotateBy(-1)}
        >
          <IconChevronLeft size={26} stroke={1.8} aria-hidden="true" />
        </button>

        <div
          className={isDragging ? "credits-stage is-dragging" : "credits-stage"}
          style={
            {
              "--turntable-angle": turntableAngle,
              "--tilt-x": `${tilt.x}deg`,
              "--tilt-y": `${tilt.y}deg`,
            } as CSSProperties
          }
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onPointerLeave={handleStagePointerLeave}
        >
          <div className="credits-turntable" aria-live="polite">
            {CREDIT_HEROES.map((hero, index) => {
              const slotAngle = index * STEP_ANGLE;
              const isActive = index === activeIndex;
              const relativePos = normalizeIndex(index - activeIndex);
              const depthClass =
                relativePos === 0
                  ? "is-front"
                  : relativePos === 1
                    ? "is-right"
                    : relativePos === TOTAL_HEROES - 1
                      ? "is-left"
                      : "is-back";

              return (
                <article
                  key={hero.id}
                  className={`credits-hero-slot ${depthClass}`}
                  style={{ "--slot-angle": slotAngle } as CSSProperties}
                  aria-hidden={!isActive}
                  onClick={() => {
                    if (movedDuringPointer.current) return;
                    goToIndex(index);
                  }}
                >
                  <div className="credits-hero-figure">
                    <div className="credits-hero-aura" aria-hidden="true" />
                    <div className="credits-hero-feet-shadow" aria-hidden="true" />
                    <img
                      src={hero.image}
                      alt={hero.imageAlt}
                      className="credits-hero-img"
                      draggable={false}
                    />
                  </div>
                </article>
              );
            })}
          </div>

          <div
            key={pulseCount}
            className={pulseCount > 0 ? "credits-pedestal is-pulsing" : "credits-pedestal"}
            aria-hidden="true"
          >
            <div className="credits-pedestal-disc">
              <div className="credits-pedestal-runes" />
              <div className="credits-pedestal-center-ring" />
              <div className="credits-pedestal-inner" />
            </div>
            <div className="credits-pedestal-rim" />
            <div className="credits-pedestal-shadow" />
          </div>
        </div>

        <button
          type="button"
          className="credits-nav-btn credits-nav-btn--next"
          aria-label="Próximo personagem"
          onClick={() => rotateBy(1)}
        >
          <IconChevronRight size={26} stroke={1.8} aria-hidden="true" />
        </button>
      </div>

      <p className="credits-hint">Arraste a plataforma, clique nos heróis ou use as setas</p>

      <div className="credits-nameplate" role="region" aria-label="Personagem em destaque">
        <div className="credits-nameplate-ornament" aria-hidden="true">
          <span className="credits-ornament-line" />
          <span className="credits-ornament-gem" />
          <span className="credits-ornament-line" />
        </div>

        <h2 key={activeHero.id} className="credits-hero-name">
          {activeHero.name}
        </h2>
        <p className="credits-hero-role">{activeHero.role}</p>
        <p className="credits-hero-title">{activeHero.title}</p>

        <div className="credits-selector" role="tablist" aria-label="Selecionar personagem">
          {CREDIT_HEROES.map((hero, index) => {
            const selected = index === activeIndex;
            return (
              <button
                key={hero.id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-label={`Selecionar ${hero.name}`}
                className={selected ? "credits-dot is-selected" : "credits-dot"}
                onClick={() => goToIndex(index)}
              >
                <span className="credits-dot-label">{hero.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <footer
        className="credits-footer"
        aria-label="RPG Platform — Idealizado e desenvolvido por Ellen Carolyne"
      >
        <span className="credits-footer-brand">RPG PLATFORM</span>
        <span className="credits-footer-author">by Ellen Carolyne</span>
      </footer>
    </section>
  );
}
