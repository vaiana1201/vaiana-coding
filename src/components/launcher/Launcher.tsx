import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Bot,
  Check,
  ChevronDown,
  Code2,
  ExternalLink,
  Gamepad2,
  History,
  Loader2,
  NotebookPen,
  Play,
  Plus,
  Square,
  TerminalSquare,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { LogTerminal } from "./LogTerminal";
import { UpdateBanner } from "./UpdateBanner";
import { McpBanner, useMcpBanner } from "./McpBanner";
import { SettingsPopover } from "./SettingsPopover";
import { AgentsPanel } from "./AgentsPanel";
import { PlacesPanel } from "./PlacesPanel";
import { NotesPanel } from "./NotesPanel";
import { VersionsPanel } from "./VersionsPanel";
import { RoxlitIcon } from "../ToolIcons";
import { TOOL_OPTIONS } from "@/lib/types";
import type { ProjectEntry, RojoStatus, UpdateInfo } from "@/lib/types";

async function openExternal(url: string) {
  try {
    await openUrl(url);
  } catch {
    try {
      await invoke("open_url_fallback", { url });
    } catch {
      window.open(url, "_blank");
    }
  }
}

interface LauncherProps {
  projectName: string;
  projectPath: string;
  aiTool: string;
  rojoStatus: RojoStatus;
  rojoPort: number | null;
  logs: string[];
  error: string | null;
  update: UpdateInfo | null;
  updateDelayDays: number;
  onStartDevelopment: () => void;
  onStopAll: () => void;
  onOpenEditor: () => void;
  onNewProject: () => void;
  onDismissUpdate: () => void;
  onUpdateDelayChange: (days: number) => void;
  allProjects: ProjectEntry[];
  onProjectSwitch: (project: ProjectEntry) => void | Promise<void>;
  onCreateGame: (name: string) => Promise<void>;
}

type View = "agents" | "games" | "notes" | "versions" | "logs";

const NAV: { id: View; label: string; icon: typeof Bot }[] = [
  { id: "agents", label: "Agents", icon: Bot },
  { id: "games", label: "Mes jeux", icon: Gamepad2 },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "versions", label: "Versions", icon: History },
  { id: "logs", label: "Logs", icon: TerminalSquare },
];

function RojoPill({ status, port }: { status: RojoStatus; port: number | null }) {
  const styles: Record<RojoStatus, { dot: string; text: string; label: string }> = {
    stopped: { dot: "bg-zinc-500", text: "text-zinc-400", label: "Rojo arrêté" },
    starting: { dot: "bg-yellow-400 animate-pulse", text: "text-yellow-300", label: "Démarrage…" },
    running: { dot: "bg-emerald-400", text: "text-emerald-300", label: "Synchro active" },
    error: { dot: "bg-red-400", text: "text-red-300", label: "Erreur Rojo" },
  };
  const s = styles[status] ?? styles.stopped;
  return (
    <button
      onClick={() => status === "running" && port && openExternal(`http://localhost:${port}`)}
      className={`flex items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.02] px-3 py-1 text-[11px] ${s.text}`}
      title={status === "running" && port ? `Rojo sur localhost:${port}` : undefined}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </button>
  );
}

