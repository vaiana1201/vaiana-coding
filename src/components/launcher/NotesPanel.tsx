import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, FileText, Loader2, Plus, Save } from "lucide-react";

interface NoteInfo {
  name: string;
  modified: number;
}

/** Notes in the project's notes/ folder, shared with the agents. */
export function NotesPanel({ projectPath, visible }: { projectPath: string; visible: boolean }) {
  const [notes, setNotes] = useState<NoteInfo[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const dirty = content !== saved;
  const saveTimer = useRef<number | undefined>(undefined);

  async function refresh() {
    try {
      setNotes(await invoke<NoteInfo[]>("list_notes", { projectPath }));
    } catch {
      setNotes([]);
    }
  }

  // Agents write notes too: refresh when the page is shown and every few seconds while it is.
  useEffect(() => {
    if (!visible) return;
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectPath, visible]);

  async function open(name: string) {
    if (dirty && current) await save();
    try {
      const text = await invoke<string>("read_note", { projectPath, name });
      setCurrent(name);
      setContent(text);
      setSaved(text);
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  }

  async function save() {
    if (!current) return;
    setBusy(true);
    try {
      await invoke("write_note", { projectPath, name: current, content });
      setSaved(content);
      setError(null);
      refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  // Autosave 1.5 s after the last keystroke.
  useEffect(() => {
    if (!dirty || !current) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(save, 1500);
    return () => window.clearTimeout(saveTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  async function create() {
    const name = newName.trim();
    if (!name) return;
    try {
      const file = await invoke<string>("write_note", { projectPath, name, content: `# ${name}\n\n` });
      setCreating(false);
      setNewName("");
      await refresh();
      await open(file);
    } catch (err) {
      setError(String(err));
    }
  }

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="flex w-56 shrink-0 flex-col rounded-xl border border-[#1c2026] bg-[#101317]">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
          <span className="text-xs font-semibold text-zinc-200">Notes</span>
          <button
            onClick={() => setCreating(true)}
            className="rounded-md p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200"
            title="Nouvelle note"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        {creating && (
          <div className="border-b border-white/[0.06] p-2">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") create();
                if (e.key === "Escape") setCreating(false);
              }}
              placeholder="Nom de la note"
              className="w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/40"
            />
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-1">
          {notes.length === 0 && !creating && (
            <p className="px-2 py-3 text-[11px] leading-relaxed text-zinc-500">
              Pas encore de note. Les agents notent ici leurs décisions (journal.md), et tu peux écrire tes idées pour
              qu'ils s'en servent.
            </p>
          )}
          {notes.map((note) => (
            <button
              key={note.name}
              onClick={() => open(note.name)}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                current === note.name ? "bg-emerald-500/10 text-emerald-200" : "text-zinc-300 hover:bg-white/[0.04]"
              }`}
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <span className="truncate">{note.name.replace(/\.md$/i, "")}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col rounded-xl border border-[#1c2026] bg-[#101317]">
        {current ? (
          <>
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2">
              <span className="truncate text-xs font-semibold text-zinc-200">{current}</span>
              <span className="ml-auto flex items-center gap-1 text-[11px] text-zinc-500">
                {busy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : dirty ? (
                  <Save className="h-3 w-3" />
                ) : (
                  <Check className="h-3 w-3 text-emerald-400" />
                )}
                {busy ? "Enregistrement…" : dirty ? "Modifié" : "Enregistré"}
              </span>
            </div>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed text-zinc-200 outline-none select-text"
              spellCheck={false}
            />
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-zinc-500">
            Choisis une note ou crée-en une. Elles sont dans le dossier <code className="mx-1">notes/</code> du jeu,
            et les agents peuvent les lire et les compléter.
          </div>
        )}
        {error && <p className="border-t border-white/[0.06] px-3 py-2 text-[11px] text-red-400">{error}</p>}
      </div>
    </div>
  );
}
