/**
 * Game events with their own traits (e.g. Epic Ball, 12/2026).
 *
 * An event squad is drafted for the event only and its players carry traits that exist
 * nowhere else. The event's trait VALUES are a user choice (`events.<id>` block of
 * params.json, see `resolveEventParams` in roleConfig.ts); this file only holds the game
 * facts: trait names, French names, help texts and which traits share a ball.
 */

export interface GameEvent {
    /** Key of the event in params.json (`events.<id>`, `eventMode`). */
    id: string;
    /** Display name. */
    name: string;
    /** Canonical (English) names of the event's traits. */
    traits: string[];
    /** French trait names of the translated game → English name. */
    frenchTraits: Record<string, string>;
    /**
     * Attack / serve traits: a ball carries a single effect, so on one player the best of
     * them counts in full and the others × `offensiveStackFactor` (user value).
     */
    offensiveTraits: string[];
    /** Short help text of each trait (editor tooltips). */
    help: Record<string, string>;
}

const OFFENSIVE_HELP = "Offensive effect (attacks and serves, on a chance): hits the first opponent who touches the ball. A ball carries a single effect.";

const EPIC_BALL_OFFENSIVE = ["Hex", "Doom", "Blind", "Thunder", "Poison", "Drain", "Silence", "Ice", "Burn", "Blast"];

export const EPIC_BALL: GameEvent = {
    id: "epicBall",
    name: "Epic Ball",
    traits: ["Heal", "Cleanse", "Revenge", "Martyr", "Empower", "Spread", "Reflect", ...EPIC_BALL_OFFENSIVE],
    frenchTraits: {
        "Soin": "Heal",
        "Purification": "Cleanse",
        "Vengeance": "Revenge",
        "Renforcement": "Empower",
        "Propagation": "Spread",
        "Reflet": "Reflect",
        "Maléfice": "Hex",
        "Fatalité": "Doom",
        "Aveuglement": "Blind",
        "Tonnerre": "Thunder",
        "Drainage": "Drain",
        "Glace": "Ice",
        "Brûlure": "Burn",
        "Explosion": "Blast",
        // Poison, Silence and Martyr have the same name in French.
    },
    offensiveTraits: EPIC_BALL_OFFENSIVE,
    // Short summaries of the in-game texts (support traits whose exact effect is not
    // documented here only name their family).
    help: {
        Heal: "Support: on a good reception, the whole team (bench included) recovers energy. Energy is the players' life in Epic Ball.",
        Cleanse: "Support trait of the Epic Ball event.",
        Revenge: "Support trait of the Epic Ball event.",
        Martyr: "Support trait of the Epic Ball event: it triggers when its carrier is knocked out.",
        Empower: "The balls the player touches can carry two effects instead of one. Only one carrier on court adds an effect.",
        Spread: "The effects also reach the neighbours of the opponent who touches the ball.",
        Reflect: "Defensive trait of the Epic Ball event.",
        Hex: OFFENSIVE_HELP,
        Doom: OFFENSIVE_HELP,
        Blind: OFFENSIVE_HELP,
        Thunder: OFFENSIVE_HELP,
        Poison: OFFENSIVE_HELP,
        Drain: OFFENSIVE_HELP,
        Silence: OFFENSIVE_HELP,
        Ice: OFFENSIVE_HELP,
        Burn: OFFENSIVE_HELP,
        Blast: "Offensive effect of the Epic Ball event, tied to kills.",
    },
};

/** Every known event. */
export const EVENTS: GameEvent[] = [EPIC_BALL];

/** All event traits (canonical names). */
export const EVENT_TRAITS: string[] = EVENTS.flatMap((e) => e.traits);

/** French event trait names → English. */
export const EVENT_TRAIT_ALIASES: Record<string, string> = Object.assign({}, ...EVENTS.map((e) => e.frenchTraits));

export function findEvent(id: string): GameEvent | undefined {
    return EVENTS.find((e) => e.id === id);
}

/** First event whose traits are carried by one of the players (canonical trait names). */
export function detectEvent(players: { traits: string[] }[]): GameEvent | null {
    return EVENTS.find((e) => players.some((p) => p.traits.some((t) => e.traits.includes(t)))) ?? null;
}
