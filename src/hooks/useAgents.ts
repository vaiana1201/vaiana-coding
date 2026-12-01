import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, Channel } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

export type AgentEvent =
  | { event: "session"; data: { sessionId: string } }
  | { event: "text"; data: { text: string } }
  | { event: "tool"; data: { name: string; detail: string } }
  | { event: "done"; data: { sessionId: string | null; isError: boolean } }
  | { event: "error"; data: { message: string } };

export interface AgentMessage {
  role: "user" | "assistant" | "tool" | "error";
  text: string;
}

/** Which program runs the agent. */
export type Engine = "claude" | "codex" | "gemini";

export interface Agent {
  id: string;
  name: string;
  engine: Engine;
  /** Model passed to the engine; empty = the engine's default. */
  model: string;
  sessionId: string | null;
  busy: boolean;
  /** True while this agent runs the automatic playtest (Studio is shared). */
  playtesting: boolean;
  /** Stopped by "Pause all": resumed by "Resume". */
  paused: boolean;
  messages: AgentMessage[];
}

export const MAX_AGENTS = 6;
/** Messages kept per agent when saving the conversation. */
const SAVED_MESSAGES = 300;
const RESUME_PROMPT =
  "Reprends la tâche sur laquelle tu travaillais avant la pause, là où tu t'es arrêté.";

let counter = 0;
function newAgent(index: number): Agent {
  counter += 1;
  return {
    id: `agent-${Date.now()}-${counter}`,
    name: `Agent ${index}`,
    engine: "claude",
    model: "",
    sessionId: null,
    busy: false,
    playtesting: false,
    paused: false,
    messages: [],
  };
}

function storageKey(projectPath: string) {
  return `vaiana.agents.${projectPath.toLowerCase()}`;
}

interface Saved {
  agents: Agent[];
  activeId: string;
  nextIndex: number;
}

function load(projectPath: string): Saved | null {
  try {
    const raw = localStorage.getItem(storageKey(projectPath));
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (!Array.isArray(saved.agents) || saved.agents.length === 0) return null;
    const agents = saved.agents.map((a) => ({
      ...newAgent(1),
      ...a,
      // A process never survives an app restart: anything that was running is now paused.
      paused: a.paused || a.busy,
      busy: false,
      playtesting: false,
    }));
    return { agents, activeId: saved.activeId, nextIndex: saved.nextIndex || agents.length + 1 };
  } catch {
    return null;
  }
}

/** Readable name for a tool call, e.g. "mcp__roxlit__run_code" -> "Studio: run_code". */
function toolLabel(name: string, detail: string): string {
  let label = name;
  if (name.startsWith("mcp__")) {
    const parts = name.split("__");
    label = `Studio: ${parts[parts.length - 1]}`;
  }
  return detail ? `${label} — ${detail}` : label;
}

async function notify(title: string, body: string) {
  // Only when the user is not looking at the app.
  if (document.hasFocus() && !document.hidden) return;
  try {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === "granted";
    if (granted) sendNotification({ title, body: body.slice(0, 180) });
  } catch {
    // Notifications are a nice-to-have.
  }
}

