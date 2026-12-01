//! Multi-agent chat: runs several headless Claude Code sessions in parallel
//! inside the project folder and streams their output to the UI.
//!
//! Each agent is one `claude -p` process per message. The conversation is
//! continued with `--resume <session_id>`, so an agent keeps its own memory
//! while other agents work at the same time.

use std::collections::HashMap;
use std::sync::Arc;

use serde::Serialize;
use tauri::ipc::Channel;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::Mutex;

use crate::error::{InstallerError, Result};

#[derive(Clone, Serialize)]
#[serde(tag = "event", content = "data", rename_all = "camelCase")]
pub enum AgentEvent {
    /// Claude Code session started (or resumed).
    #[serde(rename_all = "camelCase")]
    Session { session_id: String },
    /// A piece of assistant text.
    Text { text: String },
    /// The agent is calling a tool (Studio MCP, file edit, ...).
    Tool { name: String, detail: String },
    /// The turn is finished.
    #[serde(rename_all = "camelCase")]
    Done { session_id: Option<String>, is_error: bool },
    /// The process could not run or printed an error.
    Error { message: String },
}

/// Running agent processes, keyed by the UI's agent id.
#[derive(Default)]
pub struct AgentsState {
    children: Arc<Mutex<HashMap<String, tokio::process::Child>>>,
}

impl AgentsState {
    /// True while at least one agent process is running.
    pub fn any_running(&self) -> bool {
        match self.children.try_lock() {
            Ok(guard) => !guard.is_empty(),
            Err(_) => true,
        }
    }

    /// Kill every agent (called when the window closes).
    pub fn kill_all_sync(&self) {
        if let Ok(mut guard) = self.children.try_lock() {
            for (_, child) in guard.iter_mut() {
                let _ = child.start_kill();
            }
            guard.clear();
        }
    }
}

/// Rules given to every agent so several of them can work at the same time
/// in one project without waiting for, or breaking, each other.
const PARALLEL_RULES: &str = "You are one of several AI agents working at the same time in this Roblox project. \
The other agents are independent: never wait for them, never ask about them, never undo their work. \
Only change what your own task needs. Always re-read a file right before editing it and make small targeted edits, \
never rewrite a whole file, because another agent may have just changed it. \
If a file changed in a way you did not expect, keep the other agent's changes and apply yours on top. \
Do not run git commands that change history or discard files (no reset, checkout, stash, clean). \
Roblox Studio is shared and runs one playtest at a time. Before starting a playtest, run exactly `mkdir .vaiana/playtest-lock`: \
if it succeeds the playtest is yours; if the folder already exists another agent is testing, so do not start, stop or touch the playtest, \
work on something else (edit-mode screen_capture does not need the lock) and try again later. \
When your test is over, or if anything fails, stop the playtest and run exactly `rmdir .vaiana/playtest-lock`. Keep playtests under 2 minutes. \
You must check your work visually as described in the vaiana-visual-check skill: screenshots for anything visible, \
a short playtest with simulated player input for anything that runs, video_capture only for motion, and read the console. \
Prefix any temporary instance you create in Studio with your task name so it cannot collide. \
Project notes shared with the user live in the `notes/` folder (Markdown): read the ones that concern your task, \
and when you make an important decision or finish a feature, add one short dated line to `notes/journal.md`.";

/// Extra rules given to agents when Blender is installed on this computer.
const BLENDER_RULES: &str = " Blender is installed and available as the `blender` command. \
For any 3D model made in Blender, follow the vaiana-blender-models skill: write a Python script in `blender/scripts/<name>.py` that starts from an empty scene, \
builds the model with bpy (stylized low-poly, 1 Blender unit = 1 stud, bevelled edges, a small color palette, moving parts as separate objects with their origin on the pivot), \
exports it to `blender/exports/<name>.fbx` and renders a preview to `blender/exports/<name>.png`. \
Run it with `blender --background --python blender/scripts/<name>.py`, read the output, open the preview image and improve the script until it looks good. \
Only use bpy and the Python standard library in these scripts, never network or system calls. \
To bring the FBX into Studio, load the official rbx-import-asset skill (get_roblox_skill) and upload it with open_cloud_invoke then insert_asset. \
If the upload is refused, tell the user to allow it in Studio > Assistant settings > MCP Permissions (asset scopes and the blender/exports folder), \
or as a fallback to use File > Import 3D with the full path of the FBX.";

