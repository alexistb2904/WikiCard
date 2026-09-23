import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Swords, UserRoundSearch, Zap } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { Button, Panel } from "../components/ui";

export function BattlePage() {
  const qc=useQueryClient(); const [opponent,setOpponent]=useState(""); const [deck,setDeck]=useState("");
  const decks=useQuery({queryKey:["decks"],queryFn:()=>api<any[]>("/decks")});
  const battles=useQuery({queryKey:["battles"],queryFn:()=>api<any[]>("/battles"),refetchInterval:10000});
  const challenge=useMutation({mutationFn:()=>api("/battles",{method:"POST",body:JSON.stringify({opponentUsername:opponent,deckId:deck})}),onSuccess:()=>{setOpponent("");qc.invalidateQueries({queryKey:["battles"]})}});
  return <div className="page"><header className="page-header"><div><span className="eyebrow">DUELS WIKICARD</span><h1>Combat</h1><p>5 cartes, une seule utilisation chacune. Les actions sont verrouillées côté serveur puis résolues avec le moteur de combat versionné.</p></div><Swords/></header><div className="battle-layout"><Panel className="challenge-panel"><div className="panel-title"><div><span className="eyebrow">NOUVEAU DUEL</span><h2>Défier un joueur</h2></div><UserRoundSearch/></div><label>Pseudo adverse<input value={opponent} onChange={e=>setOpponent(e.target.value)} placeholder="WikiPlayer"/></label><label>Votre deck<select value={deck} onChange={e=>setDeck(e.target.value)}><option value="">Choisir un deck</option>{decks.data?.map((d)=><option key={d.id} value={d.id}>{d.name} • {d.cards.length}/5</option>)}</select></label><Button disabled={!opponent||!deck||challenge.isPending} onClick={()=>challenge.mutate()}><Zap size={17}/>Envoyer le défi</Button>{challenge.error&&<span className="form-error">{challenge.error.message}</span>}</Panel><Panel><div className="panel-title"><div><span className="eyebrow">HISTORIQUE</span><h2>Vos duels</h2></div></div><div className="battle-list">{battles.data?.map((b)=><Link to="/battle/$id" params={{id:b.id}} key={b.id} className="battle-row"><div><b>@{b.challenger.username}</b><span> vs </span><b>@{b.opponent.username}</b></div><span className={`status-pill ${b.status.toLowerCase()}`}>{b.status}</span><strong>{b.challengerScore} — {b.opponentScore}</strong></Link>)}</div></Panel></div></div>;
}
