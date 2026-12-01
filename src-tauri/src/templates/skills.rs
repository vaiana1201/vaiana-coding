//! Claude Code skills written into every project (`.claude/skills/<name>/SKILL.md`).
//!
//! Skills are loaded automatically by Claude Code when their description matches
//! the task, unlike the `.roxlit/context/*.md` packs that the agent had to
//! remember to open. Every generated skill is prefixed with `vaiana-` so the
//! user's own skills in the same folder are never touched.

use std::fs;
use std::path::Path;

use super::context_packs;

/// Bump when any skill content changes so existing projects get the new version.
pub const SKILLS_VERSION: &str = "1";

const VERSION_FILE: &str = ".vaiana-skills-version";

/// Skills written from scratch for Vaiana Coding (markdown with frontmatter).
const NEW_SKILLS: &[(&str, &str)] = &[
    ("vaiana-visual-check", include_str!("skills/vaiana-visual-check.md")),
    ("vaiana-ui", include_str!("skills/vaiana-ui.md")),
    ("vaiana-map-building", include_str!("skills/vaiana-map-building.md")),
    ("vaiana-blender-models", include_str!("skills/vaiana-blender-models.md")),
    ("vaiana-assets-textures", include_str!("skills/vaiana-assets-textures.md")),
    ("vaiana-animation-vfx-sound", include_str!("skills/vaiana-animation-vfx-sound.md")),
    ("vaiana-monetization", include_str!("skills/vaiana-monetization.md")),
    ("vaiana-game-loops", include_str!("skills/vaiana-game-loops.md")),
    ("vaiana-combat", include_str!("skills/vaiana-combat.md")),
    ("vaiana-performance", include_str!("skills/vaiana-performance.md")),
    ("vaiana-luau-style", include_str!("skills/vaiana-luau-style.md")),
    ("vaiana-admin-console", include_str!("skills/vaiana-admin-console.md")),
];

/// The older context packs, turned into skills: (name, description, content).
fn pack_skills() -> Vec<(&'static str, &'static str, &'static str)> {
    vec![
        (
            "vaiana-datastore",
            "Use when saving or loading player data with DataStoreService - throttling limits, pcall and retries, UpdateAsync, session locking, autosave and BindToClose.",
            context_packs::datastore(),
        ),
        (
            "vaiana-remote-events",
            "Use when creating RemoteEvents or RemoteFunctions or any client/server communication - validation, rate limiting and security.",
            context_packs::remote_events(),
        ),
        (
            "vaiana-player-lifecycle",
            "Use when handling PlayerAdded, CharacterAdded, respawn, death, leaving and server shutdown (BindToClose).",
            context_packs::player_lifecycle(),
        ),
        (
            "vaiana-workspace-physics",
            "Use when working with parts, CFrame, terrain, collision groups, constraints, physics or vehicles.",
            context_packs::workspace_physics(),
        ),
        (
            "vaiana-replication",
            "Use when deciding what runs on the server or client, what replicates, FilteringEnabled rules and RunContext.",
            context_packs::replication(),
        ),
        (
            "vaiana-services-reference",
            "Use to check Roblox service properties, enums and valid value ranges before setting them.",
            context_packs::services_reference(),
        ),
        (
            "vaiana-studio-ui",
            "Use BEFORE telling the user where to find anything in Roblox Studio (panels, menus, buttons, Output, testing modes) - the Studio interface changed and memory of it is outdated.",
            context_packs::studio_ui(),
        ),
        (
            "vaiana-roxlit-mcp",
            "Use when calling the roxlit MCP tools (run_code, run_test, get_logs, backups, telemetry) and to choose between them and the Roblox_Studio MCP tools.",
            context_packs::mcp_tools(),
        ),
    ]
}

fn write_skill(skills_dir: &Path, name: &str, content: &str) -> std::io::Result<()> {
    let dir = skills_dir.join(name);
    fs::create_dir_all(&dir)?;
    fs::write(dir.join("SKILL.md"), content)
}

/// Writes (or overwrites) every Vaiana skill in `<project>/.claude/skills/`.
pub fn write_skills(project_root: &Path) -> std::io::Result<()> {
    let skills_dir = project_root.join(".claude").join("skills");
    fs::create_dir_all(&skills_dir)?;

    for (name, content) in NEW_SKILLS {
        write_skill(&skills_dir, name, content)?;
    }
    for (name, description, body) in pack_skills() {
        let content = format!("---\nname: {name}\ndescription: {description}\n---\n\n{body}");
        write_skill(&skills_dir, name, &content)?;
    }

    fs::write(skills_dir.join(VERSION_FILE), SKILLS_VERSION)
}

/// Writes the skills only when they are missing or older than `SKILLS_VERSION`.
pub fn ensure_skills(project_root: &Path) {
    let version_file = project_root
        .join(".claude")
        .join("skills")
        .join(VERSION_FILE);
    let current = fs::read_to_string(&version_file).unwrap_or_default();
    if current.trim() != SKILLS_VERSION {
        let _ = write_skills(project_root);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_skill_has_valid_frontmatter() {
        for (name, content) in NEW_SKILLS {
            assert!(content.starts_with("---\n"), "{name}: missing frontmatter");
            let end = content[4..].find("\n---").expect("frontmatter end") + 4;
            let front = &content[..end];
            assert!(front.contains(&format!("name: {name}\n")), "{name}: name mismatch");
            assert!(front.contains("description: "), "{name}: missing description");
        }
        for (name, description, _) in pack_skills() {
            assert!(name.starts_with("vaiana-"));
            assert!(!description.contains('\n'));
        }
    }

    #[test]
    fn writes_and_skips_when_current() {
        let dir = std::env::temp_dir().join(format!("vaiana-skills-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        ensure_skills(&dir);
        let skill = dir.join(".claude/skills/vaiana-ui/SKILL.md");
        assert!(skill.exists());
        // A user edit survives while the version is current.
        fs::write(&skill, "edited").unwrap();
        ensure_skills(&dir);
        assert_eq!(fs::read_to_string(&skill).unwrap(), "edited");
        let _ = fs::remove_dir_all(&dir);
    }
}
