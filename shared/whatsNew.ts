/**
 * "What's new in Everdice": one release's worth of cards, shown once to
 * returning players (as a modal) and always at /whats-new. Bump RELEASE_ID
 * when the cards change so returning players see it again; seen releases are
 * remembered in users.onboardingState.seenTips as `whatsnew:<id>`.
 */
export const RELEASE_ID = "2026-12-battle-maps";
export const RELEASE_TITLE = "New: battle maps and miniatures";
export const RELEASE_INTRO = "Fights can now play out on a battle map, with painted miniatures on a tilted tabletop. Here's how to turn it on and play, plus a few fixes your table asked for.";
export const seenTipId = (id = RELEASE_ID) => `whatsnew:${id}`;

export interface WhatsNewCard {
  id: string;
  title: string;
  /** What changed, in a sentence or two. */
  body: string;
  /** A fun way to try it. */
  tryIt: string;
  href: string;
  cta: string;
  icon: "swords" | "skull" | "zap" | "users" | "compass" | "scroll" | "dice" | "handshake" | "map" | "box" | "bell" | "search";
  /** Step-by-step instructions, shown as a numbered list. */
  steps?: string[];
  /** Spans both columns (for the cards with instructions). */
  wide?: boolean;
}

export const WHATS_NEW: WhatsNewCard[] = [
  {
    id: "battle-maps",
    title: "Battle maps: fight on a grid",
    body: "Turn on Tactical mode and fights move onto an inked battle map with 5-foot squares. Where you stand now matters: how far you can move, who you can reach, opportunity attacks, long range, cover behind pillars and trees, and spells that fill an area.",
    steps: [
      "Campaign owners: open your campaign, go to the Settings tab, and under \"How should fights be shown?\" pick Tactical. It starts with the next fight, including Wander and Delve fights.",
      "When a fight starts, the battle map appears above your actions. Blue squares show where you can walk this turn; rust shading shows each foe's reach.",
      "Click a square to plan your move, and click it again to clear it. The line under the map tells you how far that is and whether leaving a foe's reach will get you hit (Disengage first to avoid it).",
      "Click a foe to target it. The map tells you if it's in reach or range, and about any disadvantage or cover. Then choose your action as usual; you walk first, then act.",
      "Need more ground? Dash doubles your movement. Hover Dash or Disengage to see the bigger move before you take it.",
      "Rather read it as a story? Each player can switch their own view between Battle map and Text. In Text, your hero steps into reach for you.",
    ],
    tryIt: "Thunderwave a pair of goblins into a wall, or keep a pillar between you and the archer.",
    href: "/campaigns", cta: "Open a campaign", icon: "map", wide: true,
  },
  {
    id: "tabletop",
    title: "Tabletop view with miniatures",
    body: "See the battle map the way you would at a real table: tilted, with walls, pillars and trees standing up and every creature a painted miniature on a round base. Blue bases are your party, rust are foes, and the fallen lie on their side.",
    steps: [
      "Above the battle map, switch between Top-down and Tabletop. Your choice is remembered.",
      "Everything works the same in both: click a square to move, click a foe's miniature to target it.",
      "Your miniature matches your class (sword and shield, wizard's hat, rogue's hood, cleric's robe, bard's lute), and monsters look like what they are.",
    ],
    tryIt: "Line your party up behind the fighter and watch the skeletons come.",
    href: "/campaigns", cta: "See your table", icon: "box", wide: true,
  },
  {
    id: "search-fallen",
    title: "Search the fallen",
    body: "After a fight, go through the foes you cut down or who surrendered. You get the gear they actually carried, and an Investigation check can turn up coin and trinkets they hid.",
    tryIt: "Beat the bandit captain, then see what was in that coat.",
    href: "/campaigns", cta: "Find a fight", icon: "search",
  },
  {
    id: "turn-alerts",
    title: "Know when it's your turn",
    body: "In turn-based campaigns, Everdice can email you or ping you in the campaign's Discord channel when it's your turn and you're not online. The owner turns it on in Settings; you choose email, Discord or neither on your Profile.",
    tryIt: "Start a play-by-post game with friends and let the game do the nudging.",
    href: "/profile", cta: "Choose your alerts", icon: "bell",
  },
  {
    id: "skills",
    title: "Your skills count now",
    body: "Characters now get the skill proficiencies their class, background and race give them in D&D, so trained skills add your proficiency bonus. Rogues' Expertise works too, and quick-built heroes put their best scores where their class needs them.",
    tryIt: "Have your bard talk your way past the guards and check the roll breakdown.",
    href: "/characters", cta: "See your characters", icon: "dice", wide: true,
  },
];

