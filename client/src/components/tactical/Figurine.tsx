/**
 * Painted miniatures for the tabletop view of the battle map: a figure on a
 * round base, drawn in ink like the map. Party bases are ringed in blue,
 * foes' in rust. A creature that's down lies on its side.
 *
 * The figure is chosen from the token's `art` (a class for the party, a
 * stat-block key for foes), falling back to its name.
 */
import type { Token } from "@shared/rules/grid";

const INK = "#1e1812";
const PARTY = "#2f4f6b";
const FOE = "#8c2f1e";

export type FigureKind =
  | "fighter" | "caster" | "rogue" | "cleric" | "bard" | "adventurer"
  | "humanoid" | "archer" | "leader" | "small" | "skeleton" | "undead" | "beast" | "brute";

/** Which figure to stand on the base. */
export function figureKind(t: Pick<Token, "art" | "name" | "side">): FigureKind {
  const a = `${t.art ?? ""} ${t.name}`.toLowerCase();
  if (t.side === "party") {
    if (/fighter|paladin|barbarian|knight|guard|soldier/.test(a)) return "fighter";
    if (/wizard|sorcer|warlock|mage|witch/.test(a)) return "caster";
    if (/rogue|ranger|monk|thief|scout|hunter/.test(a)) return "rogue";
    if (/cleric|druid|priest|healer/.test(a)) return "cleric";
    if (/bard|minstrel/.test(a)) return "bard";
    return "adventurer";
  }
  if (/skelet/.test(a)) return "skeleton";
  if (/zombie|ghoul|ghast|wight|mummy|ghost|specter|wraith|lich|vampire/.test(a)) return "undead";
  // Animals first, so a giant rat or giant spider is still an animal.
  if (!/owlbear/.test(a) && /wolf|rat\b|rat_|bear|boar|spider|dog|hyena|cat\b|panther|lion|ape\b|bat\b|snake|crocodile|horse|beetle|worg|mastiff|elk|stirge/.test(a)) return "beast";
  if (/ogre|troll|giant|minotaur|owlbear|ettin|golem/.test(a)) return "brute";
  if (/goblin|kobold|imp|sprite|halfling/.test(a)) return "small";
  if (/captain|chief|boss|leader|lord|priest|mage|cult.?fanatic|noble|knight/.test(a)) return "leader";
  if (/scout|archer|bow|sniper/.test(a)) return "archer";
  return "humanoid";
}

const SCALE: Partial<Record<FigureKind, number>> = { small: 0.8, brute: 1.4, beast: 1 };

const PAINT: Record<FigureKind, { body: string; trim: string; skin: string }> = {
  fighter: { body: "#8a8f94", trim: "#3e5f7d", skin: "#d9b48f" },
  caster: { body: "#5b4a7a", trim: "#c9a24a", skin: "#e2c2a0" },
  rogue: { body: "#3f5a44", trim: "#2a2a2a", skin: "#c9a27e" },
  cleric: { body: "#e8dcc0", trim: "#c9a24a", skin: "#d9b48f" },
  bard: { body: "#8c3a5a", trim: "#d9b34a", skin: "#e2c2a0" },
  adventurer: { body: "#7a5a3a", trim: "#3e5f7d", skin: "#d9b48f" },
  humanoid: { body: "#6b4a32", trim: "#8c2f1e", skin: "#c9a27e" },
  archer: { body: "#4f5a3a", trim: "#6b4a32", skin: "#c9a27e" },
  leader: { body: "#4a3a2c", trim: "#8c2f1e", skin: "#c9a27e" },
  small: { body: "#6e7a3c", trim: "#5a3a22", skin: "#8fae5a" },
  skeleton: { body: "#e6dcc4", trim: "#8e5a3a", skin: "#e6dcc4" },
  undead: { body: "#7c8a6e", trim: "#4a4a3a", skin: "#9aa88a" },
  beast: { body: "#6b4a32", trim: "#3b2a1a", skin: "#6b4a32" },
  brute: { body: "#7a6a4a", trim: "#5a3a22", skin: "#9a8a5a" },
};

