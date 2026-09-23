import { useQuery } from "@tanstack/react-query";
import { Clock3, Coins, Gavel } from "lucide-react";
import { api } from "../lib/api";
import type { CardDefinition } from "../lib/types";
import { WikiCard } from "../components/WikiCard";
import { Badge, Panel } from "../components/ui";

interface Auction { id: string; currentPrice: string; endsAt: string; extensionCount: number; seller: { username: string }; cardInstance: { definition: CardDefinition }; _count: { bids: number } }
function remaining(end: string) { const ms = new Date(end).getTime() - Date.now(); if (ms <= 0) return "Terminé"; const h = Math.floor(ms/3_600_000); const m = Math.floor(ms%3_600_000/60_000); return h ? `${h}h ${m}m` : `${m} min`; }

export function MarketPage() {
  const query = useQuery({ queryKey: ["market"], queryFn: () => api<{ items: Auction[] }>("/market?limit=36"), refetchInterval: 15_000 });
  return <div className="page"><header className="page-header"><div><span className="eyebrow">HÔTEL DES VENTES</span><h1>Marché</h1><p>Les fonds d’une enchère sont réservés côté serveur et rendus automatiquement si vous êtes surenchéri.</p></div><Gavel/></header><div className="market-grid">{query.data?.items.map((auction) => <Panel className="auction-card" key={auction.id}><WikiCard card={auction.cardInstance.definition} compact/><div className="auction-meta"><div><small>Enchère actuelle</small><strong><Coins size={16}/>{auction.currentPrice} C</strong></div><Badge><Clock3 size={13}/>{remaining(auction.endsAt)}</Badge></div><div className="auction-bottom"><span>par @{auction.seller.username}</span><span>{auction._count.bids} offre{auction._count.bids>1?"s":""}</span></div></Panel>)}</div>{query.data?.items.length === 0 && <Panel><p className="muted">Aucune enchère active pour le moment.</p></Panel>}</div>;
}