/// Locate the Blender executable: PATH first, then the standard install folders.
pub fn find_blender() -> Option<std::path::PathBuf> {
    let lookup = if cfg!(target_os = "windows") { "where" } else { "which" };
    let mut cmd = std::process::Command::new(lookup);
    cmd.arg("blender");
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    if let Ok(output) = cmd.output() {
        if output.status.success() {
            if let Some(line) = String::from_utf8_lossy(&output.stdout).lines().next() {
                let path = std::path::PathBuf::from(line.trim());
                if path.is_file() {
                    return Some(path);
                }
            }
        }
    }

    let exe = if cfg!(target_os = "windows") { "blender.exe" } else { "blender" };
    let mut roots: Vec<std::path::PathBuf> = Vec::new();
    for var in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(dir) = std::env::var(var) {
            roots.push(std::path::Path::new(&dir).join("Blender Foundation"));
            roots.push(
                std::path::Path::new(&dir).join("Steam").join("steamapps").join("common"),
            );
        }
    }
    // Newest version folder first ("Blender 4.5" > "Blender 4.2").
    for root in roots {
        let Ok(entries) = std::fs::read_dir(&root) else { continue };
        let mut dirs: Vec<std::path::PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.file_name()
                    .map(|n| n.to_string_lossy().to_lowercase().starts_with("blender"))
                    .unwrap_or(false)
            })
            .collect();
        dirs.sort();
        dirs.reverse();
        for dir in dirs {
            let candidate = dir.join(exe);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    let mac = std::path::Path::new("/Applications/Blender.app/Contents/MacOS/Blender");
    if mac.is_file() {
        return Some(mac.to_path_buf());
    }
    None
}

/// Path of the Blender executable, or null when Blender is not installed.
#[tauri::command]
pub async fn detect_blender() -> Result<Option<String>> {
    let found = tokio::task::spawn_blocking(find_blender)
        .await
        .map_err(|e| InstallerError::Custom(e.to_string()))?;
    Ok(found.map(|p| p.to_string_lossy().to_string()))
}

/// A playtest lock older than this is considered abandoned (agent crashed or was stopped).
const PLAYTEST_LOCK_MAX_AGE: std::time::Duration = std::time::Duration::from_secs(10 * 60);

/// Makes sure `.vaiana/` exists (so `mkdir .vaiana/playtest-lock` is atomic) and
/// removes a playtest lock left behind by an agent that is no longer running.
fn prepare_playtest_lock(project_path: &str, no_agent_running: bool) {
    let vaiana_dir = std::path::Path::new(project_path).join(".vaiana");
    let _ = std::fs::create_dir_all(&vaiana_dir);
    let lock = vaiana_dir.join("playtest-lock");
    let Ok(meta) = std::fs::metadata(&lock) else { return };
    let too_old = meta
        .modified()
        .ok()
        .and_then(|t| t.elapsed().ok())
        .map(|age| age > PLAYTEST_LOCK_MAX_AGE)
        .unwrap_or(false);
    if no_agent_running || too_old {
        let _ = std::fs::remove_dir_all(&lock);
    }
}

fn claude_command() -> tokio::process::Command {
    // On Windows `claude` is usually a .cmd shim, which CreateProcess cannot
    // start directly — go through cmd.exe. The prompt is sent on stdin, so no
    // user text ever reaches the command line.
    #[cfg(target_os = "windows")]
    {
        let mut cmd = tokio::process::Command::new("cmd.exe");
        cmd.args(["/C", "claude"]);
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        cmd
    }
    #[cfg(not(target_os = "windows"))]
    {
        tokio::process::Command::new("claude")
    }
}