/** The figure itself, base centre at (0, 0), standing up (negative y). */
function Body({ kind }: { kind: FigureKind }) {
  const p = PAINT[kind];
  const s = { stroke: INK, strokeWidth: 1.5 } as const;
  switch (kind) {
    case "skeleton":
      return (
        <g>
          <path d="M-5 -6L-4 -26M5 -6L4 -26" stroke={p.body} strokeWidth={3} strokeLinecap="round" />
          <path d="M-8 -28L-7 -42L7 -42L8 -28Z" fill={p.body} {...s} />
          <path d="M-6 -32H6M-6 -36H6" stroke={INK} strokeWidth={1.2} />
          <circle cy={-50} r={7.5} fill={p.body} {...s} />
          <circle cx={-3} cy={-51} r={1.8} fill={INK} /><circle cx={3} cy={-51} r={1.8} fill={INK} />
          <path d="M9 -36L20 -58" stroke={p.trim} strokeWidth={3} strokeLinecap="round" />
        </g>
      );
    case "undead":
      return (
        <g>
          <path d="M-14 -6Q-18 -30 -4 -42Q12 -44 14 -24L12 -6Z" fill={p.body} {...s} />
          <circle cx={-4} cy={-44} r={9} fill={p.skin} {...s} />
          <path d="M-16 -22l-8 6M-16 -22l-6 8M14 -24l8 4" stroke={INK} strokeWidth={2} strokeLinecap="round" />
        </g>
      );
    case "beast":
      return (
        <g>
          <path d="M-18 -8Q-20 -24 -4 -26Q12 -28 16 -18L14 -8Z" fill={p.body} {...s} />
          <path d="M14 -20Q24 -30 26 -18L18 -14Z" fill={p.body} {...s} />
          <path d="M-14 -8V-2M-6 -8V-2M6 -8V-2M12 -8V-2" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
          <circle cx={22} cy={-22} r={1.4} fill={INK} />
          <path d="M18 -28l2 -6 3 5" fill={p.body} {...s} />
        </g>
      );
    case "brute":
      return (
        <g>
          <path d="M-14 -6L-16 -38Q0 -48 16 -38L14 -6Z" fill={p.body} {...s} />
          <circle cy={-50} r={9} fill={p.skin} {...s} />
          <path d="M16 -34L26 -60" stroke="#6b4a32" strokeWidth={5} strokeLinecap="round" />
          <circle cx={26} cy={-61} r={5} fill="#6b4a32" {...s} />
        </g>
      );
    case "caster":
      return (
        <g>
          <path d="M-6 -40L-14 -6L14 -6L6 -40Z" fill={p.body} {...s} />
          <circle cy={-46} r={7.5} fill={p.skin} {...s} />
          <path d="M-11 -51L1 -76L10 -51Z" fill={p.body} {...s} />
          <path d="M15 -6L19 -68" stroke="#7a5a34" strokeWidth={3} strokeLinecap="round" />
          <circle cx={19} cy={-71} r={4.5} fill="#9cc3d8" stroke={INK} strokeWidth={1.2} />
        </g>
      );
    case "cleric":
      return (
        <g>
          <path d="M-8 -38L-13 -6L13 -6L8 -38Z" fill={p.body} {...s} />
          <path d="M0 -36V-12M-5 -28H5" stroke={p.trim} strokeWidth={2.4} />
          <circle cy={-46} r={7.5} fill={p.skin} {...s} />
          <path d="M12 -30L18 -48" stroke="#6b6f74" strokeWidth={3} strokeLinecap="round" />
          <circle cx={18} cy={-50} r={4} fill="#8a8f94" {...s} />
        </g>
      );
    case "rogue":
    case "archer":
      return (
        <g>
          <path d="M-9 -6L-10 -36Q0 -44 10 -36L9 -6Z" fill={p.body} {...s} />
          <circle cy={-48} r={8} fill={p.body} {...s} />
          <circle cy={-46} r={4.5} fill={p.skin} />
          {kind === "archer"
            ? <path d="M14 -52Q24 -32 14 -12" fill="none" stroke="#7a5a34" strokeWidth={2.4} />
            : <path d="M10 -24L20 -16" stroke="#c9cdd1" strokeWidth={3} strokeLinecap="round" />}
        </g>
      );
    case "bard":
      return (
        <g>
          <path d="M-9 -6L-11 -36Q0 -44 11 -36L9 -6Z" fill={p.body} {...s} />
          <circle cy={-48} r={7.5} fill={p.skin} {...s} />
          <path d="M-9 -52Q0 -62 9 -52L12 -54" fill={p.trim} {...s} />
          <ellipse cx={-10} cy={-22} rx={6} ry={8} fill="#a8763a" {...s} />
          <path d="M-6 -28L4 -44" stroke="#7a5a34" strokeWidth={2} />
        </g>
      );
    default: {
      // fighter, adventurer, humanoid, leader, small
      const helm = kind === "fighter";
      return (
        <g>
          {kind === "leader" && <path d="M-12 -36L-18 -6L-8 -6Z" fill={p.trim} />}
          <path d="M-11 -6L-13 -36Q0 -44 13 -36L11 -6Z" fill={p.body} {...s} />
          <circle cy={-50} r={8} fill={p.skin} {...s} />
          {helm && <path d="M-8 -52Q0 -63 8 -52Z" fill={p.body} {...s} />}
          {kind === "leader" && <path d="M-7 -56L-4 -62L0 -57L4 -62L7 -56Z" fill="#c9a24a" {...s} />}
          <path d="M14 -30L22 -64" stroke="#c9cdd1" strokeWidth={3.5} strokeLinecap="round" />
          <path d="M10 -32L19 -29" stroke="#8a6a3a" strokeWidth={3} />
          {(kind === "fighter" || kind === "adventurer") && <ellipse cx={-12} cy={-25} rx={8} ry={11} fill={p.trim} stroke="#c9a24a" strokeWidth={2} />}
        </g>
      );
    }
  }
}

