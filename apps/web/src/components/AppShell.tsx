import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Boxes, Coins, Crown, Gamepad2, Home, LogOut, Menu, ShieldCheck, Swords, Trophy, Users, Volume2, VolumeX, X } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { useAudioStore } from "../stores/audio";

interface Me { username: string; role: "USER" | "VIP" | "ADMIN"; level: number; xp: number; wallet?: { balance: string } }
const nav = [
  ["/", "Accueil", Home], ["/collection", "Collection", Boxes], ["/library", "Librairie", BookOpen], ["/market", "Marché", Coins], ["/quests", "Quêtes", BookOpen],
  ["/battle", "Combat", Swords], ["/guilds", "Guildes", Users], ["/leaderboard", "Classement", Trophy],
] as const;

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me"), staleTime: 60_000 });
  const audio = useAudioStore();
  async function logout() { await api("/auth/logout", { method: "POST" }); queryClient.clear(); await navigate({ to: "/login" }); }

  const sidebar = <>
    <div className="brand-lockup"><span className="brand-mark">W</span><div><b>WikiCard</b><small>WIKIPÉDIA • TCG</small></div></div>
    <nav className="game-nav">{nav.map(([to, label, Icon]) => <Link key={to} to={to} activeProps={{ className: "active" }} onClick={() => setMobileOpen(false)}><Icon size={19} /><span>{label}</span></Link>)}{me?.role === "ADMIN" && <Link to="/admin" activeProps={{ className: "active" }} onClick={() => setMobileOpen(false)}><ShieldCheck size={19} /><span>Administration</span></Link>}</nav>
    <div className="sidebar-bottom">
      <div className="profile-chip"><span>{me?.username?.slice(0, 1).toUpperCase() ?? "?"}</span><div><b>{me?.username ?? "Joueur"}</b><small>Niveau {me?.level ?? 1}</small></div>{me?.role === "VIP" && <Crown size={15} />}</div>
      <div className="side-actions"><button onClick={() => setAudioOpen(!audioOpen)} aria-label="Audio">{audio.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button><button onClick={logout} aria-label="Déconnexion"><LogOut size={18} /></button></div>
      {audioOpen && <div className="audio-popover"><label>Volume général <input type="range" min="0" max="1" step="0.05" value={audio.master} onChange={(e) => audio.setMaster(Number(e.target.value))} /></label><label>SFX <input type="range" min="0" max="1" step="0.05" value={audio.sfx} onChange={(e) => audio.setSfx(Number(e.target.value))} /></label><button onClick={audio.toggleMute}>{audio.muted ? "Réactiver le son" : "Tout couper"}</button></div>}
    </div>
  </>;

  return <div className="app-shell">
    <aside className="desktop-sidebar">{sidebar}</aside>
    <header className="mobile-header"><button onClick={() => setMobileOpen(true)} aria-label="Ouvrir le menu"><Menu /></button><div className="brand-lockup mini"><span className="brand-mark">W</span><b>WikiCard</b></div><Gamepad2 /></header>
    <AnimatePresence>{mobileOpen && <motion.div className="mobile-drawer-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)}><motion.aside className="mobile-drawer" initial={{ x: -330 }} animate={{ x: 0 }} exit={{ x: -330 }} onClick={(e) => e.stopPropagation()}><button className="drawer-close" onClick={() => setMobileOpen(false)}><X /></button>{sidebar}</motion.aside></motion.div>}</AnimatePresence>
    <main className="game-main"><Outlet /></main>
  </div>;
}
