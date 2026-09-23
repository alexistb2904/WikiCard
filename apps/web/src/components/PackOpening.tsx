import { useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, PackageOpen, Sparkles, X } from "lucide-react";
import type { PackOpening as PackOpeningData, Rarity } from "../lib/types";
import { playTone } from "../stores/audio";
import { WikiCard } from "./WikiCard";
import { Button } from "./ui";

const rank: Record<Rarity, number> = { BASIC: 0, COMMON: 1, ULTRA_COMMON: 2, RARE: 3, ULTRA_RARE: 4, LEGENDARY: 5, MYTHIC: 6 };
const labels: Record<Rarity, string> = { BASIC: "Basique", COMMON: "Commune", ULTRA_COMMON: "Ultra commune", RARE: "Rare", ULTRA_RARE: "Ultra rare", LEGENDARY: "Légendaire", MYTHIC: "Mythique" };

export function PackOpening({ opening, onClose, onContinue, canContinue, continuePending, continueError }: {
  opening: PackOpeningData | null;
  onClose(): void;
  onContinue(): void;
  canContinue: boolean;
  continuePending: boolean;
  continueError?: string | undefined;
}) {
  const [phase, setPhase] = useState<"sealed" | "tearing" | "draw" | "summary">("sealed");
  const [revealedCount, setRevealedCount] = useState(0);
  const [revealing, setRevealing] = useState(false);
  const reduceMotion = useReducedMotion();
  const cards = opening?.cards ?? [];
  const current = cards[revealedCount - 1];
  const rarity = current?.definition.rarity ?? "BASIC";
  const intense = rank[rarity] >= rank.ULTRA_RARE;

  useEffect(() => { if (opening) { setPhase("sealed"); setRevealedCount(0); setRevealing(false); } }, [opening?.id]);
  useEffect(() => {
    if (phase !== "tearing") return;
    const timer = window.setTimeout(() => setPhase("draw"), reduceMotion ? 100 : 760);
    return () => window.clearTimeout(timer);
  }, [phase, reduceMotion]);
  useEffect(() => {
    if (!opening) return;
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prior; };
  }, [opening]);
  useEffect(() => {
    if (!opening) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { if (phase === "summary") onClose(); else finish(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opening, phase, onClose]);
  if (!opening) return null;

  function tear() { playTone("open"); setPhase("tearing"); }
  function draw() {
    if (revealing || revealedCount >= cards.length) return;
    const next = cards[revealedCount];
    if (!next) return;
    setRevealing(true);
    setRevealedCount((value) => value + 1);
    window.setTimeout(() => setRevealing(false), reduceMotion ? 50 : 650);
    const r = next.definition.rarity;
    playTone(r === "MYTHIC" ? "mythic" : r === "LEGENDARY" ? "legendary" : rank[r] >= rank.RARE ? "rare" : "success");
  }
  function finish() { setPhase("summary"); playTone("success"); }
  const remaining = cards.length - revealedCount;

  return <motion.div className={`pack-stage rarity-${rarity.toLowerCase().replaceAll("_", "-")}`} role="dialog" aria-modal="true" aria-label="Ouverture du pack" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
    <div className="opening-grid" aria-hidden="true"/>
    <div className="opening-topline"><span>WIKICARD <i/> OUVERTURE N° {opening.id.slice(0, 6).toUpperCase()}</span><span>{phase === "summary" ? "PACK TERMINÉ" : `${revealedCount} / ${cards.length} CARTES`}</span></div>
    <button className="pack-close" type="button" onClick={phase === "summary" ? onClose : finish} aria-label={phase === "summary" ? "Fermer" : "Voir toutes les cartes"}><X size={20}/></button>

    <AnimatePresence mode="wait">
      {phase === "sealed" && <motion.div className="opening-sealed" key="sealed" initial={{ opacity: 0, y: 36 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 1.06 }}>
        <div className="opening-kicker">ÉDITION WIKICARD</div><h2>Chaque carte a<br/><em>une histoire.</em></h2>
        <button className="pack-object sealed-pack" type="button" onClick={tear} aria-label="Déchirer le paquet">
          <span className="packet-cut"/><span className="packet-face"><span className="packet-mark">W</span><strong>WIKICARD</strong><small>LE MONDE EN CARTES</small></span><span className="packet-band">5 CARTES · ÉDITION FR <ArrowRight size={14}/></span>
        </button>
        <p className="opening-instruction">Cliquez sur le paquet pour déchirer l’opercule</p>
      </motion.div>}
      {phase === "tearing" && <motion.div className="opening-tearing" key="tearing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <span className="tear-flash" aria-hidden="true"/><span className="tear-strip" aria-hidden="true">WIKICARD · WIKICARD · WIKICARD</span>
        <div className="pack-object torn-packet" aria-hidden="true"><span className="packet-mark">W</span><strong>WIKICARD</strong></div>
        <p>Le paquet s’ouvre…</p>
      </motion.div>}
      {phase === "draw" && <motion.div className="opening-draw" key="draw" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <div className="draw-copy"><span className="opening-kicker">PACK OUVERT</span><h2>{current ? "Belle découverte." : "À vous de jouer."}</h2><p>{remaining ? `Il reste ${remaining} carte${remaining > 1 ? "s" : ""} dans le paquet. Révélez-les une à une.` : "Les 5 cartes ont rejoint votre collection."}</p><div className="draw-pips" aria-label={`${revealedCount} cartes révélées sur ${cards.length}`}>{cards.map((entry, index) => <span key={entry.id} className={index < revealedCount ? "done" : ""}/>)}</div></div>
        <div className="draw-scene">
          <button className={`draw-packet ${remaining === 0 ? "empty" : ""}`} type="button" onClick={draw} disabled={remaining === 0 || revealing} aria-label={remaining ? `Sortir la carte ${revealedCount + 1}` : "Paquet vide"}><span className="draw-packet-mouth"/><span className="packet-mark">W</span><small>{remaining} RESTANTE{remaining > 1 ? "S" : ""}</small></button>
          <AnimatePresence mode="wait">{current && <motion.div className="drawn-card" key={current.id} data-rarity={rarity} initial={{ opacity: 0, x: reduceMotion ? 0 : -150, y: reduceMotion ? 0 : 72, rotateY: reduceMotion ? 0 : -80, rotate: reduceMotion ? 0 : -12, scale: .72 }} animate={{ opacity: 1, x: 0, y: 0, rotateY: 0, rotate: 0, scale: 1 }} exit={{ opacity: 0, x: 105, rotateY: 28, scale: .83 }} transition={{ type: "spring", stiffness: 155, damping: 20, mass: 1 }}>
            <div className="drawn-rarity"><span>CARTE {revealedCount} / {cards.length}</span><strong>{labels[rarity]}</strong></div><WikiCard card={current.definition}/>
          </motion.div>}</AnimatePresence>
          {intense && !reduceMotion && <div className="rarity-burst" key={current?.id} aria-hidden="true">{Array.from({ length: rank[rarity] >= rank.LEGENDARY ? 24 : 12 }, (_, i) => <i key={i} style={{ "--i": i, "--n": rank[rarity] >= rank.LEGENDARY ? 24 : 12 } as CSSProperties}/>)}</div>}
        </div>
        <div className="draw-actions"><Button onClick={remaining ? draw : finish} disabled={revealing}>{remaining ? <>Révéler la carte suivante <ArrowRight size={18}/></> : <>Voir les {cards.length} cartes <Sparkles size={18}/></>}</Button><span>{remaining ? "Cliquez aussi sur le paquet" : "Toutes les cartes sont déjà dans votre collection"}</span></div>
      </motion.div>}
      {phase === "summary" && <motion.div className="pack-summary" key="summary" initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }}>
        <span className="opening-kicker">PACK TERMINÉ</span><h2>Vos découvertes.</h2><p>Meilleure rareté : <strong>{labels[opening.bestRarity]}</strong> · Toutes les cartes sont dans votre collection.</p>
        <div className="summary-grid">{cards.map((entry) => <WikiCard key={entry.id} card={entry.definition} compact/>)}</div>
        <div className="summary-actions"><Button onClick={onContinue} disabled={!canContinue}>{continuePending ? "Préparation…" : canContinue ? <>Ouvrir un autre pack <PackageOpen size={18}/></> : "Plus de pack disponible"}</Button><button className="summary-exit" onClick={onClose} type="button">Arrêter et revenir à l’accueil</button></div>
        {continueError && <span className="form-error" role="alert">{continueError}</span>}
      </motion.div>}
    </AnimatePresence>
  </motion.div>;
}
