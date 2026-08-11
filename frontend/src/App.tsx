import { useState, type FormEvent } from "react";
import { ArrowLeft, Check, ExternalLink, LoaderCircle, Pencil, Search, Save, Users } from "lucide-react";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Card } from "./components/ui/card";
import type { Match, Profile } from "./types";

const fields: { key: keyof Profile; label: string }[] = [
  { key: "services", label: "Services" },
  { key: "industries", label: "Industries" },
  { key: "capabilities", label: "Capabilities" },
  { key: "project_types", label: "Project types" },
  { key: "target_customers", label: "Target customers" },
  { key: "collaborator_types", label: "Collaborator types" },
  { key: "locations", label: "Locations" },
];
// VITE_API_HOST is wired automatically by render.yaml, so the deployed frontend
// finds the API whatever hostname Render assigns it.
const API_BASE =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.VITE_API_HOST ? `https://${import.meta.env.VITE_API_HOST}/api` : "/api");
// Demo affordance only — no discovery logic branches on these.
const EXAMPLES = [
  { label: "Smallwood — architecture, Atlanta", url: "https://smallwood-us.com/about-us/" },
  { label: "IDEO — design consultancy, Cambridge", url: "https://www.ideo.com/about" },
  { label: "AECOM — infrastructure, global", url: "https://aecom.com/about-us/" },
];

