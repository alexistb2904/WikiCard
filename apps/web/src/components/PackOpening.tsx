import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, PackageOpen, Zap, X } from "lucide-react";
import {
  advanceOpening,
  beginOpening,
  completeGathering,
  initialOpeningState,
  revealClass,
  type OpeningState,
} from "../lib/opening-flow";
import type { PackOpening as PackOpeningData, Rarity } from "../lib/types";
import { playCardReveal, playTone } from "../stores/audio";
import { PackVisual } from "./PackVisual";
import { WikiCard } from "./WikiCard";
import { Button } from "./ui";

const labels: Record<Rarity, string> = {
  BASIC: "Basique",
  COMMON: "Commune",
  ULTRA_COMMON: "Ultra commune",
  RARE: "Rare",
  ULTRA_RARE: "Ultra rare",
  LEGENDARY: "Légendaire",
  MYTHIC: "Mythique",
};

function effectiveImage(opening: PackOpeningData | null, index: number) {
  const definition = opening?.cards[index]?.definition;
  return definition ? definition.imageOverrideUrl ?? definition.article.imageUrl : null;
}

export function PackOpening({ opening, onClose, onContinue, canContinue, continuePending, continueError }: {
  opening: PackOpeningData | null;
  onClose(): void;
  onContinue(): void;
  canContinue: boolean;
  continuePending: boolean;
  continueError?: string | undefined;
}) {
  const [flow, setFlow] = useState<OpeningState>(() => initialOpeningState());
  const [transitioning, setTransitioning] = useState(false);
  const [tearFlash, setTearFlash] = useState(false);
  const [quickMode, setQuickMode] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const gatherTimer = useRef<number | null>(null);
  const quickTimer = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();
  const cards = opening?.cards ?? [];
  const current = flow.index >= 0 ? cards[flow.index] : undefined;
  const rarity = current?.definition.rarity ?? opening?.bestRarity ?? "BASIC";
  const reveal = revealClass(rarity);
  const revealedCount = flow.index >= 0 ? flow.index + 1 : 0;
  const remaining = Math.max(0, cards.length - revealedCount);

  function clearGatherTimer() {
    if (gatherTimer.current === null) return;
    window.clearTimeout(gatherTimer.current);
    gatherTimer.current = null;
  }

  function clearQuickTimer() {
    if (quickTimer.current === null) return;
    window.clearTimeout(quickTimer.current);
    quickTimer.current = null;
  }

  useEffect(() => {
    if (!opening) return;
    clearGatherTimer();
    clearQuickTimer();
    setFlow(initialOpeningState());
    setTransitioning(false);
    setTearFlash(false);
    return () => {
      clearGatherTimer();
      clearQuickTimer();
    };
  }, [opening?.id]);

  useEffect(() => {
    if (!opening) return;
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      const primary = stageRef.current?.querySelector<HTMLElement>('[data-opening-primary="true"]:not([disabled])');
      const fallback = stageRef.current?.querySelector<HTMLElement>("button:not([disabled])");
      (primary ?? fallback)?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = prior;
    };
  }, [opening]);

  useEffect(() => {
    if (!opening) return;
    opening.cards.forEach((_card, index) => {
      const source = effectiveImage(opening, index);
      if (!source) return;
      const image = new Image();
      image.decoding = "async";
      image.src = source;
    });
  }, [opening?.id]);

  function finish(playSound = true) {
    clearGatherTimer();
    setTransitioning(false);
    setFlow({ phase: "summary", index: Math.max(flow.index, cards.length - 1), gathering: false });
    if (playSound) playTone("complete");
  }

  function closeOpening() {
    clearGatherTimer();
    clearQuickTimer();
    setQuickMode(false);
    onClose();
  }

  function stopQuickAndFinish() {
    clearQuickTimer();
    setQuickMode(false);
    finish();
  }

  function tear() {
    if (transitioning || flow.phase !== "sealed") return;
    const first = cards[0];
    if (!first) {
      setFlow(beginOpening(0));
      return;
    }
    playTone("packTear");
    playCardReveal(first.definition.rarity, true);
    setTearFlash(true);
    setTransitioning(!reduceMotion);
    setFlow(beginOpening(cards.length));
    if (reduceMotion && cards.length === 1) {
      gatherTimer.current = window.setTimeout(() => {
        gatherTimer.current = null;
        setFlow((state) => completeGathering(state));
        playTone("complete");
      }, quickMode ? 40 : 100);
    }
  }

  function draw() {
    if (transitioning || flow.phase !== "revealing" || flow.gathering) return;
    const next = advanceOpening(flow, cards.length);
    if (next === flow || next.index === flow.index) return;
    const nextCard = cards[next.index];
    if (!nextCard) return;
    clearGatherTimer();
    playCardReveal(nextCard.definition.rarity);
    setTransitioning(!reduceMotion);
    setFlow(next);
    if (reduceMotion && next.gathering) {
      gatherTimer.current = window.setTimeout(() => {
        gatherTimer.current = null;
        setFlow((state) => completeGathering(state));
        playTone("complete");
      }, quickMode ? 40 : 100);
    }
  }

  function revealFinished() {
    setTransitioning(false);
    if (tearFlash) setTearFlash(false);
    if (!flow.gathering || gatherTimer.current !== null) return;
    gatherTimer.current = window.setTimeout(() => {
      gatherTimer.current = null;
      setFlow((state) => completeGathering(state));
      playTone("complete");
    }, reduceMotion ? (quickMode ? 40 : 100) : quickMode ? 110 : 720);
  }

  useEffect(() => {
    clearQuickTimer();
    if (!quickMode || !opening) return clearQuickTimer;

    if (continueError) {
      setQuickMode(false);
      return clearQuickTimer;
    }

    if (flow.phase === "summary") {
      if (continuePending) return clearQuickTimer;
      if (!canContinue) {
        setQuickMode(false);
        return clearQuickTimer;
      }
      quickTimer.current = window.setTimeout(() => {
        quickTimer.current = null;
        onContinue();
      }, reduceMotion ? 40 : 180);
      return clearQuickTimer;
    }

    if (transitioning || flow.gathering) return clearQuickTimer;

    quickTimer.current = window.setTimeout(() => {
      quickTimer.current = null;
      if (flow.phase === "sealed") tear();
      else if (flow.phase === "revealing") draw();
    }, reduceMotion ? 20 : flow.phase === "sealed" ? 110 : 70);

    return clearQuickTimer;
  }, [quickMode, opening?.id, flow.phase, flow.index, flow.gathering, transitioning, canContinue, continuePending, continueError]);

  useEffect(() => {
    if (!opening) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        const focusable = Array.from(stageRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? []);
        if (focusable.length) {
          const first = focusable[0]!;
          const last = focusable[focusable.length - 1]!;
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        flow.phase === "summary" ? closeOpening() : quickMode ? stopQuickAndFinish() : finish();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opening, flow, onClose, quickMode]);

  if (!opening) return null;

  const packAction = flow.phase === "sealed" ? "DÉCHIRER" : flow.gathering ? "ASSEMBLAGE" : remaining > 0 ? "SUIVANTE" : "VIDE";
  const sharedLastId = cards.length ? `pack-final-${opening.id}-${cards[cards.length - 1]!.id}` : undefined;

  const stage = <LayoutGroup id={`opening-${opening.id}`}><motion.div
    ref={stageRef}
    tabIndex={-1}
    className={`pack-stage phase-${flow.phase} rarity-${rarity.toLowerCase().replaceAll("_", "-")} reveal-${reveal} ${quickMode ? "quick-opening" : ""}`}
    role="dialog"
    aria-modal="true"
    aria-label="Ouverture du pack"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: reduceMotion ? 0 : quickMode ? .08 : .16 }}
  >
    <div className="opening-stage-lines" aria-hidden="true"><span/><span/><span/></div>
    <div className="opening-topline">
      <span>WIKICARD <i/> DROP {opening.id.slice(0, 6).toUpperCase()}</span>
      <span>{quickMode ? "OUVERTURE RAPIDE" : flow.phase === "summary" ? "PACK COMPLET" : `${revealedCount} / ${cards.length}`}</span>
    </div>
    <button
      className="pack-close"
      type="button"
      onClick={flow.phase === "summary" ? closeOpening : quickMode ? stopQuickAndFinish : () => finish()}
      aria-label={flow.phase === "summary" ? "Fermer" : quickMode ? "Arrêter l’ouverture rapide et voir le tirage" : "Voir toutes les cartes"}
    ><X size={20}/></button>

    {flow.phase !== "summary" && <motion.button
      className={`pack-visual-button opening-physical-pack ${flow.phase === "sealed" ? "is-sealed" : "is-open"}`}
      type="button"
      data-opening-primary="true"
      onClick={flow.phase === "sealed" ? tear : draw}
      disabled={transitioning || flow.gathering || (flow.phase === "revealing" && remaining === 0)}
      aria-label={flow.phase === "sealed" ? "Déchirer le paquet" : flow.gathering ? "Assemblage du tirage" : remaining ? `Révéler la carte ${revealedCount + 1}` : "Paquet vide"}
      animate={flow.phase === "sealed"
        ? { x: 0, y: 0, rotate: -2, scale: 1, opacity: 1 }
        : { x: reduceMotion ? 0 : "var(--open-pack-x)", y: reduceMotion ? 0 : 38, rotate: -7, scale: .61, opacity: flow.gathering ? .2 : 1 }}
      transition={reduceMotion ? { duration: 0 } : quickMode ? { type: "spring", stiffness: 650, damping: 39, mass: .42 } : { type: "spring", stiffness: 330, damping: 31, mass: .72 }}
    >
      <PackVisual cards={flow.phase === "sealed" ? cards.length : remaining} action={packAction} compact={flow.phase === "revealing"} torn={flow.phase === "revealing"} {...(flow.phase === "sealed" ? { layoutId: "active-pack" } : {})}/>
    </motion.button>}

    {tearFlash && !reduceMotion && <motion.div className="tear-flare" aria-hidden="true" initial={{ opacity: 0, scaleX: .4 }} animate={{ opacity: [0, 1, 0], scaleX: [.4, 1, 1.25] }} transition={{ duration: quickMode ? .12 : .25 }} onAnimationComplete={() => setTearFlash(false)}><span/></motion.div>}

    {flow.phase === "sealed" && <motion.div className="opening-sealed-copy" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <span className="opening-kicker">WIKI DROP / {cards.length} CARTES</span>
      <h2>Déchirez.<br/>Découvrez.</h2>
      <p>Le contenu du pack est déjà scellé. Touchez le paquet pour révéler la première carte.</p>
    </motion.div>}

    {flow.phase === "revealing" && current && <div className={`opening-reveal-shell ${flow.gathering ? "is-gathering" : ""}`}>
      <motion.div
        className={`reveal-card-stage ${flow.gathering ? "is-final-card" : ""}`}
        key={current.id}
        {...(flow.gathering && sharedLastId ? { layoutId: sharedLastId } : {})}
        data-rarity={rarity}
        initial={reduceMotion ? false : { opacity: .98, x: -34, y: 10, rotateZ: -1.1, scale: .965, filter: "brightness(1.08)" }}
        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, x: 0, y: 0, rotateZ: 0, scale: 1, filter: "brightness(1)" }}
        transition={reduceMotion ? { duration: 0 } : { duration: quickMode ? .1 : reveal === "jackpot" ? .34 : reveal === "epic" ? .29 : .22, ease: [0.16, 1, 0.3, 1] }}
        onAnimationComplete={revealFinished}
      >
        <div className="reveal-card-meta">
          <span>{String(revealedCount).padStart(2, "0")} / {String(cards.length).padStart(2, "0")}</span>
          <strong>{labels[rarity]}</strong>
        </div>
        <div className="reveal-card-visual">
          {reveal !== "standard" && !reduceMotion && <>
            <div className={`reveal-card-aura aura-${reveal}`} aria-hidden="true"/>
            <div className={`rarity-field field-${reveal}`} aria-hidden="true">
              {Array.from({ length: quickMode ? (reveal === "jackpot" ? 12 : reveal === "epic" ? 8 : 5) : reveal === "jackpot" ? 30 : reveal === "epic" ? 18 : 10 }, (_, index) => <i key={index} style={{ "--i": index } as CSSProperties}/>)}
            </div>
          </>}
          <WikiCard card={current.definition}/>
        </div>
      </motion.div>

      <motion.div className="reveal-copy" key={`copy-${current.id}`} initial={reduceMotion ? false : { opacity: .72, x: 8 }} animate={{ opacity: flow.gathering ? .64 : 1, x: 0 }} transition={{ duration: reduceMotion ? 0 : quickMode ? .07 : .18 }}>
        <span className="opening-kicker">{reveal === "jackpot" ? "MYTHIC DROP" : reveal === "epic" ? "PREMIUM DROP" : reveal === "rare" ? "RARE DROP" : "ARTICLE ACQUIS"}</span>
        <h2>{current.definition.article.title}</h2>
        <div className="reveal-statline">
          <span><small>ATK</small><b>{current.definition.attack}</b></span>
          <span><small>DEF</small><b>{current.definition.defense}</b></span>
          <span><small>PWR</small><b>{current.definition.power}</b></span>
        </div>
        <div className="draw-pips" aria-label={`${revealedCount} cartes révélées sur ${cards.length}`}>{cards.map((entry, index) => <span key={entry.id} className={index < revealedCount ? "done" : ""}/>)}</div>
        <Button onClick={draw} disabled={transitioning || flow.gathering || remaining === 0}>{flow.gathering ? "TIRAGE COMPLET…" : remaining > 0 ? <>SUIVANTE <ArrowRight size={18}/></> : "PACK COMPLET"}</Button>
      </motion.div>
    </div>}

    {flow.phase === "summary" && <motion.div className="pack-summary pack-summary-cinematic" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduceMotion ? 0 : quickMode ? .08 : .2 }}>
      <motion.div className="pack-summary-heading" initial={reduceMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduceMotion ? 0 : quickMode ? .02 : .12 }}>
        <span className="opening-kicker">DROP COMPLET</span>
        <h2>Votre tirage</h2>
        <p>Meilleure rareté <strong>{labels[opening.bestRarity]}</strong></p>
      </motion.div>
      <div className="summary-grid pack-gather-grid">{cards.map((entry, index) => {
        const last = index === cards.length - 1;
        return <motion.div
          className={`gather-card ${last ? "is-last-shared" : ""}`}
          key={entry.id}
          {...(last && sharedLastId ? { layoutId: sharedLastId } : {})}
          initial={reduceMotion || last ? false : { opacity: 0, x: -24, y: 20, rotate: (index - 1.5) * -1.5, scale: .93 }}
          animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
          transition={last
            ? { layout: { type: "spring", stiffness: quickMode ? 520 : 260, damping: quickMode ? 36 : 27, mass: quickMode ? .46 : .72 } }
            : { type: "spring", stiffness: quickMode ? 520 : 300, damping: quickMode ? 34 : 26, delay: reduceMotion ? 0 : quickMode ? .01 + index * .012 : .04 + index * .055 }}
        ><WikiCard card={entry.definition} compact/></motion.div>;
      })}</div>
      <motion.div className="summary-actions" initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduceMotion ? 0 : quickMode ? .04 : .28 }}>
        <Button onClick={onContinue} disabled={!canContinue || quickMode}>{continuePending ? "PRÉPARATION…" : canContinue ? <>AUTRE PACK <PackageOpen size={18}/></> : "PLUS DE PACK"}</Button>
        <Button
          onClick={() => setQuickMode((active) => !active)}
          disabled={!quickMode && (!canContinue || continuePending)}
          aria-pressed={quickMode}
          title={quickMode ? "Arrêter après ce pack" : "Ouvrir automatiquement tous les packs restants"}
        >
          {quickMode ? <>ARRÊTER RAPIDE <X size={18}/></> : canContinue ? <>OUVERTURE RAPIDE <Zap size={18}/></> : "RAPIDE INDISPONIBLE"}
        </Button>
        <button className="summary-exit" onClick={closeOpening} type="button">Retour à l’accueil</button>
      </motion.div>
      {continueError && <span className="form-error" role="alert">{continueError}</span>}
    </motion.div>}
  </motion.div></LayoutGroup>;

  return createPortal(stage, document.body);
}