export function Launcher({
  projectName,
  projectPath,
  aiTool,
  rojoStatus,
  rojoPort,
  logs,
  error,
  update,
  updateDelayDays,
  onStartDevelopment,
  onStopAll,
  onOpenEditor,
  onNewProject,
  onDismissUpdate,
  onUpdateDelayChange,
  allProjects,
  onProjectSwitch,
  onCreateGame,
}: LauncherProps) {
  const [editorLoading, setEditorLoading] = useState(false);
  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [view, setView] = useState<View>("agents");
  // Every game opened in this session keeps its agents alive (and working) in the background.
  const [openedGames, setOpenedGames] = useState<string[]>([projectPath]);
  useEffect(() => {
    setOpenedGames((list) => (list.includes(projectPath) ? list : [...list, projectPath]));
  }, [projectPath]);
  const mcpBanner = useMcpBanner();
  const projectDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getVersion().then(setAppVersion).catch(() => {});
  }, []);

  // Silently configure Studio MCP on every launch — idempotent, no user action needed
  useEffect(() => {
    invoke("setup_studio_mcp", { aiTool: aiTool, projectPath: projectPath }).catch(() => {});
  }, [aiTool, projectPath]);

  useEffect(() => {
    if (!projectDropdownOpen) return;
    function handleClick(e: MouseEvent) {
      if (projectDropdownRef.current && !projectDropdownRef.current.contains(e.target as Node)) {
        setProjectDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [projectDropdownOpen]);

  const toolName = TOOL_OPTIONS.find((t) => t.id === aiTool)?.name ?? "your AI tool";
  const isRunning = rojoStatus === "running" || rojoStatus === "starting";

  function handleOpenEditor() {
    if (editorLoading) return;
    setEditorLoading(true);
    onOpenEditor();
    setTimeout(() => setEditorLoading(false), 3000);
  }

  return (
    <motion.div
      className="flex min-h-0 flex-1"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      {/* Sidebar */}
      <aside className="flex w-[68px] shrink-0 flex-col items-center gap-1 border-r border-white/[0.06] bg-black/40 py-3">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400/25 to-emerald-600/10 text-emerald-300 ring-1 ring-emerald-400/20">
          <RoxlitIcon className="h-5 w-5" />
        </div>
        {NAV.map((item) => {
          const Icon = item.icon;
          const isActive = view === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              className={`group relative flex w-[56px] flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-colors ${
                isActive ? "bg-white/[0.07] text-zinc-100" : "text-zinc-500 hover:bg-white/[0.03] hover:text-zinc-300"
              }`}
            >
              {isActive && <span className="absolute -left-[6px] top-2 bottom-2 w-[3px] rounded-r bg-emerald-400" />}
              <Icon className={`h-[18px] w-[18px] ${isActive ? "text-emerald-300" : ""}`} />
              {item.label}
            </button>
          );
        })}

        <div className="mt-auto flex flex-col items-center gap-3 pb-1">
          <button
            onClick={onNewProject}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-white/[0.05] hover:text-zinc-200"
            title="Nouveau projet"
          >
            <Plus className="h-4 w-4" />
          </button>
          <SettingsPopover updateDelayDays={updateDelayDays} onUpdateDelayChange={onUpdateDelayChange} />
          <button
            onClick={() => openExternal("https://github.com/vaiana1201/vaiana-coding")}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-white/[0.05] hover:text-zinc-200"
            title="Dépôt GitHub"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
          {appVersion && <span className="text-[9px] text-zinc-600">v{appVersion}</span>}
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.06),transparent_55%)]">
        {/* Top bar */}
        <header className="flex shrink-0 items-center gap-3 border-b border-white/[0.06] px-4 py-2.5">
          <div className="relative" ref={projectDropdownRef}>
            <button
              onClick={() => setProjectDropdownOpen(!projectDropdownOpen)}
              className="flex items-center gap-2.5 rounded-lg px-2 py-1 transition-colors hover:bg-white/[0.04]"
              title={projectPath}
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.05] text-zinc-300">
                <Gamepad2 className="h-4 w-4" />
              </div>
              <div className="text-left">
                <div className="flex items-center gap-1 text-sm font-semibold text-zinc-100">
                  {projectName}
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${projectDropdownOpen ? "rotate-180" : ""}`}
                  />
                </div>
                <div className="max-w-[260px] truncate font-mono text-[10px] text-zinc-500">{projectPath}</div>
              </div>
            </button>

            {projectDropdownOpen && (
              <div className="absolute left-0 top-full z-20 mt-1 w-80 rounded-xl border border-white/10 bg-[#121519] p-1 shadow-2xl">
                {allProjects.map((project) => {
                  const isActive = project.path === projectPath;
                  const projToolName = TOOL_OPTIONS.find((t) => t.id === project.aiTool)?.name ?? project.aiTool;
                  return (
                    <button
                      key={project.path}
                      onClick={() => {
                        if (!isActive) onProjectSwitch(project);
                        setProjectDropdownOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                        isActive ? "bg-emerald-500/[0.07]" : "hover:bg-white/[0.04]"
                      }`}
                    >
                      <div className="w-4 shrink-0">{isActive && <Check className="h-3.5 w-3.5 text-emerald-400" />}</div>
                      <div className="min-w-0 flex-1">
                        <div className={`text-sm font-medium ${isActive ? "text-emerald-300" : "text-zinc-200"}`}>
                          {project.name}
                        </div>
                        <div className="truncate text-[11px] text-zinc-500">
                          {project.path} · {projToolName}
                        </div>
                      </div>
                    </button>
                  );
                })}
                <button
                  onClick={() => {
                    setProjectDropdownOpen(false);
                    setView("games");
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-white/[0.06] px-3 py-2 text-xs text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                  Gérer mes jeux
                </button>
              </div>
            )}
          </div>

          <RojoPill status={rojoStatus} port={rojoPort} />

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={handleOpenEditor}
              disabled={editorLoading}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-white/[0.06] disabled:opacity-50"
              title={`Ouvrir dans ${toolName}`}
            >
              {editorLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Code2 className="h-3.5 w-3.5" />}
              Éditeur
            </button>
            {!isRunning ? (
              <button
                onClick={onStartDevelopment}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-black shadow-[0_4px_20px_-6px_rgba(16,185,129,0.6)] transition-colors hover:bg-emerald-400"
              >
                <Play className="h-3.5 w-3.5" />
                Start
              </button>
            ) : (
              <button
                onClick={onStopAll}
                disabled={rojoStatus === "starting"}
                className="flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-1.5 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-60"
              >
                {rojoStatus === "starting" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Square className="h-3.5 w-3.5" />
                )}
                {rojoStatus === "starting" ? "Démarrage…" : "Stop"}
              </button>
            )}
          </div>
        </header>

        {/* Banners */}
        {(update || mcpBanner.show || error) && (
          <div className="flex shrink-0 flex-col gap-2 px-4 pt-3">
            {update && <UpdateBanner update={update} onDismiss={onDismissUpdate} />}
            {mcpBanner.show && <McpBanner onDismiss={mcpBanner.dismiss} />}
            {error && (
              <div className="rounded-lg border border-red-500/20 bg-red-500/[0.05] px-3 py-2 text-xs text-red-400">
                {error}
              </div>
            )}
          </div>
        )}

        {/* Views — all stay mounted so agent conversations survive view changes. */}
        <div className="flex min-h-0 flex-1 flex-col p-4">
          {openedGames.map((path) => (
            <div
              key={path}
              className={`min-h-0 flex-1 flex-col ${view === "agents" && path === projectPath ? "flex" : "hidden"}`}
            >
              <AgentsPanel projectPath={path} rojoStatus={path === projectPath ? rojoStatus : "stopped"} />
            </div>
          ))}

          <div className={`min-h-0 flex-1 flex-col ${view === "notes" ? "flex" : "hidden"}`}>
            <NotesPanel key={projectPath} projectPath={projectPath} visible={view === "notes"} />
          </div>

          <div className={`min-h-0 flex-1 flex-col ${view === "versions" ? "flex" : "hidden"}`}>
            <VersionsPanel key={projectPath} projectPath={projectPath} visible={view === "versions"} />
          </div>

          <div className={`min-h-0 flex-1 flex-col ${view === "games" ? "flex" : "hidden"}`}>
            <h2 className="mb-3 text-sm font-semibold text-zinc-200">Mes jeux</h2>
            <PlacesPanel
              activePath={projectPath}
              fallbackProjects={allProjects}
              isRunning={isRunning}
              onSwitch={onProjectSwitch}
              onStart={onStartDevelopment}
              onCreateGame={onCreateGame}
              onOpened={() => setView("agents")}
            />
          </div>

          <div className={`min-h-0 flex-1 flex-col ${view === "logs" ? "flex" : "hidden"}`}>
            <LogTerminal logs={logs} />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
