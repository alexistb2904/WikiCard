import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen, Coins, Flame, Package, Shield, Sparkles, Swords, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { api, idempotencyKey } from "../lib/api";
import type { CardInstance, PackOpening as PackOpeningData } from "../lib/types";
import { PackOpening } from "../components/PackOpening";
import { WikiCard } from "../components/WikiCard";
import { Button, Panel, Progress, Skeleton } from "../components/ui";

interface PackBalance {
  count: number;
  max: number;
  nextPackAt: string | null;
  serverNow?: string;
  syncedAt?: number;
  packsPerMinute?: number;
  cardsPerPack?: number;
}
interface HomeData {
  user: { username: string; level: number; xp: number; wins: number; losses: number; wallet: { balance: string }; guildMemberships: Array<{ guild: { name: string; tag: string } }> };
  packs: PackBalance;
  quests: Array<{ id: string; progress: number; quest: { title: string; target: number } }>;
  recentCards: CardInstance[];
  auctions: unknown[];
  collection: { totalCopies: number; discovered: number };
}

function displayBalance(balance: PackBalance, now: number) {
  const perMinute = balance.packsPerMinute ?? 2;
  const interval = 60_000 / perMinute;
  const serverOffset = balance.serverNow && balance.syncedAt ? Date.parse(balance.serverNow) - balance.syncedAt : 0;
  const nextAt = balance.nextPackAt ? Date.parse(balance.nextPackAt) : NaN;
  if (balance.count >= balance.max || !Number.isFinite(nextAt)) return { count: balance.count, remaining: 0, progress: 100 };
  const elapsed = Math.max(0, now + serverOffset - nextAt);
  const generated = now + serverOffset >= nextAt ? 1 + Math.floor(elapsed / interval) : 0;
  const count = Math.min(balance.max, balance.count + generated);
  if (count >= balance.max) return { count, remaining: 0, progress: 100 };
  const remaining = Math.max(0, nextAt + generated * interval - (now + serverOffset));
  return { count, remaining, progress: Math.max(0, Math.min(100, (1 - remaining / interval) * 100)) };
}

