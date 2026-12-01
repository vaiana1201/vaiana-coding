import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Bot,
  Box,
  Brush,
  Clapperboard,
  GitCommitHorizontal,
  LayoutGrid,
  Loader2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Send,
  Shapes,
  Square,
  Wrench,
  X,
} from "lucide-react";
import { MAX_AGENTS, useAgents } from "@/hooks/useAgents";
import type { Agent } from "@/hooks/useAgents";
import type { RojoStatus } from "@/lib/types";

interface GitInfo {
  isRepo: boolean;
  changedFiles: number;
  lastCommit: string | null;
}

const PLAYTEST_PROMPT = `Fais un playtest automatique du jeu dans Roblox Studio avec les outils MCP (suis le skill vaiana-visual-check) :
1. Lance le playtest.
2. Joue comme un joueur (déplacements, clics sur l'interface) et prends des captures.
3. Lis la console de Studio.
4. Pour chaque erreur, warning ou problème visuel lié à nos scripts, trouve la cause et corrige le fichier.
5. Relance le playtest pour vérifier.
Répète jusqu'à ce qu'il n'y ait plus de problème (5 tours maximum), puis arrête le playtest et résume ce que tu as corrigé.`;

/** Starters that prefill the focused agent's message box. */
const PRESETS: { label: string; icon: typeof MapIcon; text: string; blender?: boolean }[] = [
  {
    label: "Map",
    icon: MapIcon,
    text: "Construis cette map (suis le skill vaiana-map-building, vérifie avec des captures sous plusieurs angles) : ",
  },
  {
    label: "Interface",
    icon: LayoutGrid,
    text: "Crée cette interface propre, animée, avec des sons et qui marche sur téléphone (suis le skill vaiana-ui, montre-moi des captures) : ",
  },
  {
    label: "Modèle 3D",
    icon: Shapes,
    text: "Crée ce modèle 3D et place-le dans Workspace, puis montre-moi une capture : ",
  },
  {
    label: "Texture",
    icon: Brush,
    text: "Génère cette texture ou ce matériau avec les outils de Studio et applique-le (suis le skill vaiana-assets-textures) : ",
  },
  {
    label: "Animation",
    icon: Clapperboard,
    text: "Crée cette animation avec VFX et sons, et vérifie-la en vidéo (suis le skill vaiana-animation-vfx-sound) : ",
  },
  {
    label: "Blender",
    icon: Box,
    blender: true,
    text: "Modélise ceci dans Blender (suis le skill vaiana-blender-models), regarde l'aperçu, puis importe-le dans Studio : ",
  },
];

type Columns = "auto" | 1 | 2 | 3;

function gridColumns(count: number, columns: Columns): number {
  if (columns !== "auto") return Math.min(columns, Math.max(count, 1));
  if (count <= 1) return 1;
  if (count <= 4) return 2;
  return 3;
}

interface AgentsPanelProps {
  projectPath: string;
  rojoStatus: RojoStatus;
}