export default function App() {
  const [url, setUrl] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [draft, setDraft] = useState<Profile | null>(null);
  const [editing, setEditing] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [view, setView] = useState<"profile" | "leads" | "collaborators">("profile");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function api<T>(path: string, options: RequestInit): Promise<T> {
    const response = await fetch(`${API_BASE}${path}`, { ...options, headers: { "Content-Type": "application/json" } });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.detail || "The request could not be completed.");
    }
    return response.json();
  }

  async function extract(event: FormEvent) {
    event.preventDefault(); setBusy("extract"); setError("");
    try {
      const result = await api<Profile>("/v1/profiles/extract", { method: "POST", body: JSON.stringify({ url }) });
      setProfile(result); setDraft(result); setView("profile");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not extract this profile."); }
    finally { setBusy(null); }
  }

  async function save() {
    if (!profile || !draft) return;
    setBusy("save"); setError("");
    const payload = Object.fromEntries(fields.map(({ key }) => [key, draft[key]]));
    Object.assign(payload, { company_name: draft.company_name, summary: draft.summary });
    try {
      const result = await api<Profile>(`/v1/profiles/${profile.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      setProfile(result); setDraft(result); setEditing(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save the profile."); }
    finally { setBusy(null); }
  }

  async function discover(kind: "leads" | "collaborators") {
    if (!profile) return;
    setBusy(kind); setError(""); setView(kind); setMatches([]);
    try {
      const result = await api<Match[]>(`/v1/profiles/${profile.id}/${kind}/discover`, { method: "POST", body: JSON.stringify({ max_results: 8 }) });
      setMatches(result);
    } catch (reason) { setError(reason instanceof Error ? reason.message : `Could not find ${kind}.`); }
    finally { setBusy(null); }
  }

  function reset() { setProfile(null); setDraft(null); setMatches([]); setView("profile"); setEditing(false); setError(""); }

  if (!profile || !draft) return (
    <div className="app">
      <Header />
      <main className="start">
        <Badge>Company discovery MVP</Badge>
        <h1>Start with a company URL</h1>
        <p>We’ll extract a profile you can edit before searching for leads and collaborators.</p>
        <form className="url-form" onSubmit={extract}>
          <input aria-label="Company URL" type="url" required placeholder="https://example.com/about" value={url} onChange={event => setUrl(event.target.value)} />
          <Button disabled={!!busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <Search size={18} />} Extract profile</Button>
        </form>
        <div className="examples">
          <label htmlFor="example-picker">Or start from an example</label>
          <select id="example-picker" value={EXAMPLES.some(item => item.url === url) ? url : ""} onChange={event => setUrl(event.target.value)}>
            <option value="">Choose a company…</option>
            {EXAMPLES.map(item => <option key={item.url} value={item.url}>{item.label}</option>)}
          </select>
        </div>
        {error && <p className="error">{error}</p>}
      </main>
    </div>
  );

  return (
    <div className="app">
      <Header />
      <main className="workspace">
        <button className="back" onClick={reset}><ArrowLeft size={15} /> New company</button>
        <div className="title-row">
          <div><span className="overline">CUSTOMER PROFILE</span><h1>{profile.company_name}</h1><a href={profile.website_url} target="_blank">{new URL(profile.website_url).hostname} <ExternalLink size={13} /></a></div>
          <div className="actions">
            <Button className="secondary" onClick={() => { setEditing(!editing); setView("profile"); }}><Pencil size={16} /> {editing ? "Cancel" : "Edit profile"}</Button>
            <Button onClick={() => discover("leads")}><Search size={16} /> Find leads</Button>
            <Button className="dark" onClick={() => discover("collaborators")}><Users size={16} /> Find collaborators</Button>
          </div>
        </div>

        {view === "profile" ? (
          <Card className="profile-panel">
            {editing ? <EditProfile draft={draft} setDraft={setDraft} onSave={save} busy={busy === "save"} /> : <ProfileView profile={profile} />}
          </Card>
        ) : (
          <section className="results">
            <div className="results-head"><div><span className="overline">{view.toUpperCase()}</span><h2>{busy ? "Searching and checking websites…" : `${matches.length} potential ${view}`}</h2></div><p>{view === "leads" ? "Potential buyers and projects with intent signals" : "Complementary companies that may deliver work together"}</p></div>
            {busy && <Card className="loading"><LoaderCircle className="spin" /> Searching, normalizing, and enriching results…</Card>}
            {!busy && !matches.length && !error && <Card className="loading">No results met the current filters.</Card>}
            <div className="match-grid">{matches.map(match => <MatchCard key={match.id} match={match} />)}</div>
          </section>
        )}
        {error && <p className="error">{error}</p>}
      </main>
    </div>
  );
}

function Header() { return <header><div className="logo"><span>S</span> Scout</div></header>; }

function ProfileView({ profile }: { profile: Profile }) {
  return <><div className="summary"><span className="overline">SUMMARY</span><p>{profile.summary || "No summary was found. Edit the profile to add one."}</p></div><div className="field-grid">{fields.map(({ key, label }) => <div className="field" key={key}><h3>{label}</h3><div className="tags">{(profile[key] as string[]).map(value => <Badge key={value}>{value}</Badge>)}{!(profile[key] as string[]).length && <span className="empty">None extracted</span>}</div></div>)}</div><div className="sources"><Check size={14} /> Extracted from {profile.source_urls.length} public page{profile.source_urls.length === 1 ? "" : "s"}</div></>;
}

function EditProfile({ draft, setDraft, onSave, busy }: { draft: Profile; setDraft: (profile: Profile) => void; onSave: () => void; busy: boolean }) {
  return <div className="edit-form"><label>Company name<input value={draft.company_name} onChange={e => setDraft({ ...draft, company_name: e.target.value })} /></label><label>Summary<textarea rows={4} value={draft.summary} onChange={e => setDraft({ ...draft, summary: e.target.value })} /></label><div className="edit-grid">{fields.map(({ key, label }) => <label key={key}>{label}<textarea rows={3} value={(draft[key] as string[]).join(", ")} onChange={e => setDraft({ ...draft, [key]: e.target.value.split(",").map(item => item.trim()).filter(Boolean) })} /><small>Comma-separated. Delete a value to remove it.</small></label>)}</div><Button onClick={onSave} disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />} Save profile</Button></div>;
}

function MatchCard({ match }: { match: Match }) {
  return <Card className="match"><div className="match-top"><Badge>{match.collaborator_type || match.entity_type}</Badge><span className="score">{match.match_score}</span></div><h3>{match.name}</h3><p>{match.description || "No additional description was found."}</p><div className="reasons">{match.match_reasons.map(reason => <span key={reason}><Check size={13} />{reason}</span>)}</div>{match.contact_email && <a href={`mailto:${match.contact_email}`}>{match.contact_email}</a>}<a className="visit" href={match.source_url} target="_blank">View evidence <ExternalLink size={13} /></a></Card>;
}
