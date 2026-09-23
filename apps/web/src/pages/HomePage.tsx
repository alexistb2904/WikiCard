import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Coins, Flame, PackageOpen, Shield, Sparkles, Swords, Trophy } from "lucide-react";
import { useState } from "react";
import { api, idempotencyKey } from "../lib/api";
import type { CardInstance, PackOpening as PackOpeningData } from "../lib/types";
import { PackOpening } from "../components/PackOpening";
import { WikiCard } from "../components/WikiCard";
import { Badge, Button, Panel, Progress, Skeleton } from "../components/ui";

interface HomeData {
  user: { username: string; level: number; xp: number; wins: number; losses: number; wallet: { balance: string }; guildMemberships: Array<{ guild: { name: string; tag: string } }> };
  packs: { count: number; max: number; nextPackAt: string | null };
  quests: Array<{ id: string; progress: number; quest: { title: string; target: number } }>;
  recentCards: CardInstance[];
  auctions: any[];
  collection: { totalCopies: number; discovered: number };
}

export function HomePage() {
  const queryClient = useQueryClient();
  const [opening, setOpening] = useState<PackOpeningData | null>(null);
  const home = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/home"), refetchInterval: 30_000 });
  const packInfo = useQuery({ queryKey: ["packs"], queryFn: () => api<any>("/packs"), refetchInterval: 15_000 });
  const open = useMutation({ mutationFn: () => api<PackOpeningData>("/packs/open", { method: "POST", headers: { "idempotency-key": idempotencyKey() } }), onSuccess: async (data) => { setOpening(data); await Promise.all([queryClient.invalidateQueries({ queryKey: ["home"] }), queryClient.invalidateQueries({ queryKey: ["packs"] }), queryClient.invalidateQueries({ queryKey: ["cards"] })]); } });
  if (home.isLoading || !home.data) return <div className="page"><Skeleton className="hero-skeleton"/><div className="dashboard-grid"><Skeleton/><Skeleton/><Skeleton/></div></div>;
  const data = home.data;
  const packs = packInfo.data ?? data.packs;
  return <div className="page home-page">
    <section className="home-hero">
      <div className="hero-copy"><span className="eyebrow">BONSOIR, {data.user.username.toUpperCase()}</span><h1>Votre encyclopédie<br/><em>attend d’être ouverte.</em></h1><p>Chaque pack pioche d’abord sa rareté, puis une vraie carte Wikipédia FR. Les probabilités sont publiques et le serveur décide du résultat.</p><div className="hero-meta"><Badge><PackageOpen size={14}/>{packs.count}/{packs.max} packs</Badge><Badge><Coins size={14}/>{data.user.wallet.balance} Credits</Badge><Badge><Trophy size={14}/>Niv. {data.user.level}</Badge></div></div>
      <div className="hero-pack-zone"><div className="hero-glow"/><button className="hero-pack" onClick={() => open.mutate()} disabled={packs.count < 1 || open.isPending}><span className="pack-foil"/><b>W</b><strong>WikiCard</strong><small>5 cartes</small></button><Button className="open-pack-cta" onClick={() => open.mutate()} disabled={packs.count < 1 || open.isPending}>{open.isPending ? "Ouverture…" : packs.count ? "OUVRIR UN PACK" : "PROCHAIN PACK BIENTÔT"}</Button><small className="drop-hint">Mythique 0,3 % • Légendaire 1,2 % • Ultra rare 3,5 %</small>{open.error && <span className="form-error">{open.error.message}</span>}</div>
    </section>
    <section className="dashboard-grid">
      <Panel className="quest-panel"><div className="panel-title"><div><span className="eyebrow">OBJECTIFS</span><h2>Quêtes en cours</h2></div><Flame/></div>{data.quests.length ? data.quests.map((entry) => <div className="quest-row" key={entry.id}><div><b>{entry.quest.title}</b><small>{entry.progress}/{entry.quest.target}</small></div><Progress value={entry.progress} max={entry.quest.target}/></div>) : <p className="muted">Vos prochaines quêtes apparaîtront ici.</p>}</Panel>
      <Panel><div className="panel-title"><div><span className="eyebrow">COLLECTION</span><h2>{data.collection.discovered} découvertes</h2></div><Sparkles/></div><div className="big-stat"><b>{data.collection.totalCopies}</b><span>cartes possédées</span></div><Progress value={Math.min(data.collection.discovered, 500)} max={500} label="Progression de collection"/><small className="muted">Premier objectif album : 500 articles uniques</small></Panel>
      <Panel><div className="panel-title"><div><span className="eyebrow">COMBAT</span><h2>{data.user.wins} victoires</h2></div><Swords/></div><div className="versus-mini"><span><Swords/> {data.user.wins} W</span><span><Shield/> {data.user.losses} L</span></div><p className="muted">La rareté aide, mais vos choix de cartes et l’équilibre ATK/DEF font la différence.</p></Panel>
    </section>
    <section className="section-block"><div className="section-heading"><div><span className="eyebrow">DERNIERS TIRAGES</span><h2>Fraîchement dans votre collection</h2></div></div><div className="card-rail">{data.recentCards.map((entry) => <WikiCard key={entry.id} card={entry.definition} compact/>)}</div></section>
    <PackOpening opening={opening} onClose={() => setOpening(null)}/>
  </div>;
}