/// Start a CLI that may be a .cmd shim on Windows (npm installs), without a console window.
fn cli_command(program: &str) -> tokio::process::Command {
    #[cfg(target_os = "windows")]
    {
        let mut cmd = tokio::process::Command::new("cmd.exe");
        cmd.args(["/C", program]);
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        cmd
    }
    #[cfg(not(target_os = "windows"))]
    {
        tokio::process::Command::new(program)
    }
}

/// True when `program` is found in PATH (or the standard tool folders).
fn command_exists(program: &str) -> bool {
    let lookup = if cfg!(target_os = "windows") { "where" } else { "which" };
    let mut cmd = std::process::Command::new(lookup);
    cmd.arg(program);
    if let Some(path) = crate::commands::setup::augmented_path() {
        cmd.env("PATH", path);
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Engines {
    claude: bool,
    codex: bool,
    gemini: bool,
}

/// Which agent engines are installed on this computer.
#[tauri::command]
pub async fn detect_engines() -> Result<Engines> {
    tokio::task::spawn_blocking(|| Engines {
        claude: command_exists("claude"),
        codex: command_exists("codex"),
        gemini: command_exists("gemini"),
    })
    .await
    .map_err(|e| InstallerError::Custom(e.to_string()))
}

/// Model names are passed on the command line: keep them to a safe alphabet.
fn is_safe_model(model: &str) -> bool {
    !model.is_empty()
        && model.len() <= 64
        && model
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.' || c == '_' || c == '[' || c == ']')
}

fn is_safe_session_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Short human-readable summary of a tool call's input.
fn tool_detail(input: &serde_json::Value) -> String {
    for key in ["file_path", "path", "command", "description", "pattern", "code"] {
        if let Some(s) = input.get(key).and_then(|v| v.as_str()) {
            let line = s.lines().next().unwrap_or("");
            let short: String = line.chars().take(120).collect();
            return short;
        }
    }
    String::new()
}

/// Turn one stream-json line from Claude Code into UI events.
fn parse_line(line: &str) -> Vec<AgentEvent> {
    let mut out = Vec::new();
    let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else {
        return out;
    };
    match v.get("type").and_then(|t| t.as_str()) {
        Some("system") => {
            if let Some(id) = v.get("session_id").and_then(|s| s.as_str()) {
                out.push(AgentEvent::Session { session_id: id.to_string() });
            }
        }
        Some("assistant") => {
            let blocks = v
                .pointer("/message/content")
                .and_then(|c| c.as_array())
                .cloned()
                .unwrap_or_default();
            for block in blocks {
                match block.get("type").and_then(|t| t.as_str()) {
                    Some("text") => {
                        if let Some(text) = block.get("text").and_then(|t| t.as_str()) {
                            if !text.trim().is_empty() {
                                out.push(AgentEvent::Text { text: text.to_string() });
                            }
                        }
                    }
                    Some("tool_use") => {
                        let name = block
                            .get("name")
                            .and_then(|n| n.as_str())
                            .unwrap_or("tool")
                            .to_string();
                        let detail = block.get("input").map(tool_detail).unwrap_or_default();
                        out.push(AgentEvent::Tool { name, detail });
                    }
                    _ => {}
                }
            }
        }
        Some("result") => {
            let is_error = v.get("is_error").and_then(|b| b.as_bool()).unwrap_or(false);
            if is_error {
                if let Some(msg) = v.get("result").and_then(|r| r.as_str()) {
                    out.push(AgentEvent::Error { message: msg.to_string() });
                }
            }
            out.push(AgentEvent::Done {
                session_id: v.get("session_id").and_then(|s| s.as_str()).map(String::from),
                is_error,
            });
        }
        _ => {}
    }
    out
}

/// Turn one `codex exec --json` line into UI events.
fn parse_codex_line(line: &str) -> Vec<AgentEvent> {
    let mut out = Vec::new();
    let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else {
        return out;
    };
    match v.get("type").and_then(|t| t.as_str()) {
        Some("thread.started") => {
            if let Some(id) = v.get("thread_id").and_then(|s| s.as_str()) {
                out.push(AgentEvent::Session { session_id: id.to_string() });
            }
        }
        Some("item.completed") => {
            let item = &v["item"];
            match item.get("type").and_then(|t| t.as_str()) {
                Some("agent_message") | Some("assistant_message") => {
                    if let Some(text) = item.get("text").and_then(|t| t.as_str()) {
                        if !text.trim().is_empty() {
                            out.push(AgentEvent::Text { text: text.to_string() });
                        }
                    }
                }
                Some("command_execution") => out.push(AgentEvent::Tool {
                    name: "commande".into(),
                    detail: item.get("command").and_then(|c| c.as_str()).unwrap_or("").chars().take(120).collect(),
                }),
                Some("file_change") => out.push(AgentEvent::Tool {
                    name: "fichier".into(),
                    detail: item
                        .pointer("/changes/0/path")
                        .and_then(|c| c.as_str())
                        .unwrap_or("")
                        .to_string(),
                }),
                Some("mcp_tool_call") => out.push(AgentEvent::Tool {
                    name: format!(
                        "mcp__{}__{}",
                        item.get("server").and_then(|c| c.as_str()).unwrap_or("mcp"),
                        item.get("tool").and_then(|c| c.as_str()).unwrap_or("tool")
                    ),
                    detail: String::new(),
                }),
                _ => {}
            }
        }
        Some("turn.failed") | Some("error") => {
            let msg = v
                .pointer("/error/message")
                .or_else(|| v.get("message"))
                .and_then(|m| m.as_str())
                .unwrap_or("Codex a rencontré une erreur")
                .to_string();
            out.push(AgentEvent::Error { message: msg });
        }
        _ => {}
    }
    out
}

/// Gemini CLI streams assistant text in chunks: they are joined into one message.
#[derive(Default)]
struct GeminiParser {
    text: String,
}

impl GeminiParser {
    fn flush(&mut self, out: &mut Vec<AgentEvent>) {
        if !self.text.trim().is_empty() {
            out.push(AgentEvent::Text { text: std::mem::take(&mut self.text) });
        }
        self.text.clear();
    }

    fn feed(&mut self, line: &str) -> Vec<AgentEvent> {
        let mut out = Vec::new();
        let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else {
            return out;
        };
        match v.get("type").and_then(|t| t.as_str()) {
            Some("init") => {
                if let Some(id) = v.get("session_id").and_then(|s| s.as_str()) {
                    out.push(AgentEvent::Session { session_id: id.to_string() });
                }
            }
            Some("message") => {
                if v.get("role").and_then(|r| r.as_str()) == Some("assistant") {
                    if let Some(text) = v.get("content").and_then(|c| c.as_str()) {
                        self.text.push_str(text);
                    }
                }
            }
            Some("tool_use") => {
                self.flush(&mut out);
                out.push(AgentEvent::Tool {
                    name: v.get("tool_name").and_then(|n| n.as_str()).unwrap_or("outil").to_string(),
                    detail: v.get("parameters").map(tool_detail).unwrap_or_default(),
                });
            }
            Some("error") => {
                self.flush(&mut out);
                let msg = v
                    .get("message")
                    .and_then(|m| m.as_str())
                    .unwrap_or("Gemini a rencontré une erreur")
                    .to_string();
                out.push(AgentEvent::Error { message: msg });
            }
            Some("result") => self.flush(&mut out),
            _ => {}
        }
        out
    }
}

/// Send one message to an agent and stream the answer.
/// Returns when the agent has finished its turn.
#[tauri::command]
pub async fn agent_send(
    agent_id: String,
    project_path: String,
    prompt: String,
    session_id: Option<String>,
    engine: Option<String>,
    model: Option<String>,
    on_event: Channel<AgentEvent>,
    state: tauri::State<'_, AgentsState>,
) -> Result<()> {
    let engine = engine.unwrap_or_else(|| "claude".into());
    let model = model.filter(|m| is_safe_model(m));
    let session_id = session_id.filter(|id| is_safe_session_id(id));
    let project_path = crate::util::expand_tilde(&project_path);
    let children = state.children.clone();

    if children.lock().await.contains_key(&agent_id) {
        return Err(InstallerError::Custom("This agent is already working".into()));
    }

    let blender = tokio::task::spawn_blocking(find_blender).await.ok().flatten();
    let mut allowed = String::from(
        "mcp__roxlit,mcp__Roblox_Studio,Skill,Bash(git status:*),Bash(git diff:*),Bash(git log:*),\
Bash(mkdir .vaiana/playtest-lock),Bash(rmdir .vaiana/playtest-lock)",
    );
    prepare_playtest_lock(&project_path, children.lock().await.is_empty());
    let mut rules = String::from(PARALLEL_RULES);
    if blender.is_some() {
        allowed.push_str(",Bash(blender --background --python blender/scripts/:*)");
        rules.push_str(BLENDER_RULES);
    }

    let mut prompt = prompt;
    let mut cmd = match engine.as_str() {
        "codex" => {
            // Codex and Gemini read AGENTS.md / GEMINI.md themselves; the shared
            // rules go at the top of the first message of the conversation.
            if session_id.is_none() {
                prompt = format!("{rules}\n\n---\n\n{prompt}");
            }
            let mut cmd = cli_command("codex");
            cmd.args(["exec", "--json", "--full-auto", "--skip-git-repo-check"]);
            if let Some(m) = model.as_deref() {
                cmd.args(["--model", m]);
            }
            if let Some(id) = session_id.as_deref() {
                cmd.args(["resume", id]);
            }
            cmd.arg("-");
            cmd
        }
        "gemini" => {
            if session_id.is_none() {
                prompt = format!("{rules}\n\n---\n\n{prompt}");
            }
            let mut cmd = cli_command("gemini");
            cmd.args(["--output-format", "stream-json", "--approval-mode", "auto_edit"]);
            if let Some(m) = model.as_deref() {
                cmd.args(["--model", m]);
            }
            if let Some(id) = session_id.as_deref() {
                cmd.args(["--resume", id]);
            }
            cmd
        }
        _ => {
            let mut cmd = claude_command();
            cmd.args([
                "-p",
                "--output-format",
                "stream-json",
                "--verbose",
                "--permission-mode",
                "acceptEdits",
                "--allowedTools",
                allowed.as_str(),
                "--append-system-prompt",
                rules.as_str(),
            ]);
            if let Some(m) = model.as_deref() {
                cmd.args(["--model", m]);
            }
            // Project-scoped MCP servers are not auto-trusted in headless mode:
            // pass the project's .mcp.json explicitly so Studio tools are available.
            let mcp_config = std::path::Path::new(&project_path).join(".mcp.json");
            if mcp_config.exists() {
                cmd.arg("--mcp-config").arg(&mcp_config);
            }
            if let Some(id) = session_id.as_deref() {
                cmd.args(["--resume", id]);
            }
            cmd
        }
    };
    // Give the agent a PATH that contains the tools even when they were
    // installed after the app started (Git, Node.js, Claude Code) and Blender.
    {
        let mut paths = crate::commands::setup::tool_dirs();
        if let Some(dir) = blender.as_deref().and_then(|p| p.parent()) {
            paths.insert(0, dir.to_path_buf());
        }
        if let Some(current) = std::env::var_os("PATH") {
            paths.extend(std::env::split_paths(&current));
        }
        if let Ok(joined) = std::env::join_paths(paths) {
            cmd.env("PATH", joined);
        }
    }
    cmd.current_dir(&project_path)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);

    let engine_name = match engine.as_str() {
        "codex" => "Codex",
        "gemini" => "Gemini CLI",
        _ => "Claude Code",
    };
    let mut child = cmd.spawn().map_err(|e| {
        InstallerError::Custom(format!(
            "{engine_name} ne démarre pas ({e}). Vérifie qu'il est installé et connecté."
        ))
    })?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(prompt.as_bytes()).await?;
        stdin.shutdown().await?;
    }
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    children.lock().await.insert(agent_id.clone(), child);

    let stderr_task = tokio::spawn(async move {
        let mut collected = String::new();
        if let Some(stderr) = stderr {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if collected.len() < 2000 {
                    collected.push_str(&line);
                    collected.push('\n');
                }
            }
        }
        collected
    });

    let mut got_done = false;
    let mut gemini = GeminiParser::default();
    let mut last_session: Option<String> = None;
    if let Some(stdout) = stdout {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let events = match engine.as_str() {
                "codex" => parse_codex_line(&line),
                "gemini" => gemini.feed(&line),
                _ => parse_line(&line),
            };
            for event in events {
                if let AgentEvent::Session { session_id } = &event {
                    last_session = Some(session_id.clone());
                }
                if matches!(event, AgentEvent::Done { .. }) {
                    got_done = true;
                }
                let _ = on_event.send(event);
            }
        }
    }

    // The process is finished (or was killed by agent_stop, which already removed it).
    let child = children.lock().await.remove(&agent_id);
    let stopped_by_user = child.is_none();
    let mut exit_ok = false;
    if let Some(mut child) = child {
        exit_ok = child.wait().await.map(|s| s.success()).unwrap_or(false);
    }
    let stderr_text = stderr_task.await.unwrap_or_default();
    let mut tail = Vec::new();
    gemini.flush(&mut tail);
    for event in tail {
        let _ = on_event.send(event);
    }

    // Codex and Gemini have no final "result" event with a status: their end
    // of stream is the end of the turn.
    if !got_done && engine != "claude" && !stopped_by_user && exit_ok {
        let _ = on_event.send(AgentEvent::Done { session_id: last_session.clone(), is_error: false });
        got_done = true;
    }

    if !got_done {
        if !stopped_by_user && !stderr_text.trim().is_empty() {
            let _ = on_event.send(AgentEvent::Error { message: stderr_text.trim().to_string() });
        }
        let _ = on_event.send(AgentEvent::Done { session_id: None, is_error: !stopped_by_user });
    }
    Ok(())
}

