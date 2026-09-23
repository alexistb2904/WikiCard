import { useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, PackageOpen, X } from "lucide-react";
import type { PackOpening as PackOpeningData, Rarity } from "../lib/types";
import { playTone } from "../stores/audio";
import { WikiCard } from "./WikiCard";
import { Button } from "./ui";

const rank: Record<Rarity, number> = { BASIC: 0, COMMON: 1, ULTRA_COMMON: 2, RARE: 3, ULTRA_RARE: 4, LEGENDARY: 5, MYTHIC: 6 };
const labels: Record<Rarity, string> = { BASIC: "Basique", COMMON: "Commune", ULTRA_COMMON: "Ultra commune", RARE: "Rare", ULTRA_RARE: "Ultra rare", LEGENDARY: "Légendaire", MYTHIC: "Mythique" };

function playCardTone(rarity: Rarity) {
  playTone(rarity === "MYTHIC" ? "mythic" : rarity === "LEGENDARY" ? "legendary" : rank[rarity] >= rank.RARE ? "rare" : "success");
}

export function PackOpening({ opening, onClose, onContinue, canContinue, continuePending, continueError }: {
  opening: PackOpeningData | null;
  onClose(): void;
  onContinue(): void;
  canContinue: boolean;
  continuePending: boolean;
  continueError?: string | undefined;
}) {
  const [phase, setPhase] = useState<"sealed" | "draw" | "summary">("sealed");
  const [revealedCount, setRevealedCount] = useState(0);
  const [inputLocked, setInputLocked] = useState(false);
  const [tearBurst, setTearBurst] = useState(false);
  const [gathering, setGathering] = useState(false);
  const reduceMotion = useReducedMotion();
  const cards = opening?.cards ?? [];
  const current = cards[revealedCount - 1];
  const rarity = current?.definition.rarity ?? "BASIC";
  const intense = rank[rarity] >= rank.ULTRA_RARE;
  const remaining = cards.length - revealedCount;

  useEffect(() => {
    if (!opening) return;
    setPhase("sealed");
    setRevealedCount(0);
    setInputLocked(false);
    setTearBurst(false);
    setGathering(false);
  }, [opening?.id]);

  useEffect(() => {
    if (!opening) return;
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prior; };
  }, [opening]);

  useEffect(() => {
    if (!opening) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") phase === "summary" ? onClose() : finish();
      if ((event.key === "Enter" || event.key === " ") && phase === "draw" && remaining > 0) draw();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opening, phase, remaining, onClose, revealedCount, inputLocked]);

  if (!opening) return null;

  function tear() {
    const first = cards[0];
    if (!first) return;
    playTone("open");
    playCardTone(first.definition.rarity);
    setTearBurst(true);
    setRevealedCount(1);
    setPhase("draw");
    window.setTimeout(() => setTearBurst(false), reduceMotion ? 20 : 460);
  }

  function draw() {
    if (inputLocked || revealedCount >= cards.length) return;
    const next = cards[revealedCount];
    if (!next) return;
    const nextCount = revealedCount + 1;
    playCardTone(next.definition.rarity);
    setInputLocked(true);
    setRevealedCount(nextCount);
    window.setTimeout(() => setInputLocked(false), reduceMotion ? 20 : 150);
    if (nextCount === cards.length) {
      setGathering(true);
      window.setTimeout(() => {
        setPhase("summary");
        setGathering(false);
        playTone("success");
      }, reduceMotion ? 90 : 520);
    }
  }

  function finish() {
    setPhase("summary");
    setGathering(false);
    playTone("success");
  }

  return <motion.div className={`pack-stage rarity-${rarity.toLowerCase().replaceAll("_", "-")}`} role="dialog" aria-modal="true" aria-label="Ouverture du pack" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
    <div className="opening-grid" aria-hidden="true"/>
    <div className="opening-topline"><span>WIKICARD <i/> {opening.id.slice(0, 6).toUpperCase()}</span><span>{phase === "summary" ? "PACK COMPLET" : `${revealedCount} / ${cards.length}`}</span></div>
    <button className="pack-close" type="button" onClick={phase === "summary" ? onClose : finish} aria-label={phase === "summary" ? "Fermer" : "Voir toutes les cartes"}><X size={20}/></button>

    <AnimatePresence>{tearBurst && <motion.div className="instant-tear" initial={{ opacity: 1 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? .01 : .42 }} aria-hidden="true"><span className="instant-tear-line"/><span className="instant-tear-flash"/></motion.div>}</AnimatePresence>

    <AnimatePresence mode="wait">
      {phase === "sealed" && <motion.div className="opening-sealed" key="sealed" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 1.08 }}>
        <div className="opening-kicker">WIKICARD / FR</div>
        <button className="pack-object sealed-pack" type="button" onClick={tear} aria-label="Déchirer le paquet">
          <span className="packet-cut"/><span className="packet-face"><span className="packet-mark">W</span><strong>WIKICARD</strong><small>FR ARCHIVE</small></span><span className="packet-band">DÉCHIRER <ArrowRight size={14}/></span>
        </button>
        <p className="opening-instruction">Cliquez pour ouvrir</p>
      </motion.div>}

      {phase === "draw" && <motion.div className={`opening-draw ${gathering ? "is-gathering" : ""}`} key="draw" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: .985 }} transition={{ duration: .16 }}>
        <div className="draw-copy"><span className="opening-kicker">CARTE {revealedCount}</span><h2>{current?.definition.article.title ?? "Découverte"}</h2><p>{remaining > 0 ? `${remaining} restante${remaining > 1 ? "s" : ""}` : "Pack complet"}</p><div className="draw-pips" aria-label={`${revealedCount} cartes révélées sur ${cards.length}`}>{cards.map((entry, index) => <span key={entry.id} className={index < revealedCount ? "done" : ""}/>)}</div></div>
        <div className="draw-scene">
          <button className={`draw-packet ${remaining === 0 ? "empty" : ""}`} type="button" onClick={draw} disabled={remaining === 0 || inputLocked || gathering} aria-label={remaining ? `Révéler la carte ${revealedCount + 1}` : "Paquet vide"}><span className="draw-packet-mouth"/><span className="packet-mark">W</span><small>{remaining}</small></button>
          {current && <motion.div className="drawn-card" key={current.id} data-rarity={rarity} initial={{ opacity: 0, x: reduceMotion ? 0 : -36, y: reduceMotion ? 0 : 26, rotateY: reduceMotion ? 0 : -16, scale: .93 }} animate={{ opacity: 1, x: 0, y: gathering && !reduceMotion ? -8 : 0, rotateY: 0, scale: gathering ? .96 : 1 }} transition={{ type: "spring", stiffness: 360, damping: 28, mass: .72 }}>
            <div className="drawn-rarity"><span>{revealedCount} / {cards.length}</span><strong>{labels[rarity]}</strong></div><WikiCard card={current.definition}/>
          </motion.div>}
          {intense && !reduceMotion && <div className="rarity-burst" key={current?.id} aria-hidden="true">{Array.from({ length: rank[rarity] >= rank.LEGENDARY ? 24 : 12 }, (_, index) => <i key={index} style={{ "--i": index, "--n": rank[rarity] >= rank.LEGENDARY ? 24 : 12 } as CSSProperties}/>)}</div>}
        </div>
        <div className="draw-actions"><Button onClick={draw} disabled={remaining === 0 || inputLocked || gathering}>{gathering ? "REGROUPEMENT…" : remaining ? <>SUIVANTE <ArrowRight size={18}/></> : "PACK COMPLET"}</Button></div>
      </motion.div>}

      {phase === "summary" && <motion.div className="pack-summary pack-summary-cinematic" key="summary" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <span className="opening-kicker">PACK COMPLET</span><h2>Votre tirage.</h2><p>Meilleure rareté : <strong>{labels[opening.bestRarity]}</strong></p>
        <div className="summary-grid pack-gather-grid">{cards.map((entry, index) => {
          const last = index === cards.length - 1;
          return <motion.div className="gather-card" key={entry.id} initial={reduceMotion ? false : last ? { opacity: 1, x: "-42vw", y: -20, rotate: -4, scale: 1.18 } : { opacity: 0, x: (index - 1.5) * -45, y: 42, rotate: (index - 1.5) * -3, scale: .88 }} animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 210, damping: 24, delay: reduceMotion ? 0 : last ? .26 : index * .055 }}><WikiCard card={entry.definition} compact/></motion.div>;
        })}</div>
        <div className="summary-actions"><Button onClick={onContinue} disabled={!canContinue}>{continuePending ? "PRÉPARATION…" : canContinue ? <>AUTRE PACK <PackageOpen size={18}/></> : "PLUS DE PACK"}</Button><button className="summary-exit" onClick={onClose} type="button">Retour</button></div>
        {continueError && <span className="form-error" role="alert">{continueError}</span>}
      </motion.div>}
    </AnimatePresence>
  </motion.div>;
}
