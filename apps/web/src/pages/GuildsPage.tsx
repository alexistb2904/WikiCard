import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Plus, Shield, Users } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { Button, Modal, Panel } from "../components/ui";

export function GuildsPage() {
  const [open, setOpen] = useState(false); const qc=useQueryClient();
  const guilds=useQuery({queryKey:["guilds"],queryFn:()=>api<any[]>("/guilds")});
  const create=useMutation({mutationFn:(form:FormData)=>api("/guilds",{method:"POST",body:JSON.stringify({name:form.get("name"),tag:form.get("tag"),description:form.get("description")})}),onSuccess:()=>{setOpen(false);qc.invalidateQueries({queryKey:["guilds"]})}});
  return <div className="page"><header className="page-header"><div><span className="eyebrow">COLLECTIF</span><h1>Guildes</h1><p>La puissance privilégie les meilleures cartes, la diversité, la progression et les résultats — pas seulement le nombre de membres.</p></div><Button onClick={()=>setOpen(true)}><Plus size={17}/>Créer</Button></header><div className="guild-grid">{guilds.data?.map((g)=><Panel className="guild-card" key={g.id}><div className="guild-emblem">{g.tag.slice(0,2)}</div><div><span className="eyebrow">[{g.tag}]</span><h3>{g.name}</h3><p>{g.description||"Guilde WikiCard"}</p></div><div className="guild-stats"><span><Users/>{g._count.members}</span><span><Shield/>{Math.round(g.power)}</span><span><Crown/>Niv. {g.level}</span></div></Panel>)}</div><Modal open={open} onClose={()=>setOpen(false)} title="Créer une guilde"><form className="stack-form" onSubmit={(e)=>{e.preventDefault();create.mutate(new FormData(e.currentTarget))}}><label>Nom<input name="name" required minLength={3}/></label><label>Tag<input name="tag" required minLength={2} maxLength={6}/></label><label>Description<textarea name="description" maxLength={500}/></label><Button disabled={create.isPending}>Fonder la guilde</Button></form></Modal></div>;
}