/// Stop an agent that is currently working.
#[tauri::command]
pub async fn agent_stop(agent_id: String, state: tauri::State<'_, AgentsState>) -> Result<()> {
    if let Some(mut child) = state.children.lock().await.remove(&agent_id) {
        let _ = child.kill().await;
    }
    Ok(())
}

// ─── Git checkpoints ─────────────────────────────────────────────────────────

async fn git(project_path: &str, args: &[&str]) -> Result<(bool, String)> {
    let mut cmd = tokio::process::Command::new("git");
    cmd.args(args).current_dir(project_path);
    if let Some(path) = crate::commands::setup::augmented_path() {
        cmd.env("PATH", path);
    }
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000);
    let output = cmd.output().await.map_err(|e| {
        InstallerError::Custom(format!("Git is not installed or not in PATH ({e})"))
    })?;
    let mut text = String::from_utf8_lossy(&output.stdout).to_string();
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    Ok((output.status.success(), text.trim().to_string()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitInfo {
    is_repo: bool,
    changed_files: usize,
    last_commit: Option<String>,
}

/// Number of modified files and the last checkpoint.
#[tauri::command]
pub async fn git_info(project_path: String) -> Result<GitInfo> {
    let project_path = crate::util::expand_tilde(&project_path);
    let (is_repo, _) = git(&project_path, &["rev-parse", "--is-inside-work-tree"]).await?;
    if !is_repo {
        return Ok(GitInfo { is_repo: false, changed_files: 0, last_commit: None });
    }
    let (_, status) = git(&project_path, &["status", "--porcelain"]).await?;
    let changed_files = status.lines().filter(|l| !l.trim().is_empty()).count();
    let (ok, log) = git(&project_path, &["log", "-1", "--format=%s (%cr)"]).await?;
    Ok(GitInfo {
        is_repo: true,
        changed_files,
        last_commit: if ok && !log.is_empty() { Some(log) } else { None },
    })
}

/// Save every change as one commit ("checkpoint"). Creates the repo if needed.
#[tauri::command]
pub async fn git_checkpoint(project_path: String, message: String) -> Result<String> {
    let project_path = crate::util::expand_tilde(&project_path);
    let (is_repo, _) = git(&project_path, &["rev-parse", "--is-inside-work-tree"]).await?;
    if !is_repo {
        let (ok, out) = git(&project_path, &["init"]).await?;
        if !ok {
            return Err(InstallerError::Custom(out));
        }
    }
    let (ok, out) = git(&project_path, &["add", "-A"]).await?;
    if !ok {
        return Err(InstallerError::Custom(out));
    }
    let (_, status) = git(&project_path, &["status", "--porcelain"]).await?;
    if status.trim().is_empty() {
        return Ok("Nothing to save".into());
    }
    let message = if message.trim().is_empty() { "Checkpoint" } else { message.trim() };
    let (ok, out) = git(
        &project_path,
        &[
            "-c", "user.name=Roxlit",
            "-c", "user.email=roxlit@localhost",
            "commit", "-m", message,
        ],
    )
    .await?;
    if !ok {
        return Err(InstallerError::Custom(out));
    }
    Ok("Saved".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_stream_json() {
        let init = r#"{"type":"system","subtype":"init","session_id":"abc-123"}"#;
        assert!(matches!(&parse_line(init)[..], [AgentEvent::Session { session_id }] if session_id == "abc-123"));

        let msg = r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Salut"},{"type":"tool_use","name":"mcp__roxlit__run_code","input":{"code":"print(1)\nprint(2)"}}]}}"#;
        let events = parse_line(msg);
        assert!(matches!(&events[0], AgentEvent::Text { text } if text == "Salut"));
        assert!(matches!(&events[1], AgentEvent::Tool { name, detail } if name == "mcp__roxlit__run_code" && detail == "print(1)"));

        let done = r#"{"type":"result","is_error":false,"result":"ok","session_id":"abc-123"}"#;
        assert!(matches!(&parse_line(done)[..], [AgentEvent::Done { is_error: false, .. }]));

        assert!(parse_line("not json").is_empty());
    }

    #[test]
    fn clears_abandoned_playtest_lock() {
        let dir = std::env::temp_dir().join(format!("vaiana-lock-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.to_string_lossy().to_string();
        prepare_playtest_lock(&path, false);
        let lock = dir.join(".vaiana").join("playtest-lock");
        std::fs::create_dir(&lock).unwrap();
        // Another agent is running and the lock is fresh: keep it.
        prepare_playtest_lock(&path, false);
        assert!(lock.exists());
        // Nobody is running: the lock is abandoned.
        prepare_playtest_lock(&path, true);
        assert!(!lock.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn parses_codex_and_gemini_streams() {
        let started = r#"{"type":"thread.started","thread_id":"0199a213-81c0"}"#;
        assert!(matches!(&parse_codex_line(started)[..], [AgentEvent::Session { session_id }] if session_id == "0199a213-81c0"));
        let msg = r#"{"type":"item.completed","item":{"id":"item_3","type":"agent_message","text":"Fini"}}"#;
        assert!(matches!(&parse_codex_line(msg)[..], [AgentEvent::Text { text }] if text == "Fini"));
        let cmd = r#"{"type":"item.completed","item":{"type":"command_execution","command":"ls"}}"#;
        assert!(matches!(&parse_codex_line(cmd)[..], [AgentEvent::Tool { detail, .. }] if detail == "ls"));

        let mut g = GeminiParser::default();
        assert!(matches!(&g.feed(r#"{"type":"init","session_id":"s1","model":"gemini"}"#)[..], [AgentEvent::Session { .. }]));
        assert!(g.feed(r#"{"type":"message","role":"assistant","content":"Bon","delta":true}"#).is_empty());
        assert!(g.feed(r#"{"type":"message","role":"assistant","content":"jour","delta":true}"#).is_empty());
        let end = g.feed(r#"{"type":"result","status":"success"}"#);
        assert!(matches!(&end[..], [AgentEvent::Text { text }] if text == "Bonjour"));
    }

    #[test]
    fn accepts_only_safe_models() {
        assert!(is_safe_model("opus"));
        assert!(is_safe_model("claude-sonnet-5-5"));
        assert!(is_safe_model("gemini-3.5-flash"));
        assert!(!is_safe_model("opus && del"));
        assert!(!is_safe_model(""));
    }

    #[test]
    fn rejects_bad_session_ids() {
        assert!(is_safe_session_id("0a1b-22"));
        assert!(!is_safe_session_id("x & calc"));
        assert!(!is_safe_session_id(""));
    }
}
