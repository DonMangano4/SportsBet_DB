"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const result = mode === "login"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
    setBusy(false);
    if (result.error) return setMessage(result.error.message);
    if (mode === "signup" && !result.data.session) {
      return setMessage("Compte créé. Confirmez votre adresse e-mail avant de vous connecter.");
    }
    window.location.assign("/");
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <span className="auth-kicker">MATCHLENS BETA</span>
        <h1>{mode === "login" ? "Connexion" : "Créer un compte"}</h1>
        <p>Accédez aux combinés, aux statistiques et à l’historique complet.</p>
        <form onSubmit={submit}>
          <label>E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Mot de passe<input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button type="submit" disabled={busy}>{busy ? "Chargement…" : mode === "login" ? "Se connecter" : "Créer mon compte"}</button>
        </form>
        {message && <p className="auth-message">{message}</p>}
        <button className="auth-switch" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
          {mode === "login" ? "Pas encore membre ? Créer un compte" : "Déjà membre ? Se connecter"}
        </button>
        <small>Les paris sportifs comportent un risque de perte. Réservé aux personnes majeures.</small>
      </section>
    </main>
  );
}

