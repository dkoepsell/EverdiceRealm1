// Teaching for players who have never played. Each rule is explained once, the
// first time it comes up in play, in a small card that doesn't stop the game.
// Every lesson can be read again under Help. Turn them off there.

const SEEN = "everdice3d.taught.v1", OFF = "everdice3d.teachOff";
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// Order here is the order in the Help glossary.
export const LESSONS = {
  welcome: { t: "Welcome to the table", b: "This is a tabletop roleplaying game played on the fifth-edition rules (5e). You lead a party of four adventurers. Walk with WASD or click the ground; the others follow. Your next goal is always shown under the clock, top right. Hover over anything (and any button) to see what it is." },
  talk: { t: "Talking to people", b: "Click words in gold to ask about them, or type your own. Some answers depend on a skill: click a check like \"Insight\" and your best character rolls for it." },
  check: { t: "Ability checks", b: "When the outcome is uncertain you roll a 20-sided die (d20) and add a bonus: your ability modifier, plus your proficiency bonus (+2 at level 3) if you're trained in that skill. Meet or beat the Difficulty Class (DC) to succeed. DC 10 is easy, 15 is medium, 20 is hard. Every roll is written in the log." },
  search: { t: "Searching", b: "Searching rolls Wisdom (Perception) to notice things and Intelligence (Investigation) to work out what they mean. Your party also has a passive Perception (10 + bonus) that can spot traps without you asking." },
  sneak: { t: "Stealth", b: "Sneaking rolls a group Dexterity (Stealth) check against the foes' passive Perception. If at least half the party succeeds, you aren't noticed. Start a fight unseen and the foes are surprised: they lose their first turn." },
  initiative: { t: "Combat: initiative", b: "Everyone rolls d20 + Dexterity modifier. Highest goes first. The order is shown across the top of the screen. Each turn is about 6 seconds of game time, and each square is 5 feet." },
  turn: { t: "Your turn", b: "On your turn you get one Move (blue squares show how far), one Action (attack, cast a spell, Dash, Dodge...), and possibly one Bonus Action if a feature gives you one. You can move, act, then move again. When you're done, End turn (Space). You also get one Reaction per round, used for things like opportunity attacks." },
  attack: { t: "Attacking", b: "An attack roll is d20 + your attack bonus. If it equals or beats the target's Armor Class (AC), you hit and roll the weapon's damage. Hover over a foe to see how hurt it is. A natural 20 always hits; a natural 1 always misses." },
  advantage: { t: "Advantage and disadvantage", b: "Advantage: roll two d20s and keep the higher. Disadvantage: roll two and keep the lower. You get advantage from things like an ally beside your target (for some creatures) or attacking a prone foe up close. Ranged attacks next to an enemy have disadvantage. The log tells you why." },
  crit: { t: "Critical hit", b: "A natural 20 on an attack is a critical hit: you roll all the damage dice twice. Any hit on an unconscious creature from within 5 feet is also a critical." },
  save: { t: "Saving throws", b: "A saving throw is a d20 roll to resist something: a trap, a poison, a spell. You add your modifier for the ability it tests (Dexterity to dodge, Constitution to endure, Wisdom to resist the mind), plus proficiency if your class trains it. Beat the DC to shrug it off or take less harm." },
  opportunity: { t: "Opportunity attacks", b: "If you move out of an enemy's reach, it can use its Reaction to make one free attack on you. To get away safely, take the Disengage action first (Rogues can do it as a bonus action)." },
  spells: { t: "Spells and slots", b: "Cantrips can be cast as often as you like. Bigger spells use a spell slot of their level; you have only a few, and they come back on a long rest. A spell either needs an attack roll, or forces the target to make a saving throw against your spell save DC." },
  concentration: { t: "Concentration", b: "Some spells (like Bless) last only while the caster concentrates. If the caster takes damage they make a Constitution save (DC 10 or half the damage, whichever is higher) or the spell ends. You can concentrate on only one spell at a time." },
  dying: { t: "Dropping to 0 hit points", b: "A character at 0 HP falls unconscious and is dying. At the start of each of their turns they make a death saving throw: 10 or higher is a success, 9 or lower a failure. Three successes and they're stable; three failures and they die. Any healing brings them back up at once, and an ally beside them can Stabilize them with a Medicine check." },
  rest: { t: "Resting", b: "A short rest (1 hour) lets each character spend Hit Dice to heal: roll the die and add Constitution. A long rest (8 hours, best at the inn) restores all HP, spell slots and most abilities, plus some Hit Dice. Night brings wolves out on the road, so pick your camp with care." },
  lock: { t: "Locks and traps", b: "A character trained with thieves' tools uses Dexterity to pick a lock or disarm a trap. Without them, you can try to force it with Strength (Athletics), which is louder and harder." },
  xp: { t: "Experience", b: "Defeating foes earns experience points (XP), shared across the party. Enough XP and you gain a level: more hit points, and new features or spells. You'll take what you earn here on into the full Everdice game." },
};

