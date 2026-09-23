import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { api, idempotencyKey } from "../lib/api";
import type { PackOpening as PackOpeningData } from "../lib/types";
import { PackOpening } from "../components/PackOpening";
import { Button } from "../components/ui";

interface PackBalance {
  count: number;
  max: number;
  nextPackAt: string | null;
  serverNow?: string;
  syncedAt?: number;
  packsPerMinute?: number;
  cardsPerPack?: number;
}

function displayBalance(balance: PackBalance, now: number) {
  const perMinute = balance.packsPerMinute ?? 2;
  const interval = 60_000 / perMinute;
  const serverOffset = balance.serverNow && balance.syncedAt ? Date.parse(balance.serverNow) - balance.syncedAt : 0;
  const nextAt = balance.nextPackAt ? Date.parse(balance.nextPackAt) : NaN;
  if (balance.count >= balance.max || !Number.isFinite(nextAt)) return { count: balance.count, remaining: 0 };
  const serverTime = now + serverOffset;
  const elapsed = Math.max(0, serverTime - nextAt);
  const generated = serverTime >= nextAt ? 1 + Math.floor(elapsed / interval) : 0;
  const count = Math.min(balance.max, balance.count + generated);
  if (count >= balance.max) return { count, remaining: 0 };
  return { count, remaining: Math.max(0, nextAt + generated * interval - serverTime) };
}

export function HomePage() {
  const queryClient = useQueryClient();
  const [opening, setOpening] = useState<PackOpeningData | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const packsQuery = useQuery({ queryKey: ["packs"], queryFn: async () => ({ ...await api<PackBalance>("/packs"), syncedAt: Date.now() }), refetchInterval: 15_000 });
  const open = useMutation({
    mutationFn: () => api<PackOpeningData>("/packs/open", { method: "POST", headers: { "idempotency-key": idempotencyKey() } }),
    onSuccess: async (data) => {
      setOpening(data);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["packs"] }),
        queryClient.invalidateQueries({ queryKey: ["cards"] }),
      ]);
    },
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const packs = packsQuery.data;
  const live = packs ? displayBalance(packs, now) : { count: 0, remaining: 0 };
  const seconds = Math.ceil(live.remaining / 1000);
  const countdown = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const canOpen = Boolean(packs && live.count > 0 && !open.isPending);
  const startOpening = () => { if (canOpen) open.mutate(); };

  return <div className="page home-page home-minimal">
    <section className="home-pack-chamber" aria-label="Réserve de packs">
      <div className="home-pack-hud" aria-live="polite">
        <div className="home-pack-count"><strong>{packs ? live.count : "—"}</strong><span>/ {packs?.max ?? 20}</span></div>
        <div className="home-pack-countdown">{packs && live.count >= packs.max ? "MAX" : countdown}</div>
      </div>

      <div className="home-pack-focus">
        <span className="home-orbit orbit-one" aria-hidden="true"/>
        <span className="home-orbit orbit-two" aria-hidden="true"/>
        <button className="hero-pack home-hero-pack" type="button" onClick={startOpening} disabled={!canOpen} aria-label={live.count ? `Ouvrir un pack de ${packs?.cardsPerPack ?? 5} cartes` : "Aucun pack disponible"}>
          <span className="hero-pack-notch"/>
          <span className="hero-pack-inner"><span className="hero-pack-emblem">W</span><strong>WIKICARD</strong><span>FR ARCHIVE</span><small>{packs?.cardsPerPack ?? 5} CARTES</small></span>
          <span className="hero-pack-seal">OPEN <ArrowRight size={15}/></span>
        </button>
      </div>

      <Button className="home-open-button" onClick={startOpening} disabled={!canOpen}>{open.isPending ? "OUVERTURE…" : live.count > 0 ? <>OUVRIR <ArrowRight size={18}/></> : countdown}</Button>
      {open.error && <span className="form-error home-pack-error" role="alert">{open.error.message}</span>}
    </section>

    <PackOpening opening={opening} onClose={() => setOpening(null)} onContinue={startOpening} canContinue={canOpen} continuePending={open.isPending} continueError={open.error?.message}/>
  </div>;
}
