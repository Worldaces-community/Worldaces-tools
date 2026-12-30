/**
 * Role configuration loading and utilities
 */

import { Params, RoleConfig } from "../types";
import { applySettings, resolveSettings, SETTINGS } from "./settings";
import { detectEvent, findEvent, EVENTS, GameEvent } from "./events";

/**
 * Libero phase sub-profile: removes the traits reserved for the OTHER
 * phase (`dropTraits`, see settings.libero). Everything else — stat weights
 * (shared by both phases), shared trait bonuses, sign bonuses (the
 * libero's sign effects apply in reception as in dig) — is kept.
 */
function maskLiberoConfig(libero: RoleConfig, dropTraits: string[]): RoleConfig {
    return {
        statsWeights: { ...libero.statsWeights },
        traitBonuses: Object.fromEntries(
            Object.entries(libero.traitBonuses).filter(([t]) => !dropTraits.includes(t))
        ),
        signBonuses: { ...(libero.signBonuses ?? {}) },
    };
}

/**
 * Libero RECEPTION sub-profile: without the settings' "defense only"
 * traits. Used to compare our 2 liberos on the reception phase
 * (2nd libero rotation).
 */
export function deriveLiberoReception(libero: RoleConfig): RoleConfig {
    return maskLiberoConfig(libero, SETTINGS.libero.defenseOnlyTraits);
}

/**
 * Libero DEFENSE sub-profile: without the settings' "reception only"
 * traits. Used to compare our 2 liberos on the defense phase
 * (2nd libero rotation).
 */
export function deriveLiberoDefense(libero: RoleConfig): RoleConfig {
    return maskLiberoConfig(libero, SETTINGS.libero.receptionOnlyTraits);
}

const ROLE_NAMES = ["setter", "outsideHitter", "middleBlocker", "oppositeHitter", "libero"] as const;

const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v);

function deepMerge(base: unknown, over: unknown): unknown {
    if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
    const out: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(over)) out[k] = deepMerge(base[k], v);
    return out;
}

/**
 * Event whose values apply (`eventMode`): "auto" (default) = the first event whose traits a
 * player of the roster carries (none without a roster), "none", or an event id.
 */
export function resolveEvent(params: Pick<Params, "eventMode">, players?: { traits: string[] }[]): GameEvent | null {
    const mode = params.eventMode ?? "auto";
    if (mode === "none") return null;
    if (mode === "auto") return players ? detectEvent(players) : null;
    const event = findEvent(mode);
    if (!event) {
        console.warn(`⚠️  eventMode "${mode}": unknown event (known: auto, none, ${EVENTS.map((e) => e.id).join(", ")}) — no event values applied.`);
    }
    return event ?? null;
}

/**
 * Groups of traits whose bonuses do not fully add up on one player: the best counts in full,
 * the others × `factor` (the active event's offensive traits, `offensiveStackFactor`). Set by
 * normalizeParams, read by the scorer and idealScore.
 */
export const TRAIT_STACKS: { traits: string[]; factor: number }[] = [];

/** Sum of a player's trait bonuses with TRAIT_STACKS applied. */
export function stackedTraitSum(bonuses: [string, number][]): number {
    let sum = 0;
    const grouped = new Set<string>();
    for (const g of TRAIT_STACKS) {
        const vals = bonuses.filter(([t]) => g.traits.includes(t)).map(([t, b]) => { grouped.add(t); return b; })
            .sort((a, b) => b - a);
        vals.forEach((b, i) => (sum += i === 0 ? b : b * g.factor));
    }
    for (const [t, b] of bonuses) if (!grouped.has(t)) sum += b;
    return sum;
}

/**
 * Merges the active event's values (`events.<id>`) into the role profiles, in place: the
 * profile's trait bonuses are brought to effective points (× traitWeight, which becomes 1) and
 * the event's bonuses (× the event's traitWeight) are added; the event's settings replace the
 * profile's. Without event values the event traits count 0 (warning).
 */
