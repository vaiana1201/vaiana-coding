import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { GitCommitHorizontal, History, Loader2, Rocket, Undo2, Wrench } from "lucide-react";

interface VersionEntry {
  hash: string;
  short: string;
  message: string;
  when: string;
  tags: string[];
}

interface Versions {
  isRepo: boolean;
  branch: string;
  changedFiles: number;
  hotfix: { fromBranch: string; release: string } | null;
  entries: VersionEntry[];
}

/** History of the game: automatic saves, releases, and fixing a published release. */
export function VersionsPanel({ projectPath, visible }: { projectPath: string; visible: boolean }) {
  const [data, setData] = useState<Versions | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [releaseLabel, setReleaseLabel] = useState("");

  async function refresh() {
    try {
      setData(await invoke<Versions>("list_versions", { projectPath }));
    } catch (err) {
      setMessage({ text: String(err), error: true });
    }
  }

  useEffect(() => {
    if (!visible) return;
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectPath, visible]);

  async function run(key: string, fn: () => Promise<string>) {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    try {
      setMessage({ text: await fn(), error: false });
    } catch (err) {
      setMessage({ text: String(err), error: true });
    } finally {
      setBusy(null);
      refresh();
    }
  }

  const releases = data?.entries.filter((e) => e.tags.some((t) => /^v\d+$/.test(t))) ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {data?.hotfix && (
        <div className="flex shrink-0 items-center gap-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3">
          <Wrench className="h-4 w-4 shrink-0 text-amber-300" />
          <div className="min-w-0 flex-1 text-xs leading-relaxed text-amber-100/90">
            <b>Correctif de {data.hotfix.release} en cours.</b> Le jeu dans Studio est revenu à cette version : demande
            aux agents de corriger le bug, publie sur Roblox, puis reviens à ton travail en cours.
          </div>
          <button
            onClick={() =>
              run("finish", async () => {
                const name = await invoke<string>("finish_hotfix", { projectPath });
                return `Correctif enregistré comme ${name} et ajouté à ton travail en cours.`;
              })
            }
            disabled={busy !== null}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
          >
            {busy === "finish" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
            Revenir au travail en cours
          </button>
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-[#1c2026] bg-[#101317] p-3">
        <div className="mr-2 text-xs text-zinc-400">
          {data?.isRepo
            ? data.changedFiles > 0
              ? `${data.changedFiles} fichier(s) pas encore sauvegardé(s)`
              : "Tout est sauvegardé"
            : "Pas encore de sauvegarde"}
        </div>
        <button
          onClick={() =>
            run("save", async () => {
              const r = await invoke<string>("git_checkpoint", {
                projectPath,
                message: `Sauvegarde ${new Date().toLocaleString()}`,
              });
              return r === "Saved" ? "Sauvegardé." : "Rien de nouveau à sauvegarder.";
            })
          }
          disabled={busy !== null}
          className="flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.06] disabled:opacity-50"
        >
          {busy === "save" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitCommitHorizontal className="h-3.5 w-3.5" />}
          Sauvegarder maintenant
        </button>
        <div className="ml-auto flex items-center gap-2">
          <input
            value={releaseLabel}
            onChange={(e) => setReleaseLabel(e.target.value)}
            placeholder="Nom de la mise à jour (ex : Boutique de fruits)"
            className="w-72 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-emerald-500/40"
          />
          <button
            onClick={() =>
              run("release", async () => {
                const name = await invoke<string>("create_release", { projectPath, label: releaseLabel });
                setReleaseLabel("");
                return `Release ${name} créée : c'est la version que tu viens de publier sur Roblox.`;
              })
            }
            disabled={busy !== null || !!data?.hotfix}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400 disabled:opacity-40"
            title="À faire juste après avoir publié le jeu sur Roblox"
          >
            {busy === "release" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
            Marquer comme publiée
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`shrink-0 rounded-lg border px-3 py-2 text-xs ${
            message.error
              ? "border-red-500/20 bg-red-500/[0.05] text-red-300"
              : "border-emerald-500/20 bg-emerald-500/[0.05] text-emerald-200"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_280px] gap-3">
        <div className="flex min-h-0 flex-col rounded-xl border border-[#1c2026] bg-[#101317]">
          <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2 text-xs font-semibold text-zinc-200">
            <History className="h-3.5 w-3.5 text-zinc-500" />
            Historique
            {data?.branch && <span className="font-normal text-zinc-500">· {data.branch}</span>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {data?.entries.length === 0 && (
              <p className="p-3 text-xs text-zinc-500">
                Aucune sauvegarde pour l'instant. Chaque tâche terminée par un agent est sauvegardée automatiquement.
              </p>
            )}
            {data?.entries.map((entry) => (
              <div key={entry.hash} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
                <span className="font-mono text-[10px] text-zinc-600">{entry.short}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-zinc-300">{entry.message}</span>
                {entry.tags
                  .filter((t) => /^v\d+$/.test(t))
                  .map((t) => (
                    <span key={t} className="rounded-full bg-emerald-500/15 px-1.5 text-[10px] font-semibold text-emerald-300">
                      {t}
                    </span>
                  ))}
                <span className="shrink-0 text-[10px] text-zinc-600">{entry.when}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded-xl border border-[#1c2026] bg-[#101317]">
          <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2 text-xs font-semibold text-zinc-200">
            <Rocket className="h-3.5 w-3.5 text-zinc-500" />
            Versions publiées
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
            {releases.length === 0 && (
              <p className="p-2 text-[11px] leading-relaxed text-zinc-500">
                Quand tu publies le jeu sur Roblox, clique sur « Marquer comme publiée ». Si un bug arrive en ligne, tu
                pourras revenir à cette version pour la corriger sans perdre ton travail en cours.
              </p>
            )}
            {releases.map((entry) => {
              const tag = entry.tags.find((t) => /^v\d+$/.test(t)) ?? "";
              return (
                <div key={entry.hash} className="rounded-lg border border-white/[0.06] p-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-500/15 px-1.5 text-[10px] font-semibold text-emerald-300">
                      {tag}
                    </span>
                    <span className="truncate text-xs text-zinc-300">{entry.message.replace(/^Release : /, "")}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-[10px] text-zinc-600">{entry.when}</span>
                    <button
                      onClick={() =>
                        run("fix", async () => {
                          await invoke<string>("start_hotfix", { projectPath, release: tag });
                          return `Le jeu est revenu à ${tag}. Ton travail en cours est sauvegardé à part. Corrige, publie, puis clique sur « Revenir au travail en cours ».`;
                        })
                      }
                      disabled={busy !== null || !!data?.hotfix}
                      className="flex items-center gap-1 rounded-md border border-amber-400/25 px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amber-400/10 disabled:opacity-40"
                      title="Revenir à cette version pour corriger un bug du jeu en ligne"
                    >
                      <Wrench className="h-3 w-3" />
                      Corriger
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
