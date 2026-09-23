import { useQuery } from "@tanstack/react-query";
import { Grid3X3, List, Search, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../lib/api";
import type { CardDefinition, Rarity } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { Modal, Panel, Tabs } from "../components/ui";

const rarities: Array<"ALL" | Rarity> = ["ALL", "BASIC", "COMMON", "ULTRA_COMMON", "RARE", "ULTRA_RARE", "LEGENDARY", "MYTHIC"];

export function CollectionPage() {
  const [q, setQ] = useState("");
  const [rarity, setRarity] = useState<"ALL" | Rarity>("ALL");
  const [owned, setOwned] = useState<"all" | "true" | "false">("all");
  const [view, setView] = useState("grid");
  const [selected, setSelected] = useState<CardDefinition | null>(null);
  const params = useMemo(() => new URLSearchParams({ ...(q ? { q } : {}), ...(rarity !== "ALL" ? { rarity } : {}), ...(owned !== "all" ? { owned } : {}), limit: "60" }).toString(), [q, rarity, owned]);
  const query = useQuery({ queryKey: ["cards", params], queryFn: () => api<{ items: CardDefinition[]; total: number }>(`/cards?${params}`), placeholderData: (prev) => prev });
  return <div className="page collection-page">
    <header className="page-header"><div><span className="eyebrow">ALBUM WIKICARD</span><h1>Collection</h1><p>{query.data?.total ?? "…"} cartes correspondent à vos filtres.</p></div><div className="header-spark"><Sparkles/></div></header>
    <Panel className="collection-toolbar"><label className="search-box"><Search size={17}/><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un article…"/></label><select value={rarity} onChange={(e) => setRarity(e.target.value as any)}>{rarities.map((item) => <option key={item} value={item}>{item === "ALL" ? "Toutes les raretés" : item.replaceAll("_", " ")}</option>)}</select><select value={owned} onChange={(e) => setOwned(e.target.value as any)}><option value="all">Tout le catalogue</option><option value="true">Possédées</option><option value="false">Manquantes</option></select><Tabs value={view} onChange={setView} items={[{ value: "grid", label: <Grid3X3 size={16}/> }, { value: "list", label: <List size={16}/> }]} /></Panel>
    <div className={view === "grid" ? "collection-grid" : "collection-list"}>{query.data?.items.map((card) => view === "grid" ? <div className="owned-card-wrap" key={card.id}><WikiCard card={card} compact onClick={() => setSelected(card)}/><span className="copy-count">×{card._count?.instances ?? 0}</span></div> : <button className="collection-list-row" key={card.id} onClick={() => setSelected(card)}><img src={card.imageOverrideUrl ?? card.article.imageUrl ?? ""} alt=""/><div><b>{card.article.title}</b><small>{card.rarity.replaceAll("_", " ")}</small></div><span>ATK {card.attack}</span><span>DEF {card.defense}</span><strong>{card.marketValue} C</strong></button>)}</div>
    {query.isFetching && <div className="loading-strip"/>}
    <Modal open={Boolean(selected)} onClose={() => setSelected(null)} {...(selected ? { title: selected.article.title } : {})}>{selected && <div className="card-detail"><WikiCard card={selected}/><div className="card-detail-copy"><span className="eyebrow">POURQUOI CETTE RARETÉ ?</span><h3>Score {Math.round(selected.rarityScore * 100)}/100</h3>{Object.entries(selected.rarityFactors).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([name,value]) => <div className="factor" key={name}><span>{name.replace(/([A-Z])/g, " $1")}</span><b>{Math.round(value*100)}%</b></div>)}<a href={selected.article.url} target="_blank" rel="noreferrer">Voir l’article Wikipédia FR ↗</a></div></div>}</Modal>
  </div>;
}
