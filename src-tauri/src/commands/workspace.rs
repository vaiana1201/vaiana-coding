//! Notes shared between the user and the agents (`notes/*.md`) and versions:
//! the Git history of a game, releases (tags) and fixing a published release.

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::{InstallerError, Result};

// ─── Notes ───────────────────────────────────────────────────────────────────

const NOTES_DIR: &str = "notes";

/// A note name is a plain file name: no folders, no "..", ends in .md.
fn note_path(project_path: &str, name: &str) -> Result<PathBuf> {
    let name = name.trim();
    let valid = !name.is_empty()
        && name.len() <= 80
        && !name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
        && !name.starts_with('.');
    if !valid {
        return Err(InstallerError::Custom("Nom de note invalide".into()));
    }
    let file = if name.to_lowercase().ends_with(".md") { name.to_string() } else { format!("{name}.md") };
    Ok(Path::new(&crate::util::expand_tilde(project_path)).join(NOTES_DIR).join(file))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteInfo {
    name: String,
    modified: u64,
}

/// Notes of the project, most recently changed first.
#[tauri::command]
pub async fn list_notes(project_path: String) -> Result<Vec<NoteInfo>> {
    let dir = Path::new(&crate::util::expand_tilde(&project_path)).join(NOTES_DIR);
    let mut notes = Vec::new();
    let Ok(entries) = std::fs::read_dir(&dir) else { return Ok(notes) };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let modified = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            notes.push(NoteInfo { name: name.to_string(), modified });
        }
    }
    notes.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(notes)
}

#[tauri::command]
pub async fn read_note(project_path: String, name: String) -> Result<String> {
    let path = note_path(&project_path, &name)?;
    Ok(std::fs::read_to_string(path).unwrap_or_default())
}

#[tauri::command]
pub async fn write_note(project_path: String, name: String, content: String) -> Result<String> {
    let path = note_path(&project_path, &name)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&path, content)?;
    Ok(path.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_string())
}

// ─── Versions ────────────────────────────────────────────────────────────────

const GIT_USER: [&str; 4] = ["-c", "user.name=Vaiana Coding", "-c", "user.email=vaiana@localhost"];
/// Inside `.git/`: never committed, never touched by Rojo.
const HOTFIX_FILE: &str = "vaiana-hotfix";

async fn git(project_path: &str, args: &[&str]) -> Result<(bool, String)> {
    let mut cmd = tokio::process::Command::new("git");
    cmd.args(args).current_dir(project_path);
    if let Some(path) = crate::commands::setup::augmented_path() {
        cmd.env("PATH", path);
    }
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000);
    let output = cmd
        .output()
        .await
        .map_err(|e| InstallerError::Custom(format!("Git n'est pas installé ({e})")))?;
    let mut text = String::from_utf8_lossy(&output.stdout).to_string();
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    Ok((output.status.success(), text.trim().to_string()))
}

async fn git_ok(project_path: &str, args: &[&str]) -> Result<String> {
    let (ok, out) = git(project_path, args).await?;
    if ok {
        Ok(out)
    } else {
        Err(InstallerError::Custom(out))
    }
}

/// Commit everything (creating the repository if needed). Returns false when there was nothing to save.
async fn save_all(project_path: &str, message: &str) -> Result<bool> {
    let (is_repo, _) = git(project_path, &["rev-parse", "--is-inside-work-tree"]).await?;
    if !is_repo {
        git_ok(project_path, &["init"]).await?;
    }
    git_ok(project_path, &["add", "-A"]).await?;
    let (_, status) = git(project_path, &["status", "--porcelain"]).await?;
    if status.trim().is_empty() {
        return Ok(false);
    }
    let mut args: Vec<&str> = GIT_USER.to_vec();
    args.extend(["commit", "-m", message]);
    git_ok(project_path, &args).await?;
    Ok(true)
}