function applyEvent(params: Params, event: GameEvent | null): void {
    if (!event) {
        params.activeEvent = null;
        TRAIT_STACKS.length = 0;
        return;
    }
    const ep = params.events?.[event.id];
    if (!ep) {
        console.warn(`⚠️  ${event.name} roster: no "events.${event.id}" values in params.json — the event traits count 0.`);
    }
    const tw = params.traitWeight ?? 1;
    const etw = ep?.traitWeight ?? 1;
    for (const role of ROLE_NAMES) {
        const cfg = params.roles[role];
        for (const t of Object.keys(cfg.traitBonuses)) cfg.traitBonuses[t] = Math.round(cfg.traitBonuses[t] * tw * 100) / 100;
        for (const [t, v] of Object.entries(ep?.roles?.[role]?.traitBonuses ?? {})) {
            if (!event.traits.includes(t)) {
                console.warn(`⚠️  events.${event.id}.roles.${role}: "${t}" is not a trait of ${event.name} — ignored.`);
                continue;
            }
            if (typeof v === "number") cfg.traitBonuses[t] = Math.round(v * etw * 100) / 100;
        }
    }
    params.traitWeight = 1;
    if (ep?.settings) params.settings = deepMerge(params.settings ?? {}, ep.settings) as Params["settings"];
    const f = ep?.offensiveStackFactor ?? 1;
    const factor = typeof f === "number" && f >= 0 && f <= 1 ? f : 1;
    if (factor !== f) console.warn(`⚠️  events.${event.id}.offensiveStackFactor: expected a number between 0 and 1 — 1 used.`);
    params.activeEvent = { id: event.id, name: event.name, offensiveStackFactor: factor };
    TRAIT_STACKS.length = 0;
    if (factor < 1) TRAIT_STACKS.push({ traits: event.offensiveTraits, factor });
}

/**
 * Validates and normalizes an already-parsed params.json (without side effects on
 * the received object) then ENABLES its settings (`settings`) for the engine.
 * Usable as is in the browser; the CLI reads the file then calls
 * this function. `players` (the analysed roster) decides which event values apply in
 * `eventMode` "auto" (see resolveEvent): pass the same roster everywhere (workers included).
 */
export function normalizeParams(input: unknown, players?: { traits: string[] }[]): Params {
    if (typeof input !== "object" || input === null) {
        throw new Error("invalid params.json: JSON object expected.");
    }
    const params = JSON.parse(JSON.stringify(input)) as Params;
    if (typeof params.roles !== "object" || params.roles === null) {
        throw new Error('invalid params.json: missing "roles" block.');
    }
    for (const role of ROLE_NAMES) {
        const cfg = params.roles[role];
        if (!cfg) throw new Error(`invalid params.json: role "${role}" missing from "roles".`);
        cfg.statsWeights ??= {};
        cfg.traitBonuses ??= {};
        cfg.signBonuses ??= {};
    }
    // Event values (events.<id>) merged first: they come with their own trait weight.
    applyEvent(params, resolveEvent(params, players));
    // traitWeight: global multiplier of the traitBonuses (rating × weight =
    // points added), applied once here → scorer, idealScore, recruitment
    // and --verbose display all see the effective bonuses.
    const tw = params.traitWeight ?? 1;
    if (tw !== 1) {
        for (const config of Object.values(params.roles)) {
            for (const t of Object.keys(config.traitBonuses)) {
                config.traitBonuses[t] = Math.round(config.traitBonuses[t] * tw * 100) / 100;
            }
        }
    }
    if (params.equalTraitWeight && !params.activeEvent) equalizeTraits(params);
    // The setter activates no sign effect: their chemistry value is the
    // connection with the attackers (connectionBonus) — and only theirs.
    if (Object.values(params.roles.setter.signBonuses ?? {}).some((v) => v !== 0)) {
        console.warn("⚠️  roles.setter.signBonuses: the setter activates no sign effect — ignored (see connectionBonus).");
    }
    params.roles.setter.signBonuses = {};
    for (const role of ROLE_NAMES) {
        if (role !== "setter" && params.roles[role].connectionBonus) {
            console.warn(`⚠️  roles.${role}.connectionBonus: setter only — ignored.`);
        }
        if (role !== "setter") delete params.roles[role].connectionBonus;
    }
    // signWeight: global multiplier of the signBonuses and connectionBonus
    // (rating × weight = points), applied once here like traitWeight.
    const sw = params.signWeight ?? 1;
    if (sw !== 1) {
        const scale = (v: number) => Math.round(v * sw * 100) / 100;
        for (const config of Object.values(params.roles)) {
            for (const s of Object.keys(config.signBonuses!)) config.signBonuses![s] = scale(config.signBonuses![s]);
            if (config.connectionBonus) config.connectionBonus = scale(config.connectionBonus);
        }
    }
    const settings = resolveSettings(params.settings);
    params.settings = settings;
    applySettings(settings);
    return params;
}

