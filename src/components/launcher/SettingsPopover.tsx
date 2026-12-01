import { useState, useRef, useEffect } from "react";
import { Settings } from "lucide-react";

const DELAY_OPTIONS = [
  { value: 0, label: "Immediate" },
  { value: 1, label: "1 day" },
  { value: 3, label: "3 days" },
  { value: 7, label: "7 days" },
  { value: 14, label: "14 days" },
];

interface SettingsPopoverProps {
  updateDelayDays: number;
  onUpdateDelayChange: (days: number) => void;
}

export function SettingsPopover({
  updateDelayDays,
  onUpdateDelayChange,
}: SettingsPopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-white/[0.05] hover:text-zinc-200"
        title="Réglages"
      >
        <Settings className="h-4 w-4" />
      </button>

      {open && (
        <div className="absolute bottom-0 left-full z-30 ml-3 w-52 rounded-xl border border-white/10 bg-[#121519] p-3 shadow-2xl">
          <label className="block text-xs font-medium text-zinc-400">
            Délai des mises à jour
          </label>
          <select
            value={updateDelayDays}
            onChange={(e) => {
              onUpdateDelayChange(Number(e.target.value));
              setOpen(false);
            }}
            className="mt-1.5 w-full rounded-md border border-white/10 bg-white/[0.03] px-2 py-1.5 text-xs text-zinc-300 outline-none focus:border-emerald-500/50"
          >
            {DELAY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
