/**
 * The hazards a danger beat can stage (danger spec Phase 1), by terrain.
 * planHazard (danger.ts) picks from the ones that fit where the party is,
 * skipping those staged recently. Keep every terrain at five or more, so a
 * run of hazards in one place doesn't cycle back too soon.
 */
import type { AbilityName } from "@shared/rules/abilities";
import type { Terrain } from "./danger";

export interface HazardDef {
  id: string;
  name: string;
  terrains: Terrain[] | "any";
  /** Is it a built trap (can be spotted and disarmed) or a natural hazard? */
  trap: boolean;
  ability: AbilityName;
  damageType: string;
  halfOnSuccess: boolean;
  /** How it shows itself, for the narrator. */
  setup: string;
  /** The face-it-head-on choice offered to the player. */
  saveChoice: string;
}

export const HAZARDS: HazardDef[] = [
  { id: "pit", name: "Hidden pit", terrains: ["ruin", "cave", "crypt", "underground"], trap: true, ability: "dexterity", damageType: "bludgeoning", halfOnSuccess: false, setup: "a section of floor gives way over a pit", saveChoice: "Throw yourself clear of the falling floor" },
  { id: "needle", name: "Poison needle", terrains: ["ruin", "crypt", "town", "underground"], trap: true, ability: "constitution", damageType: "poison", halfOnSuccess: true, setup: "a needle springs from a lock or handle the character is touching", saveChoice: "Grit your teeth and fight off the poison" },
  { id: "blade", name: "Swinging blade", terrains: ["ruin", "crypt"], trap: true, ability: "dexterity", damageType: "slashing", halfOnSuccess: true, setup: "a pressure plate clicks and a blade scythes out of the wall", saveChoice: "Duck under the swinging blade" },
  { id: "glyph", name: "Fire glyph", terrains: ["ruin", "crypt"], trap: true, ability: "dexterity", damageType: "fire", halfOnSuccess: true, setup: "a carved rune on the floor flares as someone steps on it", saveChoice: "Dive away from the flaring rune" },
  { id: "ceiling", name: "Collapsing ceiling", terrains: ["ruin", "cave", "crypt", "underground"], trap: false, ability: "dexterity", damageType: "bludgeoning", halfOnSuccess: true, setup: "the ceiling groans and stone starts to fall", saveChoice: "Sprint out from under the falling stone" },
  { id: "gas", name: "Poison gas", terrains: ["cave", "crypt", "swamp", "underground"], trap: false, ability: "constitution", damageType: "poison", halfOnSuccess: true, setup: "a pocket of foul gas bursts up around the party", saveChoice: "Hold your breath and push through the gas" },
  { id: "rockslide", name: "Rockslide", terrains: ["mountain", "road", "cave"], trap: false, ability: "dexterity", damageType: "bludgeoning", halfOnSuccess: true, setup: "rocks break loose from the slope above and come crashing down", saveChoice: "Leap aside as the rocks come down" },
  { id: "current", name: "Strong current", terrains: ["coast", "swamp", "forest", "road", "underground"], trap: false, ability: "strength", damageType: "bludgeoning", halfOnSuccess: false, setup: "the water crossing is deeper and faster than it looked and it drags at the party", saveChoice: "Fight the current and keep your footing" },
  { id: "ice", name: "Thin ice", terrains: ["snow"], trap: false, ability: "dexterity", damageType: "cold", halfOnSuccess: false, setup: "the ice cracks underfoot", saveChoice: "Throw your weight flat before the ice gives way" },
  { id: "quicksand", name: "Sinking mire", terrains: ["swamp", "desert"], trap: false, ability: "strength", damageType: "bludgeoning", halfOnSuccess: false, setup: "the ground turns to sucking mud and the character sinks to the knees", saveChoice: "Haul yourself free of the mire" },
  { id: "lightning", name: "Lightning storm", terrains: ["mountain", "coast", "desert", "road"], trap: false, ability: "dexterity", damageType: "lightning", halfOnSuccess: true, setup: "a storm breaks overhead and lightning starts hitting the high ground", saveChoice: "Get low and away from the strike" },
  { id: "fire", name: "Spreading fire", terrains: ["town", "forest"], trap: false, ability: "dexterity", damageType: "fire", halfOnSuccess: true, setup: "fire catches and spreads faster than anyone expected", saveChoice: "Run through the gap before the flames close" },
  { id: "cart", name: "Runaway cart", terrains: ["town", "road"], trap: false, ability: "dexterity", damageType: "bludgeoning", halfOnSuccess: true, setup: "a heavy cart breaks loose and careers straight at the party", saveChoice: "Throw yourself out of the cart's path" },
  { id: "balcony", name: "Collapsing balcony", terrains: ["town"], trap: false, ability: "dexterity", damageType: "bludgeoning", halfOnSuccess: true, setup: "old timbers split and a balcony or walkway starts to fall", saveChoice: "Grab for something solid as it falls" },
  { id: "spores", name: "Choking spores", terrains: ["forest", "cave", "swamp"], trap: false, ability: "constitution", damageType: "poison", halfOnSuccess: true, setup: "disturbed fungus bursts in a cloud of choking spores", saveChoice: "Cover your face and force your way through" },
  { id: "net", name: "Snare and spikes", terrains: ["forest", "road"], trap: true, ability: "dexterity", damageType: "piercing", halfOnSuccess: true, setup: "a hunter's snare yanks tight and swings the victim toward sharpened stakes", saveChoice: "Twist free before the stakes" },
  { id: "darts", name: "Dart trap", terrains: ["ruin", "crypt", "underground"], trap: true, ability: "dexterity", damageType: "piercing", halfOnSuccess: true, setup: "a tripwire snaps and darts hiss out of holes in the wall", saveChoice: "Drop flat under the darts" },
  { id: "portcullis", name: "Falling portcullis", terrains: ["ruin", "underground", "town"], trap: true, ability: "dexterity", damageType: "piercing", halfOnSuccess: true, setup: "a rusted chain gives and a spiked iron gate drops across the way", saveChoice: "Roll through before the gate slams down" },
  { id: "flood", name: "Rushing floodwater", terrains: ["underground", "cave", "desert"], trap: false, ability: "strength", damageType: "bludgeoning", halfOnSuccess: true, setup: "a roar builds and a surge of water floods the passage", saveChoice: "Brace against the surge and hold on" },
  { id: "steam", name: "Scalding steam", terrains: ["underground", "cave", "mountain"], trap: false, ability: "constitution", damageType: "fire", halfOnSuccess: true, setup: "a vent or pipe bursts and scalding steam fills the space", saveChoice: "Shield your face and push through the steam" },
  { id: "spill", name: "Alchemical spill", terrains: ["town", "underground"], trap: false, ability: "dexterity", damageType: "acid", halfOnSuccess: true, setup: "a rack of alchemist's jars topples and acid sprays across the floor", saveChoice: "Leap clear of the splashing acid" },
  { id: "stampede", name: "Stampede", terrains: ["town", "road", "desert"], trap: false, ability: "dexterity", damageType: "bludgeoning", halfOnSuccess: true, setup: "panicked animals or a fleeing crowd come thundering straight through", saveChoice: "Dodge aside from the stampede" },
  { id: "roots", name: "Strangling vines", terrains: ["forest", "swamp", "ruin"], trap: false, ability: "strength", damageType: "bludgeoning", halfOnSuccess: false, setup: "thorned vines whip around a character's legs and start to squeeze", saveChoice: "Tear free of the vines" },
  { id: "ledge", name: "Crumbling ledge", terrains: ["mountain", "cave", "coast"], trap: false, ability: "dexterity", damageType: "bludgeoning", halfOnSuccess: false, setup: "the narrow ledge underfoot starts to crumble away over a drop", saveChoice: "Lunge for solid rock" },
  { id: "avalanche", name: "Avalanche", terrains: ["snow", "mountain"], trap: false, ability: "dexterity", damageType: "cold", halfOnSuccess: true, setup: "a crack like thunder and a slope of snow comes sliding down", saveChoice: "Run for the lee of the rocks" },
  { id: "sandstorm", name: "Sandstorm", terrains: ["desert"], trap: false, ability: "constitution", damageType: "slashing", halfOnSuccess: true, setup: "a wall of scouring sand sweeps over the party", saveChoice: "Cover up and endure the storm" },
  { id: "riptide", name: "Riptide", terrains: ["coast"], trap: false, ability: "strength", damageType: "bludgeoning", halfOnSuccess: false, setup: "a wave knocks a character off their feet and the undertow drags them out", saveChoice: "Swim hard across the riptide" },
  { id: "pier", name: "Rotten pier", terrains: ["coast", "swamp"], trap: false, ability: "dexterity", damageType: "bludgeoning", halfOnSuccess: false, setup: "the planks of a jetty or boardwalk snap and pitch a character toward the water and the pilings", saveChoice: "Catch hold of a piling" },
  { id: "squall", name: "Sudden squall", terrains: ["coast", "snow"], trap: false, ability: "strength", damageType: "cold", halfOnSuccess: true, setup: "a squall of freezing spray and wind slams in off the water", saveChoice: "Brace and stay on your feet" },
  { id: "chill", name: "Grave chill", terrains: ["crypt"], trap: false, ability: "constitution", damageType: "necrotic", halfOnSuccess: true, setup: "an unnatural cold rolls out of a sealed niche and seeps into the bones", saveChoice: "Steel yourself against the grave-cold" },
];
