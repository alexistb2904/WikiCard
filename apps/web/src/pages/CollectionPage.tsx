import { useQuery } from "@tanstack/react-query";
import { BookOpen, ChevronLeft, ChevronRight, Grid3X3, List, Search, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { CardDefinition, Rarity } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { Modal, Panel, Tabs } from "../components/ui";

const rarities: Array<"ALL" | Rarity> = ["ALL", "BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"];

export function CollectionPage({ library = false }: { library?: boolean }) {
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [rarity, setRarity] = useState<"ALL" | Rarity>("ALL");
  const [owned, setOwned] = useState<"all" | "true" | "false">("all");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("rarity");
  const [view, setView] = useState("grid");
  const [selected, setSelected] = useState<CardDefinition | null>(null);
  useEffect(() => { const timer = window.setTimeout(() => setDebouncedQ(q.trim()), 250); return () => window.clearTimeout(timer); }, [q]);
  const params = useMemo(() => new URLSearchParams({ ...(debouncedQ ? { q: debouncedQ } : {}), ...(rarity !== "ALL" ? { rarity } : {}), ...(!library || owned !== "all" ? { owned: library ? owned : "true" } : {}), sort, page: String(page), limit: "24" }).toString(), [debouncedQ, rarity, owned, library, sort, page]);
  const query = useQuery({ queryKey: ["cards", params], queryFn: () => api<{ items: CardDefinition[]; total: number; pages: number }>(`/cards?${params}`), placeholderData: (prev) => prev });
  const changeFilter = (callback: () => void) => { callback(); setPage(1); };
  return <div className="page collection-page">
    <header className="page-header"><div><span className="eyebrow">{library ? "CATALOGUE COMPLET" : "VOTRE ALBUM"}</span><h1>{library ? "Librairie" : "Collection"}</h1><p>{library ? "Toutes les cartes actives du jeu, par pages pour garder la navigation rapide." : "Les cartes que vous avez réellement découvertes."} <strong>{query.data?.total ?? "…"} cartes</strong></p></div><div className="header-spark">{library ? <BookOpen/> : <Sparkles/>}</div></header>
    <Panel className="collection-toolbar">
      <label className="search-box"><Search size={17}/><input value={q} onChange={(e) => changeFilter(() => setQ(e.target.value))} placeholder="Chercher un article…"/></label>
      <label className="catalog-select"><span>Rareté</span><select value={rarity} onChange={(e) => changeFilter(() => setRarity(e.target.value as typeof rarity))}>{rarities.map((item) => <option key={item} value={item}>{item === "ALL" ? "Toutes" : item.replaceAll("_", " ")}</option>)}</select></label>
      {library && <label className="catalog-select"><span>Collection</span><select value={owned} onChange={(e) => changeFilter(() => setOwned(e.target.value as typeof owned))}><option value="all">Toutes les cartes</option><option value="true">Possédées</option><option value="false">À découvrir</option></select></label>}
      <label className="catalog-select"><span>Trier par</span><select value={sort} onChange={(e) => changeFilter(() => setSort(e.target.value))}><option value="rarity">Rareté</option><option value="name">Nom</option><option value="attack">Attaque</option><option value="defense">Défense</option><option value="value">Valeur</option></select></label>
      <Tabs value={view} onChange={setView} items={[{ value: "grid", label: <><Grid3X3 size={16}/><span className="sr-only">Grille</span></> }, { value: "list", label: <><List size={16}/><span className="sr-only">Liste</span></> }]} />
    </Panel>
    {query.isError && <Panel><p className="form-error" role="alert">{query.error.message}</p></Panel>}
    <div className={view === "grid" ? "collection-grid" : "collection-list"}>{query.data?.items.map((card) => view === "grid" ? <div className="owned-card-wrap" key={card.id}><WikiCard card={card} compact onClick={() => setSelected(card)}/>{(card._count?.instances ?? 0) > 0 ? <span className="copy-count">×{card._count?.instances}</span> : library && <span className="copy-count unowned">À découvrir</span>}</div> : <button className="collection-list-row" key={card.id} onClick={() => setSelected(card)}>{card.imageOverrideUrl ?? card.article.imageUrl ? <img src={card.imageOverrideUrl ?? card.article.imageUrl ?? ""} alt=""/> : <span className="collection-art-fallback"><BookOpen size={20}/></span>}<div><b>{card.article.title}</b><small>{card.rarity.replaceAll("_", " ")}</small><small className="collection-card-description">{card.article.description || "Article Wikipédia français"}</small></div><span>ATK {card.attack}</span><span>DEF {card.defense}</span><strong>{card._count?.instances ? `×${card._count.instances}` : "À découvrir"}</strong></button>)}</div>
    {query.isFetching && <div className="loading-strip"/>}
    {!query.isFetching && !query.isError && !query.data?.items.length && <Panel className="collection-empty">{library ? "Aucune carte ne correspond à ces filtres." : "Votre collection est encore vide. Ouvrez un pack pour commencer."}</Panel>}
    {(query.data?.pages ?? 0) > 1 && <nav className="catalog-pagination" aria-label="Pages du catalogue"><button disabled={page === 1} onClick={() => { setPage(page - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}><ChevronLeft size={16}/>Précédent</button><span>Page {page} sur {query.data?.pages}</span><button disabled={page >= (query.data?.pages ?? 0)} onClick={() => { setPage(page + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Suivant<ChevronRight size={16}/></button></nav>}
    <Modal open={Boolean(selected)} onClose={() => setSelected(null)} {...(selected ? { title: selected.article.title } : {})}>{selected && <div className="card-detail"><WikiCard card={selected}/><div className="card-detail-copy"><span className="eyebrow">POURQUOI CETTE RARETÉ ?</span><h3>Score {Math.round(selected.rarityScore * 100)}/100</h3>{Object.entries(selected.rarityFactors).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([name,value]) => <div className="factor" key={name}><span>{name.replace(/([A-Z])/g, " $1")}</span><b>{Math.round(value*100)}%</b></div>)}<a href={selected.article.url} target="_blank" rel="noreferrer">Voir l’article Wikipédia FR ↗</a></div></div>}</Modal>
  </div>;
}

export function LibraryPage() { return <CollectionPage library/>; }