export function AgentsPanel({ projectPath, rojoStatus }: AgentsPanelProps) {
  const { agents, activeId, setActiveId, addAgent, removeAgent, send, stop } =
    useAgents(projectPath);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [columns, setColumns] = useState<Columns>("auto");
  const [maximized, setMaximized] = useState<string | null>(null);
  const [git, setGit] = useState<GitInfo | null>(null);
  const [gitBusy, setGitBusy] = useState(false);
  const [gitNote, setGitNote] = useState<string | null>(null);
  // undefined = still checking, null = not installed, string = path of blender.exe
  const [blender, setBlender] = useState<string | null | undefined>(undefined);
  const inputs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const active = agents.find((a) => a.id === activeId) ?? agents[0];
  const busyCount = agents.filter((a) => a.busy).length;
  const playtester = agents.find((a) => a.playtesting) ?? null;
  const shown = maximized ? agents.filter((a) => a.id === maximized) : agents;
  const cols = gridColumns(shown.length, columns);
  const rows = Math.ceil(shown.length / cols);

  async function refreshGit() {
    try {
      setGit(await invoke<GitInfo>("git_info", { projectPath }));
    } catch {
      setGit(null);
    }
  }

  useEffect(() => {
    refreshGit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectPath, busyCount]);

  useEffect(() => {
    invoke<string | null>("detect_blender")
      .then(setBlender)
      .catch(() => setBlender(null));
  }, []);

  // A maximized agent that was closed: go back to the grid.
  useEffect(() => {
    if (maximized && !agents.some((a) => a.id === maximized)) setMaximized(null);
  }, [agents, maximized]);

  function setDraft(id: string, text: string) {
    setDrafts((d) => ({ ...d, [id]: text }));
  }

  function handleSend(agent: Agent) {
    const text = drafts[agent.id] ?? "";
    if (agent.busy || !text.trim()) return;
    send(agent.id, text);
    setDraft(agent.id, "");
  }

  function applyPreset(text: string) {
    setDraft(active.id, text);
    requestAnimationFrame(() => inputs.current[active.id]?.focus());
  }

  async function handleCheckpoint() {
    if (gitBusy) return;
    setGitBusy(true);
    setGitNote(null);
    try {
      const stamp = new Date().toLocaleString();
      const result = await invoke<string>("git_checkpoint", {
        projectPath,
        message: `Checkpoint ${stamp}`,
      });
      setGitNote(result === "Saved" ? "Sauvegardé" : "Rien à sauvegarder");
    } catch (err) {
      setGitNote(String(err));
    } finally {
      setGitBusy(false);
      refreshGit();
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button
          onClick={addAgent}
          disabled={agents.length >= MAX_AGENTS}
          className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-emerald-400 disabled:opacity-40"
          title="Ajouter un agent qui travaille en parallèle"
        >
          <Plus className="h-3.5 w-3.5" />
          Agent
        </button>

        <div className="flex items-center rounded-lg border border-white/[0.07] bg-white/[0.02] p-0.5">
          {(["auto", 1, 2, 3] as const).map((c) => (
            <button
              key={c}
              onClick={() => {
                setColumns(c);
                setMaximized(null);
              }}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                columns === c && !maximized
                  ? "bg-white/10 text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
              title={c === "auto" ? "Grille automatique" : `${c} colonne(s)`}
            >
              {c === "auto" ? "Auto" : c}
            </button>
          ))}
        </div>

        <div className="mx-1 h-5 w-px bg-white/[0.07]" />

        <button
          onClick={() => send(active.id, PLAYTEST_PROMPT, { playtest: true })}
          disabled={active.busy || playtester !== null}
          className="flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-white/[0.06] disabled:opacity-40"
          title={
            playtester
              ? `${playtester.name} fait déjà un playtest (un seul à la fois dans Studio)`
              : `${active.name} lance le jeu, joue, lit les erreurs et corrige`
          }
        >
          <Play className="h-3.5 w-3.5 text-emerald-400" />
          Playtest auto
        </button>

        {PRESETS.map((preset) => {
          const Icon = preset.icon;
          const disabled = preset.blender && !blender;
          return (
            <button
              key={preset.label}
              onClick={() => applyPreset(preset.text)}
              disabled={disabled}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-40 ${
                preset.blender
                  ? "border-orange-400/25 bg-orange-400/[0.07] text-orange-200 hover:bg-orange-400/15"
                  : "border-white/[0.07] bg-white/[0.02] text-zinc-300 hover:bg-white/[0.06]"
              }`}
              title={
                disabled
                  ? "Blender n'est pas installé sur ce PC : installe-le depuis blender.org puis relance l'app"
                  : `Prépare la demande dans ${active.name} : complète puis envoie`
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {preset.label}
            </button>
          );
        })}

        <button
          onClick={handleCheckpoint}
          disabled={gitBusy}
          className="ml-auto flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-white/[0.06] disabled:opacity-40"
          title={`Enregistre l'état actuel du projet dans Git — ${
            gitNote ??
            (git === null
              ? "Git introuvable"
              : !git.isRepo
                ? "pas encore de sauvegarde"
                : `${git.changedFiles} fichier(s) modifié(s)${git.lastCommit ? ` · dernier : ${git.lastCommit}` : ""}`)
          }`}
        >
          {gitBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <GitCommitHorizontal className="h-3.5 w-3.5" />
          )}
          {gitNote ?? "Sauvegarder"}
          {!gitNote && git?.isRepo && git.changedFiles > 0 && (
            <span className="rounded-full bg-emerald-500/20 px-1.5 text-[10px] font-semibold text-emerald-300">
              {git.changedFiles}
            </span>
          )}
        </button>
      </div>

      {rojoStatus !== "running" && (
        <div className="shrink-0 rounded-lg border border-yellow-500/15 bg-yellow-500/[0.04] px-3 py-2 text-xs text-yellow-300/80">
          Rojo est arrêté : clique sur « Start » en haut pour que le travail des agents arrive dans Studio.
        </div>
      )}

      {/* Agent grid */}
      <div
        className="grid min-h-0 flex-1 gap-3"
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
        }}
      >
        {shown.map((agent) => (
          <AgentPane
            key={agent.id}
            agent={agent}
            focused={agent.id === active.id}
            maximized={maximized === agent.id}
            canMaximize={agents.length > 1}
            draft={drafts[agent.id] ?? ""}
            onDraft={(text) => setDraft(agent.id, text)}
            onFocus={() => setActiveId(agent.id)}
            onSend={() => handleSend(agent)}
            onStop={() => stop(agent.id)}
            onClose={() => removeAgent(agent.id)}
            onToggleMaximize={() => setMaximized(maximized === agent.id ? null : agent.id)}
            inputRef={(el) => {
              inputs.current[agent.id] = el;
            }}
          />
        ))}
      </div>
    </div>
  );
}

interface AgentPaneProps {
  agent: Agent;
  focused: boolean;
  maximized: boolean;
  canMaximize: boolean;
  draft: string;
  onDraft: (text: string) => void;
  onFocus: () => void;
  onSend: () => void;
  onStop: () => void;
  onClose: () => void;
  onToggleMaximize: () => void;
  inputRef: (el: HTMLTextAreaElement | null) => void;
}

function AgentPane({
  agent,
  focused,
  maximized,
  canMaximize,
  draft,
  onDraft,
  onFocus,
  onSend,
  onStop,
  onClose,
  onToggleMaximize,
  inputRef,
}: AgentPaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [agent.messages.length, agent.busy]);

  return (
    <div
      onMouseDown={onFocus}
      className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-[#101317] transition-colors ${
        focused
          ? "border-emerald-500/40 shadow-[0_0_0_1px_rgba(16,185,129,0.15),0_8px_30px_-12px_rgba(16,185,129,0.25)]"
          : "border-[#1c2026]"
      }`}
    >
      {/* Header */}
      <div
        onDoubleClick={canMaximize ? onToggleMaximize : undefined}
        className="flex shrink-0 items-center gap-2 border-b border-white/[0.06] px-3 py-2"
      >
        <div
          className={`flex h-6 w-6 items-center justify-center rounded-md ${
            agent.busy ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.05] text-zinc-400"
          }`}
        >
          {agent.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bot className="h-3.5 w-3.5" />}
        </div>
        <span className="text-xs font-semibold text-zinc-200">{agent.name}</span>
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] ${
            agent.playtesting
              ? "bg-sky-500/15 text-sky-300"
              : agent.busy
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-white/[0.05] text-zinc-500"
          }`}
        >
          {agent.playtesting ? "Playtest" : agent.busy ? "Travaille" : "Prêt"}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          {agent.busy && (
            <button
              onClick={onStop}
              className="rounded-md p-1 text-red-400/80 transition-colors hover:bg-red-500/10 hover:text-red-300"
              title="Arrêter cet agent"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          )}
          {canMaximize && (
            <button
              onClick={onToggleMaximize}
              className="rounded-md p-1 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
              title={maximized ? "Revenir à la grille" : "Agrandir"}
            >
              {maximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            onClick={onClose}
            className="rounded-md p-1 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-red-400"
            title="Fermer cet agent"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Conversation */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3 select-text">
        {agent.messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
              <Bot className="h-5 w-5" />
            </div>
            <p className="max-w-xs text-xs leading-relaxed text-zinc-500">
              Dis à {agent.name} ce que tu veux dans ton jeu. Il code, agit dans Studio et vérifie son travail en
              playtest. Ajoute d'autres agents pour lancer plusieurs tâches en même temps.
            </p>
          </div>
        )}
        {agent.messages.map((message, index) => {
          if (message.role === "user") {
            return (
              <div key={index} className="flex justify-end">
                <div className="max-w-[88%] whitespace-pre-wrap rounded-xl rounded-br-sm bg-emerald-500/15 px-3 py-2 text-[13px] text-emerald-50">
                  {message.text}
                </div>
              </div>
            );
          }
          if (message.role === "tool") {
            return (
              <div key={index} className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-500">
                <Wrench className="h-3 w-3 shrink-0" />
                <span className="truncate">{message.text}</span>
              </div>
            );
          }
          if (message.role === "error") {
            return (
              <div
                key={index}
                className="whitespace-pre-wrap rounded-lg border border-red-500/20 bg-red-500/[0.05] px-3 py-2 text-xs text-red-400"
              >
                {message.text}
              </div>
            );
          }
          return (
            <div
              key={index}
              className="max-w-[94%] whitespace-pre-wrap rounded-xl rounded-bl-sm bg-white/[0.04] px-3 py-2 text-[13px] leading-relaxed text-zinc-200"
            >
              {message.text}
            </div>
          );
        })}
        {agent.busy && (
          <div className="flex items-center gap-2 text-[11px] text-zinc-500">
            <Loader2 className="h-3 w-3 animate-spin" />
            {agent.name} travaille...
          </div>
        )}
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-white/[0.06] p-2">
        <div className="flex items-end gap-2 rounded-lg border border-white/[0.07] bg-black/30 p-1.5 focus-within:border-emerald-500/40">
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            rows={2}
            placeholder={`Message pour ${agent.name}…`}
            className="min-h-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-[13px] text-zinc-100 outline-none placeholder:text-zinc-600"
          />
          {agent.busy ? (
            <button
              onClick={onStop}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-red-500/30 bg-red-500/10 text-red-400 transition-colors hover:bg-red-500/20"
              title="Arrêter"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              onClick={onSend}
              disabled={!draft.trim()}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-emerald-500 text-black transition-colors hover:bg-emerald-400 disabled:opacity-30"
              title="Envoyer (Entrée)"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