export function HomePage() {
  const queryClient = useQueryClient();
  const [opening, setOpening] = useState<PackOpeningData | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const home = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/home"), refetchInterval: 30_000 });
  const packInfo = useQuery({ queryKey: ["packs"], queryFn: async () => ({ ...await api<PackBalance>("/packs"), syncedAt: Date.now() }), refetchInterval: 15_000 });
  const open = useMutation({
    mutationFn: () => api<PackOpeningData>("/packs/open", { method: "POST", headers: { "idempotency-key": idempotencyKey() } }),
    onSuccess: async (data) => {
      setOpening(data);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["home"] }),
        queryClient.invalidateQueries({ queryKey: ["packs"] }),
        queryClient.invalidateQueries({ queryKey: ["cards"] }),
      ]);
    },
  });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  if (home.isLoading || !home.data) return <div className="page"><Skeleton className="hero-skeleton"/><div className="dashboard-grid"><Skeleton/><Skeleton/><Skeleton/></div></div>;
  const data = home.data;
  const packs = packInfo.data ?? data.packs;
  const live = displayBalance(packs, now);
  const seconds = Math.ceil(live.remaining / 1000);
  const countdown = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const canOpen = live.count > 0 && !open.isPending;
  const startOpening = () => { if (canOpen) open.mutate(); };

  return <div className="page home-page">
    <section className="opening-home" aria-labelledby="opening-title">
      <div className="opening-home-copy">
        <span className="eyebrow">WIKICARD / SALLE D’OUVERTURE</span>
        <h1 id="opening-title">Une histoire<br/><em>à découvrir.</em></h1>
        <p>Chaque paquet renferme 5 cartes issues de Wikipédia. Ouvrez, retournez, collectionnez. Le prochain tirage vous attend.</p>
        <div className="opening-stock" aria-live="off">
          <div className="stock-main"><span className="stock-icon"><Package size={22}/></span><div><span className="stock-caption">PACKS DISPONIBLES</span><strong>{live.count}<span> / {packs.max}</span></strong></div></div>
          <div className="stock-rule"/>
          <div className="stock-timer"><span className="stock-caption">PROCHAIN PACK</span><strong>{live.count >= packs.max ? "Stock complet" : countdown}</strong><small>+{packs.packsPerMinute ?? 2} packs / minute · {packs.cardsPerPack ?? 5} cartes / pack</small></div>
          <div className="stock-track" role="progressbar" aria-label="Recharge du prochain pack" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(live.progress)}><span style={{ width: `${live.progress}%` }}/></div>
        </div>
        <div className="opening-home-meta"><span><Coins size={15}/>{data.user.wallet.balance} crédits</span><span><Trophy size={15}/>Niveau {data.user.level}</span><span><BookOpen size={15}/>{data.collection.discovered} découvertes</span></div>
      </div>
      <div className="opening-home-action">
        <span className="pack-stage-label">ÉDITION WIKIPÉDIA FR · SÉRIE 01</span>
        <button className="hero-pack" type="button" onClick={startOpening} disabled={!canOpen} aria-label={live.count ? `Ouvrir un pack de ${packs.cardsPerPack ?? 5} cartes` : "Aucun pack disponible"}>
          <span className="hero-pack-notch"/><span className="hero-pack-inner"><span className="hero-pack-emblem">W</span><strong>WIKICARD</strong><span>LE MONDE EN CARTES</span><small>5 CARTES · FR</small></span><span className="hero-pack-seal">DÉCHIRER ICI <ArrowRight size={15}/></span>
        </button>
        <Button className="open-pack-cta" onClick={startOpening} disabled={!canOpen}>{open.isPending ? "Préparation du pack…" : live.count ? <>Ouvrir un pack <ArrowRight size={18}/></> : <>Prochain pack dans {countdown}</>}</Button>
        <p className="opening-disclosure">Les cartes sont tirées par le serveur à l’ouverture.</p>
        {open.error && <span className="form-error" role="alert">{open.error.message}</span>}
      </div>
    </section>

    <div className="home-section-label"><span>VOTRE PARTIE</span><span>01 / 03</span></div>
    <section className="dashboard-grid">
      <Panel className="quest-panel"><div className="panel-title"><div><span className="eyebrow">OBJECTIFS</span><h2>Quêtes en cours</h2></div><Flame/></div>{data.quests.length ? data.quests.map((entry) => <div className="quest-row" key={entry.id}><div><b>{entry.quest.title}</b><small>{entry.progress}/{entry.quest.target}</small></div><Progress value={entry.progress} max={entry.quest.target}/></div>) : <p className="muted">Vos prochaines quêtes apparaîtront ici.</p>}<Link className="panel-link" to="/quests">Voir les quêtes <ArrowRight size={15}/></Link></Panel>
      <Panel><div className="panel-title"><div><span className="eyebrow">COLLECTION</span><h2>Votre album</h2></div><Sparkles/></div><div className="big-stat"><b>{data.collection.totalCopies}</b><span>cartes possédées</span></div><Progress value={Math.min(data.collection.discovered, 500)} max={500} label="Progression de collection"/><small className="muted">{data.collection.discovered} articles uniques découverts</small><Link className="panel-link" to="/collection">Explorer l’album <ArrowRight size={15}/></Link></Panel>
      <Panel><div className="panel-title"><div><span className="eyebrow">ARÈNE</span><h2>Votre parcours</h2></div><Swords/></div><div className="versus-mini"><span><Swords/> {data.user.wins} V</span><span><Shield/> {data.user.losses} D</span></div><p className="muted">Composez votre équipe et entrez dans l’arène.</p><Link className="panel-link" to="/battle">Jouer un duel <ArrowRight size={15}/></Link></Panel>
    </section>
    <section className="section-block"><div className="section-heading"><div><span className="eyebrow">DERNIERS TIRAGES</span><h2>Fraîchement dans votre collection</h2></div><Link className="panel-link" to="/collection">Tout voir <ArrowRight size={15}/></Link></div><div className="card-rail">{data.recentCards.length ? data.recentCards.map((entry) => <WikiCard key={entry.id} card={entry.definition} compact/>) : <p className="muted">Ouvrez votre premier pack pour découvrir vos cartes.</p>}</div></section>
    <PackOpening opening={opening} onClose={() => setOpening(null)} onContinue={startOpening} canContinue={canOpen} continuePending={open.isPending} continueError={open.error?.message}/>
  </div>;
}
