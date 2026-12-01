/**
 * Compact audio control: a Navbar button (volume icon) that opens a popover with a
 * mute toggle and master/music/effects volume sliders. Adjusting "Effects" previews
 * a dice sound on release so the level is audible.
 */
import { useAudio } from "@/hooks/use-audio";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Volume2, VolumeX, Music2, Swords, Mic, Square, Zap, Bell } from "lucide-react";
import { ReactNode, useState } from "react";
import { turnChimeEnabled, setTurnChimeEnabled } from "@/hooks/use-turn-chime";

/**
 * "Reduce graphics effects" preference. Disables GPU-expensive backdrop/blur effects
 * and perpetual decorative animations (see index.css html.reduce-fx) by toggling a
 * class on <html>; persisted to localStorage and applied pre-paint by the boot script
 * in index.html. Helps on high-DPI / 4K displays where frosted-glass blur and
 * always-animating elements saturate the compositor.
 */
function useReduceFx(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(
    () => typeof document !== "undefined" && document.documentElement.classList.contains("reduce-fx"),
  );
  const set = (v: boolean) => {
    setOn(v);
    try {
      localStorage.setItem("everdice:reduceFx", v ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (typeof document !== "undefined") document.documentElement.classList.toggle("reduce-fx", v);
  };
  return [on, set];
}

function VolumeRow({
  icon,
  label,
  value,
  disabled,
  onChange,
  onCommit,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (v: number) => void;
  onCommit?: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {icon}
        <span>{label}</span>
        <span className="ml-auto tabular-nums">{Math.round(value * 100)}%</span>
      </div>
      <Slider
        value={[value * 100]}
        max={100}
        step={1}
        disabled={disabled}
        aria-label={`${label} volume`}
        onValueChange={(v) => onChange((v[0] ?? 0) / 100)}
        onValueCommit={onCommit}
      />
    </div>
  );
}

export default function AudioControls() {
  const audio = useAudio();
  const [reduceFx, setReduceFx] = useReduceFx();
  const [turnChime, setTurnChime] = useState(turnChimeEnabled);
  const silent = audio.muted || audio.master === 0;
  const TriggerIcon = silent ? VolumeX : Volume2;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Audio settings" title="Audio">
          <TriggerIcon className="h-5 w-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">Audio</span>
          <Button variant={audio.muted ? "secondary" : "ghost"} size="sm" onClick={audio.toggleMute}>
            {audio.muted ? (
              <>
                <VolumeX className="mr-1.5 h-4 w-4" /> Muted
              </>
            ) : (
              <>
                <Volume2 className="mr-1.5 h-4 w-4" /> Mute
              </>
            )}
          </Button>
        </div>

        <VolumeRow
          icon={<Volume2 className="h-4 w-4" />}
          label="Master"
          value={audio.master}
          disabled={audio.muted}
          onChange={audio.setMaster}
        />
        <VolumeRow
          icon={<Music2 className="h-4 w-4" />}
          label="Music"
          value={audio.music}
          disabled={audio.muted}
          onChange={audio.setMusic}
        />
        <VolumeRow
          icon={<Swords className="h-4 w-4" />}
          label="Effects"
          value={audio.sfx}
          disabled={audio.muted}
          onChange={audio.setSfx}
          onCommit={() => audio.playSfx("dice")}
        />
        <VolumeRow
          icon={<Mic className="h-4 w-4" />}
          label="Voice"
          value={audio.voice}
          disabled={audio.muted}
          onChange={audio.setVoice}
        />

        <div className="flex items-center justify-between border-t pt-3">
          <label htmlFor="auto-narrate" className="flex items-center gap-2 text-xs text-muted-foreground">
            <Mic className="h-4 w-4" />
            <span>Narrate story aloud</span>
          </label>
          <Switch id="auto-narrate" checked={audio.autoNarrate} onCheckedChange={audio.setAutoNarrate} />
        </div>

        <div className="flex items-center justify-between border-t pt-3">
          <label htmlFor="turn-chime" className="flex items-center gap-2 text-xs text-muted-foreground">
            <Bell className="h-4 w-4 shrink-0" />
            <span>Turn sounds</span>
          </label>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" disabled={audio.muted} onClick={() => audio.playSfx("turnPass")} title="Another player's turn">Next</Button>
            <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" disabled={audio.muted} onClick={() => audio.playSfx("yourTurn")} title="Your turn">Yours</Button>
            <Switch id="turn-chime" checked={turnChime} onCheckedChange={(v) => { setTurnChime(v); setTurnChimeEnabled(v); if (v) audio.playSfx("turnPass"); }} />
          </div>
        </div>

        <div className="flex items-center justify-between border-t pt-3">
          <label htmlFor="reduce-fx" className="flex items-center gap-2 text-xs text-muted-foreground">
            <Zap className="h-4 w-4" />
            <span>Reduce graphics effects</span>
          </label>
          <Switch id="reduce-fx" checked={reduceFx} onCheckedChange={setReduceFx} />
        </div>

        {audio.narration !== "idle" && (
          <Button variant="secondary" size="sm" className="w-full" onClick={audio.stopNarration}>
            <Square className="mr-1.5 h-4 w-4" />
            {audio.narration === "loading" ? "Cancel narration" : "Stop narration"}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
