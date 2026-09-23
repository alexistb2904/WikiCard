import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen, LockKeyhole, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { Button } from "../components/ui";
import { SiteFooter } from "../components/SiteFooter";

export function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const mutation = useMutation({ mutationFn: async (form: FormData) => {
    if (mode === "login") return api("/auth/login", { method: "POST", body: JSON.stringify({ identifier: form.get("identifier"), password: form.get("password") }) });
    return api("/auth/register", { method: "POST", body: JSON.stringify({ username: form.get("username"), email: form.get("email"), password: form.get("password") }) });
  }, onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["me"] }); await navigate({ to: "/" }); }, onError: (err) => setError(err instanceof Error ? err.message : "Connexion impossible") });
  return <div className="auth-page">
    <div className="auth-orbit" aria-hidden="true"><i /><i /><i /></div>
    <section className="auth-story"><div className="brand-lockup"><span className="brand-mark">W</span><div><b>WikiCard</b><small>L’ENCYCLOPÉDIE DEVIENT UN JEU</small></div></div><h1>Deux millions d’articles.<br/><em>Votre prochaine carte.</em></h1><p>Ouvrez des packs issus de Wikipédia français, bâtissez votre collection, enchérissez et affrontez d’autres joueurs.</p><div className="auth-card-stack"><div><BookOpen /><span>Albert Einstein</span></div><div><Sparkles /><span>Internet</span></div><div><LockKeyhole /><span>Marché sécurisé</span></div></div></section>
    <form className="auth-form" onSubmit={(event) => { event.preventDefault(); setError(""); mutation.mutate(new FormData(event.currentTarget)); }}>
      <span className="eyebrow">{mode === "login" ? "BON RETOUR" : "NOUVELLE COLLECTION"}</span><h2>{mode === "login" ? "Se connecter" : "Créer un compte"}</h2>
      {mode === "register" && <label>Pseudo<input name="username" autoComplete="username" minLength={3} required placeholder="WikiPlayer" /></label>}
      {mode === "register" && <label>Email<input name="email" type="email" autoComplete="email" required placeholder="vous@exemple.fr" /></label>}
      {mode === "login" && <label>Email ou pseudo<input name="identifier" autoComplete="username" required placeholder="WikiPlayer" /></label>}
      <label>Mot de passe<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 10 : 1} required placeholder="••••••••••" /></label>
      {error && <div className="form-error">{error}</div>}
      <Button disabled={mutation.isPending}>{mutation.isPending ? "Connexion…" : mode === "login" ? "Entrer dans WikiCard" : "Créer ma collection"}</Button>
      <button type="button" className="text-button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>{mode === "login" ? "Pas encore de compte ? S’inscrire" : "Déjà inscrit ? Se connecter"}</button>
    </form>
    <SiteFooter/>\n  </div>;\n}
