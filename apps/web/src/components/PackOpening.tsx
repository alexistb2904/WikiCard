import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronRight, Sparkles, X } from "lucide-react";
import type { PackOpening as PackOpeningData, Rarity } from "../lib/types";
import { playTone } from "../stores/audio";
import { WikiCard } from "./WikiCard";
import { Button } from "./ui";

const rank: Record<Rarity, number> = { BASIC: 0, COMMON: 1, ULTRA_COMMON: 2, RARE: 3, ULTRA_RARE: 4, LEGENDARY: 5, MYTHIC: 6 };

export function PackOpening({ opening, onClose }: { opening: PackOpeningData | null; onClose(): void }) {
  const [phase, setPhase] = useState<"sealed" | "burst" | "reveal" | "summary">("sealed");
  const [index, setIndex] = useState(0);
  const reduceMotion = useReducedMotion();
  const cards = opening?.cards ?? [];
  const best = opening?.bestRarity ?? "BASIC";
  const high = rank[best] >= rank.LEGENDARY;
  const current = cards[index];
  const accent = useMemo(() => `rarity-${best.toLowerCase().replaceAll("_", "-")}`, [best]);

  useEffect(() => { if (opening) { setPhase("sealed"); setIndex(0); } }, [opening?.id]);
  useEffect(() => {
    if (phase === "burst") {
      playTone("open");
      const timer = window.setTimeout(() => {
        setPhase("reveal");
        playTone(best === "MYTHIC" ? "mythic" : best === "LEGENDARY" ? "legendary" : rank[best] >= rank.RARE ? "rare" : "success");
      }, reduceMotion ? 150 : 850);
      return () => clearTimeout(timer);
    }
  }, [phase, best, reduceMotion]);

  if (!opening) return null;
  function next() {
    if (index < cards.length - 1) setIndex((value) => value + 1);
    else { setPhase("summary"); playTone("success"); }
  }

  return <motion.div className={`pack-stage ${accent}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <button className="pack-close" onClick={onClose} aria-label="Fermer"><X /></button>
    <div className="pack-ambient" aria-hidden="true" />
    <AnimatePresence mode="wait">
      {phase === "sealed" && <motion.div key="sealed" className="sealed-wrap" initial={{ opacity: 0, scale: .78, y: 60 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 1.12 }} transition={{ type: "spring", stiffness: 130, damping: 15 }}>
        <motion.button className="pack-object" onClick={() => setPhase("burst")} whileHover={reduceMotion ? undefined : { y: -7, rotateZ: -1.5 }} whileTap={reduceMotion ? undefined : { scale: .96 }}>
          <span className="pack-foil" /><span className="pack-logo">W</span><b>WikiCard</b><small>5 ARTICLES • FR</small><span className="pack-rip">GLISSER / CLIQUER POUR OUVRIR</span>
        </motion.button>
        <p className="pack-hint">Le contenu est déjà déterminé côté serveur. L’animation ne modifie jamais les probabilités.</p>
      </motion.div>}
      {phase === "burst" && <motion.div key="burst" className="burst" initial={{ scale: .2, opacity: 0 }} animate={{ scale: reduceMotion ? 1 : 2.5, opacity: [0, 1, 0] }} transition={{ duration: reduceMotion ? .15 : .85 }}><Sparkles size={110} /></motion.div>}
      {phase === "reveal" && current && <motion.div key={`card-${index}`} className="reveal-wrap" initial={{ opacity: 0, rotateY: reduceMotion ? 0 : 105, scale: .72 }} animate={{ opacity: 1, rotateY: 0, scale: 1 }} exit={{ opacity: 0, x: -80 }} transition={{ type: "spring", stiffness: 95, damping: 13 }}>
        <div className="reveal-label"><span>{index + 1} / {cards.length}</span><b>{current.definition.rarity.replaceAll("_", " ")}</b></div>
        <WikiCard card={current.definition} />
        <Button className="reveal-next" onClick={next}>{index < cards.length - 1 ? <>Révéler la suivante <ChevronRight size={18} /></> : <>Voir le résumé <Sparkles size={18} /></>}</Button>
      </motion.div>}
      {phase === "summary" && <motion.div key="summary" className="pack-summary" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}>
        <div><span className="eyebrow">PACK OUVERT</span><h2>5 nouveaux tirages</h2><p>Meilleure rareté : <strong>{best.replaceAll("_", " ")}</strong></p></div>
        <div className="summary-grid">{cards.map((entry) => <WikiCard key={entry.id} card={entry.definition} compact />)}</div>
        <Button onClick={onClose}>Ajouter à ma collection</Button>
      </motion.div>}
    </AnimatePresence>
    {high && phase !== "summary" && <div className="legend-particles" aria-hidden="true">{Array.from({ length: reduceMotion ? 0 : 18 }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</div>}
  </motion.div>;
}