export interface FigurineProps {
  token: Token;
  x: number;
  y: number;
  /** Map scale (1 = 40-px squares). */
  scale?: number;
  active?: boolean;
  targeted?: boolean;
  onClick?: () => void;
}

/** A miniature standing at screen point (x, y), the centre of its base. */
export function Figurine({ token, x, y, scale = 1, active, targeted, onClick }: FigurineProps) {
  const kind = figureKind(token);
  const k = scale * (SCALE[kind] ?? 1);
  const ring = token.side === "party" ? PARTY : FOE;
  return (
    <g transform={`translate(${x},${y})`} style={{ cursor: onClick ? "pointer" : "default" }} onClick={onClick} opacity={token.out ? 0.55 : 1}>
      <title>{`${token.name}${token.out ? " (out of the fight)" : ""}`}</title>
      {targeted && <ellipse rx={30 * scale} ry={14 * scale} fill="none" stroke={FOE} strokeWidth={2.5} strokeDasharray="5 3" />}
      {active && <ellipse rx={28 * scale} ry={13 * scale} fill="none" stroke="#f4ebd6" strokeWidth={2} strokeDasharray="5 4" />}
      <ellipse cx={6 * scale} cy={3 * scale} rx={24 * scale} ry={9 * scale} fill="#000" opacity={0.3} />
      <ellipse rx={22 * scale} ry={10 * scale} fill="#1e1812" />
      <ellipse cy={-4 * scale} rx={22 * scale} ry={10 * scale} fill="#4a3a2c" stroke={ring} strokeWidth={3} />
      <g transform={`translate(0,${-4 * scale}) scale(${k})${token.out ? " rotate(-78)" : ""}`}>
        <Body kind={kind} />
      </g>
    </g>
  );
}
