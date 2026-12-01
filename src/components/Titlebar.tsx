import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import { RoxlitIcon } from "./ToolIcons";

interface TitlebarProps {
  title?: string;
}

export function Titlebar({ title = "Vaiana Coding" }: TitlebarProps) {
  const appWindow = getCurrentWindow();

  return (
    <div
      data-tauri-drag-region
      className="flex h-9 shrink-0 items-center border-b border-white/[0.06] bg-black/70 px-3"
    >
      <RoxlitIcon className="h-4 w-4 text-emerald-400" />
      <span className="ml-2 text-xs text-zinc-400">{title}</span>

      <div className="ml-auto flex gap-1">
        <button
          onClick={() => appWindow.minimize()}
          className="flex h-7 w-7 items-center justify-center rounded text-zinc-500 transition-colors hover:bg-white/10 hover:text-zinc-300"
          aria-label="Minimize"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => appWindow.toggleMaximize()}
          className="flex h-7 w-7 items-center justify-center rounded text-zinc-500 transition-colors hover:bg-white/10 hover:text-zinc-300"
          aria-label="Maximize"
        >
          <Square className="h-3 w-3" />
        </button>
        <button
          onClick={() => appWindow.close()}
          className="flex h-7 w-7 items-center justify-center rounded text-zinc-500 transition-colors hover:bg-red-500/20 hover:text-red-400"
          aria-label="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