// Tooltips for the action buttons (keys from actionsFor and the explore bar).
export const TIPS = {
  weapon: "Weapon attack (uses your Action). Roll d20 + attack bonus vs the target's AC; on a hit, roll the damage shown. Click this, then a red-ringed foe.",
  sw2: "Second Wind (Bonus Action, once per rest): regain 1d10 + your level in hit points.",
  as: "Action Surge (once per rest): take one more Action this turn.",
  tu: "Turn Undead (Action, Channel Divinity): undead within 30 ft make a Wisdom save or flee from you.",
  pl: "Preserve Life (Action, Channel Divinity): share out 15 HP among wounded allies, up to half their maximum.",
  cd: "Cunning Action: Dash as a Bonus Action. Doubles your movement this turn.",
  cg: "Cunning Action: Disengage as a Bonus Action. Your movement won't provoke opportunity attacks.",
  ch: "Cunning Action: Hide as a Bonus Action. A Stealth check; if foes lose track of you, your next attack has advantage.",
  dash: "Dash (Action): gain extra movement equal to your speed this turn.",
  dis: "Disengage (Action): your movement this turn doesn't provoke opportunity attacks.",
  dodge: "Dodge (Action): until your next turn, attacks against you have disadvantage and you have advantage on Dexterity saves.",
  pot: "Potion of Healing (Action): drink one yourself or give it to an ally beside you. Heals 2d4 + 2.",
  wake: "Use your Action to shake a magically sleeping ally awake.",
  stab: "Stabilize (Action): a DC 10 Wisdom (Medicine) check. On a success the dying ally stops making death saves.",
  sw: "Spiritual Weapon (Bonus Action): move the floating weapon and attack with it.",
  end: "End your turn (Space). Unused movement and actions are lost.",
  use: "Use (E): talk to someone, open a door or chest, or disarm a trap beside you.",
  searchBtn: "Search (F): Wisdom (Perception) and Intelligence (Investigation) checks for hidden doors, traps and treasure nearby.",
  sneakBtn: "Sneak (Z): the party moves quietly. A group Stealth check against foes' passive Perception. Catch them unaware and they lose their first turn.",
  restBtn: "Rest (R): a short rest (1 hour, spend Hit Dice to heal) or a long rest (8 hours, restores everything).",
  economy: "Each turn: Move (5 ft per square), one Action, one Bonus Action if you have a feature that uses it, and one Reaction per round (for opportunity attacks and spells like Shield).",
};

const seen = new Set(store.get(SEEN, []));
let off = store.get(OFF, false), queue = [], showing = null, card = null;

export const teachingOn = () => !off;
export function setTeaching(on) { off = !on; store.set(OFF, off); if (off) { queue = []; hideCard(); } }
export function resetTeaching() { seen.clear(); store.set(SEEN, []); }

/** Explain a rule the first time it comes up. Returns true if it was shown. */
export function teach(key, log) {
  const L = LESSONS[key];
  if (!L || off || seen.has(key)) return false;
  seen.add(key); store.set(SEEN, [...seen]);
  log?.(`Rule: ${L.t}. (See the card, or Help for all the rules.)`, "sys");
  if (showing) { queue.push(key); const ok = card?.querySelector("[data-ok]"); if (ok) ok.textContent = `Next (${queue.length})`; } else showCard(key);
  return true;
}

function ensureCard() {
  if (card) return card;
  card = document.createElement("div");
  card.id = "coach"; card.className = "panel"; card.setAttribute("role", "status"); card.setAttribute("aria-live", "polite");
  document.body.appendChild(card);
  return card;
}
function showCard(key) {
  const L = LESSONS[key], c = ensureCard(); showing = key;
  c.innerHTML = `<div class="px" style="color:var(--edge);font-size:16px;margin-bottom:4px">Rule: ${L.t}</div><p style="margin:0 0 8px">${L.b}</p>
    <div style="display:flex;gap:8px;justify-content:space-between;align-items:center"><button class="btn" data-off style="min-height:32px;padding:4px 8px;font-size:12px;background:transparent">Stop explaining rules</button>
    <button class="btn on" data-ok style="min-height:32px;padding:4px 14px">${queue.length ? `Next (${queue.length})` : "Got it"}</button></div>`;
  c.querySelector("[data-ok]").onclick = nextCard;
  c.querySelector("[data-off]").onclick = () => setTeaching(false);
  c.style.display = "block";
}
function nextCard() { const k = queue.shift(); if (k) showCard(k); else hideCard(); }
function hideCard() { showing = null; if (card) card.style.display = "none"; }

/** The Help screen: controls, how to play, every rule. */
export function helpHtml() {
  const rules = Object.values(LESSONS).map((L) => `<details><summary class="px">${L.t}</summary><p>${L.b}</p></details>`).join("");
  return `<h2 id="helpH">How to play</h2>
  <div class="keys">
    <kbd>WASD</kbd><span>walk (or click the ground)</span>
    <kbd>Drag</kbd><span>turn the camera; scroll to zoom</span>
    <kbd>E</kbd><span>talk, open, use</span>
    <kbd>F</kbd><span>search (Perception and Investigation)</span>
    <kbd>Z</kbd><span>sneak (group Stealth check)</span>
    <kbd>R</kbd><span>rest (short or long)</span>
    <kbd>1–4</kbd><span>choose who leads; C sheet, J quests</span>
    <kbd>Combat</kbd><span>click a blue square to move, a foe to attack; Space ends your turn</span>
  </div>
  <p>Not sure what to do? Your next goal is shown under the clock, top right. Hover over people, foes and buttons to learn what they are.</p>
  <h3 style="color:var(--edge);margin:12px 0 4px">The rules, in plain words</h3>
  <div class="rules">${rules}</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center">
    <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="teachOn" ${off ? "" : "checked"}> Explain rules as they come up</label>
    <button class="btn" id="teachReset">Show all explanations again</button>
    <span style="flex:1"></span><button class="btn on" id="helpClose">Back to the game</button>
  </div>`;
}
