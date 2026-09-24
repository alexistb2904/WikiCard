import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Gift, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { Button, Panel, Progress } from "../components/ui";
import { playTone } from "../stores/audio";

export function QuestsPage() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["quests"], queryFn: () => api<any[]>("/quests") });
  const claim = useMutation({ mutationFn: (id: string) => api(`/quests/${id}/claim`, { method: "POST" }), onSuccess: () => { playTone("reward"); return qc.invalidateQueries({ queryKey: ["quests"] }); } });
  return <div className="page quests-page"><header className="page-header"><div><span className="eyebrow">PROGRESSION</span><h1>Quêtes & succès</h1><p>Les progrès sont alimentés par les événements réels du jeu, pas recalculés artificiellement.</p></div><Sparkles/></header><div className="quest-board">{query.data?.map((quest) => { const progress = quest.progress?.[0]; const value=progress?.progress??0; return <Panel key={quest.id} className={`quest-card ${progress?.status==="COMPLETED"?"complete":""}`}><div className="quest-icon">{progress?.status==="COMPLETED"?<CheckCircle2/>:<Gift/>}</div><div className="quest-content"><span className="eyebrow">{quest.cadence}</span><h3>{quest.title}</h3><p>{quest.description}</p><Progress value={value} max={quest.target}/><div className="quest-rewards"><span>{quest.creditReward} Credits</span><span>{quest.xpReward} XP</span>{quest.packReward>0&&<span>+{quest.packReward} pack</span>}</div></div>{progress?.status==="COMPLETED"&&<Button onClick={()=>claim.mutate(progress.id)}>Récupérer</Button>}</Panel> })}</div></div>;
}