export function useAgents(projectPath: string) {
  const [initial] = useState(() => load(projectPath));
  const [agents, setAgents] = useState<Agent[]>(() => initial?.agents ?? [newAgent(1)]);
  const [activeId, setActiveId] = useState<string>(() =>
    initial && initial.agents.some((a) => a.id === initial.activeId)
      ? initial.activeId
      : (initial?.agents[0].id ?? agents[0].id),
  );
  const nextIndexRef = useRef(initial?.nextIndex ?? 2);
  // Latest agents, readable from callbacks without waiting for a render.
  const agentsRef = useRef(agents);
  agentsRef.current = agents;

  // Save the conversations so they survive closing the app.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const data: Saved = {
          agents: agents.map((a) => ({ ...a, messages: a.messages.slice(-SAVED_MESSAGES) })),
          activeId,
          nextIndex: nextIndexRef.current,
        };
        localStorage.setItem(storageKey(projectPath), JSON.stringify(data));
      } catch {
        // Storage full or unavailable: conversations just won't be restored.
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [agents, activeId, projectPath]);

  const patch = useCallback((id: string, fn: (a: Agent) => Agent) => {
    setAgents((list) => list.map((a) => (a.id === id ? fn(a) : a)));
  }, []);

  const push = useCallback(
    (id: string, message: AgentMessage) => {
      patch(id, (a) => ({ ...a, messages: [...a.messages, message] }));
    },
    [patch],
  );

  const addAgent = useCallback(() => {
    setAgents((list) => {
      if (list.length >= MAX_AGENTS) return list;
      const agent = newAgent(nextIndexRef.current++);
      setActiveId(agent.id);
      return [...list, agent];
    });
  }, []);

  const stop = useCallback(async (id: string) => {
    await invoke("agent_stop", { agentId: id }).catch(() => {});
  }, []);

  const removeAgent = useCallback(
    (id: string) => {
      stop(id);
      setAgents((list) => {
        const rest = list.filter((a) => a.id !== id);
        const next = rest.length > 0 ? rest : [newAgent(nextIndexRef.current++)];
        setActiveId((current) => (current === id ? next[0].id : current));
        return next;
      });
    },
    [stop],
  );

  /** Change the engine or the model. A new engine starts a new conversation. */
  const configure = useCallback(
    (id: string, engine: Engine, model: string) => {
      patch(id, (a) => ({
        ...a,
        engine,
        model,
        sessionId: a.engine === engine ? a.sessionId : null,
      }));
    },
    [patch],
  );

  const send = useCallback(
    async (id: string, prompt: string, options?: { playtest?: boolean; silent?: boolean }) => {
      const text = prompt.trim();
      if (!text) return;

      const current = agentsRef.current.find((a) => a.id === id);
      if (!current || current.busy) return;
      const { sessionId, engine, model, name } = current;
      patch(id, (a) => ({
        ...a,
        busy: true,
        paused: false,
        playtesting: options?.playtest ?? false,
        messages: options?.silent ? a.messages : [...a.messages, { role: "user", text }],
      }));

      let lastText = "";
      let failed = false;
      const channel = new Channel<AgentEvent>();
      channel.onmessage = (event) => {
        switch (event.event) {
          case "session":
            patch(id, (a) => ({ ...a, sessionId: event.data.sessionId }));
            break;
          case "text":
            lastText = event.data.text;
            push(id, { role: "assistant", text: event.data.text });
            break;
          case "tool":
            push(id, { role: "tool", text: toolLabel(event.data.name, event.data.detail) });
            break;
          case "error":
            failed = true;
            push(id, { role: "error", text: event.data.message });
            break;
          case "done":
            failed = failed || event.data.isError;
            patch(id, (a) => ({
              ...a,
              busy: false,
              playtesting: false,
              sessionId: event.data.sessionId ?? a.sessionId,
            }));
            break;
        }
      };

      try {
        await invoke("agent_send", {
          agentId: id,
          projectPath,
          prompt: text,
          sessionId,
          engine,
          model: model || null,
          onEvent: channel,
        });
      } catch (err) {
        failed = true;
        push(id, { role: "error", text: String(err) });
      } finally {
        patch(id, (a) => ({ ...a, busy: false, playtesting: false }));
      }

      const wasPaused = agentsRef.current.find((a) => a.id === id)?.paused;
      if (wasPaused) return;
      notify(
        failed ? `${name} a rencontré un problème` : `${name} a fini`,
        lastText || (failed ? "Ouvre Vaiana Coding pour voir l'erreur." : "Sa tâche est terminée."),
      );
      if (!failed) {
        // Automatic save after each finished task, like a checkpoint.
        const summary = text.split("\n")[0].slice(0, 70);
        invoke("git_checkpoint", { projectPath, message: `${name} : ${summary}` }).catch(() => {});
      }
    },
    [projectPath, patch, push],
  );

  /** Stop every working agent and remember them, to resume later. */
  const pauseAll = useCallback(async () => {
    const working = agentsRef.current.filter((a) => a.busy);
    setAgents((list) => list.map((a) => (a.busy ? { ...a, paused: true } : a)));
    await Promise.all(working.map((a) => stop(a.id)));
  }, [stop]);

  /** Restart every paused agent where it stopped. */
  const resumeAll = useCallback(() => {
    for (const agent of agentsRef.current) {
      if (agent.paused && !agent.busy) {
        if (agent.sessionId) {
          send(agent.id, RESUME_PROMPT);
        } else {
          patch(agent.id, (a) => ({ ...a, paused: false }));
        }
      }
    }
  }, [send, patch]);

  return {
    agents,
    activeId,
    setActiveId,
    addAgent,
    removeAgent,
    configure,
    send,
    stop,
    pauseAll,
    resumeAll,
  };
}