fn hotfix_file(project_path: &str) -> PathBuf {
    Path::new(project_path).join(".git").join(HOTFIX_FILE)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionEntry {
    hash: String,
    short: String,
    message: String,
    when: String,
    tags: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotfixInfo {
    from_branch: String,
    release: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Versions {
    is_repo: bool,
    branch: String,
    changed_files: usize,
    hotfix: Option<HotfixInfo>,
    entries: Vec<VersionEntry>,
}

/// Parses `git log --format=%H%x1f%h%x1f%s%x1f%cr%x1f%D` output.
fn parse_log(log: &str) -> Vec<VersionEntry> {
    log.lines()
        .filter_map(|line| {
            let parts: Vec<&str> = line.split('\u{1f}').collect();
            if parts.len() < 5 {
                return None;
            }
            let tags = parts[4]
                .split(", ")
                .filter_map(|r| r.strip_prefix("tag: "))
                .map(String::from)
                .collect();
            Some(VersionEntry {
                hash: parts[0].to_string(),
                short: parts[1].to_string(),
                message: parts[2].to_string(),
                when: parts[3].to_string(),
                tags,
            })
        })
        .collect()
}

/// History of the game: latest saves and releases.
#[tauri::command]
pub async fn list_versions(project_path: String) -> Result<Versions> {
    let project_path = crate::util::expand_tilde(&project_path);
    let (is_repo, _) = git(&project_path, &["rev-parse", "--is-inside-work-tree"]).await?;
    if !is_repo {
        return Ok(Versions { is_repo: false, branch: String::new(), changed_files: 0, hotfix: None, entries: vec![] });
    }
    let (_, branch) = git(&project_path, &["rev-parse", "--abbrev-ref", "HEAD"]).await?;
    let (_, status) = git(&project_path, &["status", "--porcelain"]).await?;
    let (ok, log) = git(
        &project_path,
        &["log", "-n", "80", "--format=%H%x1f%h%x1f%s%x1f%cr%x1f%D"],
    )
    .await?;
    let hotfix = std::fs::read_to_string(hotfix_file(&project_path)).ok().and_then(|c| {
        let mut lines = c.lines();
        Some(HotfixInfo { from_branch: lines.next()?.to_string(), release: lines.next()?.to_string() })
    });
    Ok(Versions {
        is_repo: true,
        branch,
        changed_files: status.lines().filter(|l| !l.trim().is_empty()).count(),
        hotfix,
        entries: if ok { parse_log(&log) } else { vec![] },
    })
}

/// Next free release name: v1, v2, ...
async fn next_release_name(project_path: &str) -> Result<String> {
    let (_, tags) = git(project_path, &["tag", "-l", "v*"]).await?;
    let max = tags
        .lines()
        .filter_map(|t| t.trim().strip_prefix('v')?.parse::<u32>().ok())
        .max()
        .unwrap_or(0);
    Ok(format!("v{}", max + 1))
}

/// Saves everything and marks it as a release (the version published on Roblox).
#[tauri::command]
pub async fn create_release(project_path: String, label: String) -> Result<String> {
    let project_path = crate::util::expand_tilde(&project_path);
    let label = if label.trim().is_empty() { "Release".to_string() } else { label.trim().to_string() };
    save_all(&project_path, &format!("Release : {label}")).await?;
    let (has_commit, _) = git(&project_path, &["rev-parse", "HEAD"]).await?;
    if !has_commit {
        return Err(InstallerError::Custom("Rien à publier : le projet est vide".into()));
    }
    let name = next_release_name(&project_path).await?;
    let mut args: Vec<&str> = GIT_USER.to_vec();
    args.extend(["tag", "-a", name.as_str(), "-m", label.as_str()]);
    git_ok(&project_path, &args).await?;
    Ok(name)
}

fn ensure_no_agent_running(agents: &crate::commands::agents::AgentsState) -> Result<()> {
    if agents.any_running() {
        return Err(InstallerError::Custom(
            "Des agents travaillent encore : mets-les en pause avant de changer de version.".into(),
        ));
    }
    Ok(())
}

/// Go back to a release to fix it: current work is saved, then the files of the
/// release come back (Rojo sends them to Studio). Agents then work on the release.
#[tauri::command]
pub async fn start_hotfix(
    project_path: String,
    release: String,
    agents: tauri::State<'_, crate::commands::agents::AgentsState>,
) -> Result<String> {
    let project_path = crate::util::expand_tilde(&project_path);
    ensure_no_agent_running(&agents)?;
    start_hotfix_inner(&project_path, &release).await
}

async fn start_hotfix_inner(project_path: &str, release: &str) -> Result<String> {
    let project_path = project_path.to_string();
    if hotfix_file(&project_path).exists() {
        return Err(InstallerError::Custom("Un correctif est déjà en cours".into()));
    }
    let valid = release.starts_with('v') && release[1..].chars().all(|c| c.is_ascii_digit()) && release.len() > 1;
    if !valid {
        return Err(InstallerError::Custom("Release inconnue".into()));
    }
    save_all(&project_path, "Travail en cours (avant correctif)").await?;
    let branch = git_ok(&project_path, &["rev-parse", "--abbrev-ref", "HEAD"]).await?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let fix_branch = format!("correctif-{release}-{stamp}");
    git_ok(&project_path, &["checkout", "-b", fix_branch.as_str(), release]).await?;
    std::fs::write(hotfix_file(&project_path), format!("{branch}\n{release}\n"))?;
    Ok(fix_branch)
}

/// The fix is done: save it as a new release, go back to the current work and
/// bring the fix into it.
#[tauri::command]
pub async fn finish_hotfix(
    project_path: String,
    agents: tauri::State<'_, crate::commands::agents::AgentsState>,
) -> Result<String> {
    let project_path = crate::util::expand_tilde(&project_path);
    ensure_no_agent_running(&agents)?;
    finish_hotfix_inner(&project_path).await
}

async fn finish_hotfix_inner(project_path: &str) -> Result<String> {
    let project_path = project_path.to_string();
    let info = std::fs::read_to_string(hotfix_file(&project_path))
        .map_err(|_| InstallerError::Custom("Aucun correctif en cours".into()))?;
    let mut lines = info.lines();
    let from_branch = lines.next().unwrap_or("main").to_string();
    let release = lines.next().unwrap_or("").to_string();
    let fix_branch = git_ok(&project_path, &["rev-parse", "--abbrev-ref", "HEAD"]).await?;

    save_all(&project_path, &format!("Correctif de {release}")).await?;
    let fixed_release = next_release_name(&project_path).await?;
    let label = format!("Correctif de {release}");
    let mut tag: Vec<&str> = GIT_USER.to_vec();
    tag.extend(["tag", "-a", fixed_release.as_str(), "-m", label.as_str()]);
    git_ok(&project_path, &tag).await?;

    git_ok(&project_path, &["checkout", from_branch.as_str()]).await?;
    let _ = std::fs::remove_file(hotfix_file(&project_path));
    let mut merge: Vec<&str> = GIT_USER.to_vec();
    merge.extend(["merge", "--no-edit", fix_branch.as_str()]);
    let (merged, out) = git(&project_path, &merge).await?;
    if !merged {
        let _ = git(&project_path, &["merge", "--abort"]).await;
        return Err(InstallerError::Custom(format!(
            "Tu es revenu à ton travail en cours, mais le correctif ({fixed_release}) touche les mêmes lignes que tes changements. \
Demande à un agent : « intègre la branche {fix_branch} dans le travail en cours ». Détail : {}",
            out.lines().last().unwrap_or("")
        )));
    }
    Ok(fixed_release)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn release_fix_and_return_keeps_all_work() {
        let dir = std::env::temp_dir().join(format!("vaiana-versions-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.to_string_lossy().to_string();
        std::fs::write(dir.join("shop.luau"), "price = 10\n").unwrap();
        std::fs::write(dir.join("map.luau"), "size = 1\n").unwrap();
        assert_eq!(create_release(p.clone(), "Boutique".into()).await.unwrap(), "v1");

        // New work after the release, not saved yet.
        std::fs::write(dir.join("map.luau"), "size = 2\n").unwrap();
        start_hotfix_inner(&p, "v1").await.unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("map.luau")).unwrap(), "size = 1\n");
        let versions = list_versions(p.clone()).await.unwrap();
        assert_eq!(versions.hotfix.as_ref().unwrap().release, "v1");

        // Fix the published version.
        std::fs::write(dir.join("shop.luau"), "price = 15\n").unwrap();
        assert_eq!(finish_hotfix_inner(&p).await.unwrap(), "v2");

        // Back on the current work, with the fix brought in.
        assert_eq!(std::fs::read_to_string(dir.join("map.luau")).unwrap(), "size = 2\n");
        assert_eq!(std::fs::read_to_string(dir.join("shop.luau")).unwrap(), "price = 15\n");
        assert!(list_versions(p.clone()).await.unwrap().hotfix.is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn note_names_are_contained() {
        assert!(note_path("/p", "../x").is_err());
        assert!(note_path("/p", "a/b").is_err());
        assert!(note_path("/p", ".hidden").is_err());
        assert!(note_path("/p", "idées").unwrap().ends_with("notes/idées.md"));
        assert!(note_path("/p", "journal.md").unwrap().ends_with("notes/journal.md"));
    }

    #[test]
    fn parses_git_log() {
        let log = "abc\u{1f}ab\u{1f}Release : boutique\u{1f}2 hours ago\u{1f}HEAD -> main, tag: v2, tag: v1\n";
        let entries = parse_log(log);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].tags, vec!["v2", "v1"]);
        assert_eq!(entries[0].message, "Release : boutique");
    }
}
