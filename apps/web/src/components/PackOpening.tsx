import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, PackageOpen, X } from "lucide-react";
import {
  advanceOpening,
  beginOpening,
  completeGathering,
  initialOpeningState,
  revealClass,
  type OpeningState,
} from "../lib/opening-flow";
import type { PackOpening as PackOpeningData, Rarity } from "../lib/types";
import { playTone } from "../stores/audio";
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

function playCardTone(rarity: Rarity) {
  playTone(
    rarity === "MYTHIC"
      ? "mythic"
      : rarity === "LEGENDARY"
        ? "legendary"
        : ["RARE", "ULTRA_RARE"].includes(rarity)
          ? "rare"
          : "success",
  );
}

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
  const stageRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const cards = opening?.cards ?? [];
  const current = flow.index >= 0 ? cards[flow.index] : undefined;
  const rarity = current?.definition.rarity ?? opening?.bestRarity ?? "BASIC";
  const reveal = revealClass(rarity);
  const revealedCount = flow.index >= 0 ? flow.index + 1 : 0;
  const remaining = Math.max(0, cards.length - revealedCount);

  useEffect(() => {
    if (!opening) return;
    setFlow(initialOpeningState());
    setTransitioning(false);
    setTearFlash(false);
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
    if (!opening || flow.phase !== "revealing") return;
    const source = effectiveImage(opening, flow.index + 1);
    if (!source) return;
    const image = new Image();
    image.decoding = "async";
    image.src = source;
  }, [opening, flow.index, flow.phase]);

  function finish() {
    setTransitioning(false);
    setFlow({ phase: "summary", index: Math.max(flow.index, cards.length - 1), gathering: false });
    playTone("success");
  }

  function tear() {
    if (transitioning || flow.phase !== "sealed") return;
    const first = cards[0];
    if (!first) {
      setFlow(beginOpening(0));
      return;
    }
    playTone("open");
    playCardTone(first.definition.rarity);
    setTearFlash(true);
    setTransitioning(true);
    setFlow(beginOpening(cards.length));
  }

  function draw() {
    if (transitioning || flow.phase !== "revealing" || flow.gathering) return;
    const next = advanceOpening(flow, cards.length);
    if (next === flow || next.index === flow.index) return;
    const nextCard = cards[next.index];
    if (!nextCard) return;
    playCardTone(nextCard.definition.rarity);
    setTransitioning(true);
    setFlow(next);
  }

  function revealFinished() {
    if (!transitioning) return;
    setTransitioning(false);
    if (tearFlash) setTearFlash(false);
    if (flow.gathering) {
      setFlow((state) => completeGathering(state));
      playTone("success");
    }
  }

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
        flow.phase === "summary" ? onClose() : finish();
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opening, flow, transitioning, onClose]);

  if (!opening) return null;

  const packAction = flow.phase === "sealed" ? "DÉCHIRER" : remaining > 0 ? "SUIVANTE" : "VIDE";

  return <motion.div
    ref={stageRef}
    tabIndex={-1}
    className={`pack-stage rarity-${rarity.toLowerCase().replaceAll("_", "-")} reveal-${reveal}`}
    role="dialog"
    aria-modal="true"
    aria-label="Ouverture du pack"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: reduceMotion ? 0 : .16 }}
  >
    <div className="opening-stage-lines" aria-hidden="true"><span/><span/><span/></div>
    <div className="opening-topline">
      <span>WIKICARD <i/> DROP {opening.id.slice(0, 6).toUpperCase()}</span>
      <span>{flow.phase === "summary" ? "PACK COMPLET" : `${revealedCount} / ${cards.length}`}</span>
    </div>
    <button className="pack-close" type="button" onClick={flow.phase === "summary" ? onClose : finish} aria-label={flow.phase === "summary" ? "Fermer" : "Voir toutes les cartes"}><X size={20}/></button>

    {flow.phase !== "summary" && <motion.button
      layoutId="active-pack"
      className={`pack-visual-button opening-physical-pack ${flow.phase === "sealed" ? "is-sealed" : "is-open"}`}
      type="button"
      data-opening-primary="true"
      onClick={flow.phase === "sealed" ? tear : draw}
      disabled={transitioning || (flow.phase === "revealing" && remaining === 0)}
      aria-label={flow.phase === "sealed" ? "Déchirer le paquet" : remaining ? `Révéler la carte ${revealedCount + 1}` : "Paquet vide"}
      animate={flow.phase === "sealed"
        ? { x: 0, y: 0, rotate: -2, scale: 1, opacity: 1 }
        : { x: reduceMotion ? 0 : "var(--open-pack-x)", y: reduceMotion ? 0 : 38, rotate: -7, scale: .61, opacity: flow.gathering ? .26 : 1 }}
      transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 330, damping: 31, mass: .72 }}
    >
      <PackVisual cards={flow.phase === "sealed" ? cards.length : remaining} action={packAction} compact={flow.phase === "revealing"} torn={flow.phase === "revealing"}/>
    </motion.button>}

    {tearFlash && !reduceMotion && <motion.div className="tear-flare" aria-hidden="true" initial={{ opacity: 0, scaleX: .4 }} animate={{ opacity: [0, 1, 0], scaleX: [ .4, 1, 1.25 ] }} transition={{ duration: .28 }} onAnimationComplete={() => setTearFlash(false)}><span/></motion.div>}

    {flow.phase === "sealed" && <motion.div className="opening-sealed-copy" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <span className="opening-kicker">WIKI DROP / {cards.length} CARTES</span>
      <h2>Déchirez.<br/>Découvrez.</h2>
      <p>Le contenu du pack est déjà scellé. Touchez le paquet pour révéler la première carte.</p>
    </motion.div>}

    {flow.phase === "revealing" && current && <div className={`opening-reveal-shell ${flow.gathering ? "is-gathering" : ""}`}>
      <motion.div
        className="reveal-card-stage"
        key={current.id}
        data-rarity={rarity}
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -96, y: 32, rotateY: -11, rotateZ: -2, scale: .88 }}
        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, x: 0, y: flow.gathering ? -12 : 0, rotateY: 0, rotateZ: 0, scale: flow.gathering ? .94 : 1 }}
        transition={reduceMotion ? { duration: .08 } : reveal === "jackpot"
          ? { type: "spring", stiffness: 180, damping: 22, mass: .95 }
          : reveal === "epic"
            ? { type: "spring", stiffness: 235, damping: 24, mass: .78 }
            : { type: "spring", stiffness: 360, damping: 29, mass: .62 }}
        onAnimationComplete={revealFinished}
      >
        <div className="reveal-card-meta">
          <span>{String(revealedCount).padStart(2, "0")} / {String(cards.length).padStart(2, "0")}</span>
          <strong>{labels[rarity]}</strong>
        </div>
        <WikiCard card={current.definition}/>
      </motion.div>

      <motion.div className="reveal-copy" key={`copy-${current.id}`} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduceMotion ? 0 : .08 }}>
        <span className="opening-kicker">{reveal === "jackpot" ? "MYTHIC DROP" : reveal === "epic" ? "PREMIUM DROP" : reveal === "rare" ? "RARE DROP" : "ARTICLE ACQUIS"}</span>
        <h2>{current.definition.article.title}</h2>
        <div className="reveal-statline">
          <span><small>ATK</small><b>{current.definition.attack}</b></span>
          <span><small>DEF</small><b>{current.definition.defense}</b></span>
          <span><small>PWR</small><b>{current.definition.power}</b></span>
        </div>
        <div className="draw-pips" aria-label={`${revealedCount} cartes révélées sur ${cards.length}`}>{cards.map((entry, index) => <span key={entry.id} className={index < revealedCount ? "done" : ""}/>)}</div>
        <Button onClick={draw} disabled={transitioning || flow.gathering || remaining === 0}>{flow.gathering ? "REGROUPEMENT…" : remaining > 0 ? <>SUIVANTE <ArrowRight size={18}/></> : "PACK COMPLET"}</Button>
      </motion.div>

      {reveal !== "standard" && !reduceMotion && <div className={`rarity-field field-${reveal}`} aria-hidden="true">
        {Array.from({ length: reveal === "jackpot" ? 30 : reveal === "epic" ? 18 : 10 }, (_, index) => <i key={index} style={{ "--i": index } as CSSProperties}/>)}
      </div>}
    </div>}

    {flow.phase === "summary" && <motion.div className="pack-summary pack-summary-cinematic" initial={{ opacity: 0, scale: .985 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: reduceMotion ? 0 : .24 }}>
      <span className="opening-kicker">DROP COMPLET</span>
      <h2>Votre tirage</h2>
      <p>Meilleure rareté <strong>{labels[opening.bestRarity]}</strong></p>
      <div className="summary-grid pack-gather-grid">{cards.map((entry, index) => {
        const last = index === cards.length - 1;
        return <motion.div className="gather-card" key={entry.id} initial={reduceMotion ? false : last ? { opacity: 1, x: "-34vw", y: -28, rotate: -3, scale: 1.08 } : { opacity: 0, y: 38, rotate: (index - 2) * -1.8, scale: .9 }} animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 240, damping: 24, delay: reduceMotion ? 0 : last ? .16 : index * .045 }}><WikiCard card={entry.definition} compact/></motion.div>;
      })}</div>
      <div className="summary-actions"><Button onClick={onContinue} disabled={!canContinue}>{continuePending ? "PRÉPARATION…" : canContinue ? <>AUTRE PACK <PackageOpen size={18}/></> : "PLUS DE PACK"}</Button><button className="summary-exit" onClick={onClose} type="button">Retour à l’accueil</button></div>
      {continueError && <span className="form-error" role="alert">{continueError}</span>}
    </motion.div>}
  </motion.div>;
}