/** Parses the text of a params.json (see normalizeParams). */
export function parseParams(text: string, players?: { traits: string[] }[]): Params {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch (e) {
        throw new Error(`params.json: invalid JSON (${(e as Error).message}).`);
    }
    return normalizeParams(raw, players);
}

/** Maximum number of traits a player can carry (Special rarity). */
export const MAX_TRAITS = 4;

/**
 * Groups of traits acting on the SAME action → NOT additive: a player only serves
 * one ball at a time, so stacking Meteor Serve (jump topspin) and Float Serve
 * (float) does not add up quality — at best a bit of flexibility. We therefore only
 * count the BEST bonus present in each group (see scorer + idealScore).
 * NB: the other pairs are NOT redundant (Guardian/Defensive Specialist and
 * Surprise/Marksman have complementary mechanisms, measured separately) → they
 * add up normally.
 */
export const REDUNDANT_TRAIT_GROUPS: string[][] = [["Meteor Serve", "Float Serve"]];

/** Role trait bonuses after collapsing redundant groups to their max. */
function nonRedundantBonuses(traitBonuses: Record<string, number>): number[] {
    const grouped = new Set<string>();
    const out: number[] = [];
    for (const group of REDUNDANT_TRAIT_GROUPS) {
        const present = group.filter((t) => t in traitBonuses);
        if (present.length) {
            out.push(Math.max(...present.map((t) => traitBonuses[t] ?? 0)));
            for (const t of group) grouped.add(t);
        }
    }
    // Stacked groups (active event): best in full, the others × factor.
    for (const g of TRAIT_STACKS) {
        const vals = Object.entries(traitBonuses).filter(([t]) => !grouped.has(t) && g.traits.includes(t))
            .map(([t, b]) => { grouped.add(t); return b; }).sort((a, b) => b - a);
        vals.forEach((b, i) => out.push(i === 0 ? b : b * g.factor));
    }
    for (const [t, b] of Object.entries(traitBonuses)) if (!grouped.has(t)) out.push(b);
    return out;
}

/** Best trait total a player can carry in the role (MAX_TRAITS traits, redundant ones once). */
function bestTraitTotal(traitBonuses: Record<string, number>): number {
    return nonRedundantBonuses(traitBonuses).sort((a, b) => b - a).slice(0, MAX_TRAITS).reduce((s, b) => s + b, 0);
}

/** `equalTraitWeight`: same best trait total in every role (their average), ratios kept. In place. */
function equalizeTraits(params: Params): void {
    const totals = ROLE_NAMES.map((r) => bestTraitTotal(params.roles[r].traitBonuses));
    const rated = totals.filter((t) => t > 0);
    const target = rated.reduce((s, t) => s + t, 0) / (rated.length || 1);
    ROLE_NAMES.forEach((role, i) => {
        if (totals[i] <= 0) return; // role without rated traits: nothing to scale
        const bonuses = params.roles[role].traitBonuses;
        for (const t of Object.keys(bonuses)) bonuses[t] *= target / totals[i];
    });
}

/**
 * Calculate ideal score for a role configuration.
 * Theoretical ceiling of a perfect player in the position: stats at 99 (weighted mean
 * capped at 99) + the role's MAX_TRAITS best trait bonuses + the role's best
 * sign bonus.
 *
 * We do NOT sum all traits: their number is capped by rarity
 * (Special 4, Mythic 3, Legendary 2, Rare 1, Common 0) → at most 4. Used as the
 * normalization denominator to make scores comparable across roles.
 */
export function idealScore(config: RoleConfig): number {
    const weightSum = Object.values(config.statsWeights).reduce((a, b) => a + b, 0) || 1;
    const statScore = Object.values(config.statsWeights).reduce(
        (sum, w) => sum + 99 * (w / weightSum),
        0
    );
    const traitScore = bestTraitTotal(config.traitBonuses);
    // A player has only one sign → ceiling = the role's best sign bonus.
    const signScore = Math.max(0, ...Object.values(config.signBonuses ?? {}));
    return statScore + traitScore + signScore;
}