/** The release before this one, still listed on /whats-new under "Earlier". */
export const EARLIER_TITLE = "Earlier: table night";
export const EARLIER: WhatsNewCard[] = [
  {
    id: "danger",
    title: "More danger, and you set the dial",
    body: "Stories now push back. Ambushes, traps, rivals and hard choices arrive on a rhythm, so a quiet stretch of talking ends in trouble. Pick Story, Balanced or Action for each campaign.",
    tryIt: "Set a campaign to Action and see how long you last.",
    href: "/campaigns", cta: "Open a campaign", icon: "swords",
  },
  {
    id: "monsters",
    title: "Smarter monsters, real battlefields",
    body: "Monsters fight the way the rules say they should: wolves flank, goblins hide and shoot, brutes go for whoever hit them. Fights happen somewhere, with cover, high ground and hazards you can use.",
    tryIt: "Look for the barrel, the ledge or the chandelier before you swing.",
    href: "/campaigns", cta: "Find a fight", icon: "skull",
  },
  {
    id: "fast-rounds",
    title: "Instant combat rounds",
    body: "When a fight is a formality, resolve the whole round in one tap with real rolls for everyone. When it matters, play it blow by blow.",
    tryIt: "Use it to clear the rats, then slow down for the boss.",
    href: "/campaigns", cta: "Play", icon: "zap",
  },
  {
    id: "companions",
    title: "Companions with something to say",
    body: "Your companions have moods and values. They approve, object, warn you, joke at camp, roll their own skills, and get scenes of their own. Push one too far and they may walk.",
    tryIt: "Tap Talk on a companion and ask what they really think of you.",
    href: "/campaigns", cta: "Meet your party", icon: "users",
  },
  {
    id: "alignment",
    title: "Alignment as a compass",
    body: "The world notices who you are. Temples, guilds and orders react to your alignment, but it never stops you doing anything. Your Journal shows what your deeds say, and you decide whether to change.",
    tryIt: "Play against type for a few scenes, then check the People tab in your Journal.",
    href: "/campaigns", cta: "Check your compass", icon: "compass",
  },
  {
    id: "backgrounds",
    title: "Your background opens doors",
    body: "Backgrounds now come with their D&D features. An acolyte finds shelter at temples, a criminal has a contact, a sage knows where to look. When the scene fits, you get a choice that just works, no roll.",
    tryIt: "Walk an Acolyte into a temple, or a Criminal into a city's back streets.",
    href: "/characters", cta: "See your characters", icon: "scroll",
  },
  {
    id: "one-shots",
    title: "One-shot nights with friends",
    body: "Send an invite link and friends can join in a minute with a ready-made level 3 hero. No account needed to start; they can save their character afterward.",
    tryIt: "Pick a night, hit Invite friends on your campaign, and drop the link in your group chat.",
    href: "/campaigns", cta: "Invite friends", icon: "dice",
  },
  {
    id: "friend-companions",
    title: "Friends can play your companions",
    body: "Hand a companion to a friend at the table. They say what the companion does, choose targets in a fight, or Dodge, and the story follows their lead.",
    tryIt: "Give your cleric to the friend who always wants to help, and see what happens.",
    href: "/campaigns", cta: "Set up your table", icon: "handshake",
  },
];

/** Who should see the modal: signed-in, not a guest, not brand new (they get the welcome flow), and not seen this release. */
export function shouldShowWhatsNew(
  user: { createdAt?: string | null; onboardingState?: unknown } | null | undefined,
  now = Date.now(),
): boolean {
  if (!user) return false;
  const state = (user.onboardingState && typeof user.onboardingState === "object" ? user.onboardingState : {}) as Record<string, any>;
  if (state.guest) return false;
  if (Array.isArray(state.seenTips) && state.seenTips.includes(seenTipId())) return false;
  const created = user.createdAt ? Date.parse(user.createdAt) : NaN;
  if (Number.isFinite(created) && now - created < 2 * 24 * 3600_000) return false;
  return true;
}
