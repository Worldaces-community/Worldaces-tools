/**
 * Role types for World Aces roster analysis
 */

import type { Settings } from "../config/settings";

export type RoleName = "setter" | "outsideHitter" | "middleBlocker" | "oppositeHitter" | "libero";

export interface RoleConfig {
    statsWeights: Record<string, number>;
    traitBonuses: Record<string, number>;
    /** (Light) bonus for the value of the sign effect for this role (not the setter). */
    signBonuses?: Record<string, number>;
    /**
     * Setter only: points earned per connected attacker (chemistry(setter) +
     * chemistry(attacker) ≥ 3). The setter activates no sign effect.
     */
    connectionBonus?: number;
}

export interface Params {
    /**
     * Global multiplier of the traitBonuses (applied on load by
     * loadParams): a trait rated r adds r × traitWeight points. Not a share
     * of the score. Default 1.
     */
    traitWeight?: number;
    /**
     * true: traits weigh the same in every role. Each role's trait bonuses are rescaled so that
     * its MAX_TRAITS best ones add up to the same total (the average of the roles); the ratios
     * between a role's traits do not change. Default false. Ignored when event values apply.
     */
    equalTraitWeight?: boolean;
    /**
     * Global multiplier of the signBonuses and of the setter's
     * connectionBonus (applied on load), like traitWeight. Default 1.
     */
    signWeight?: number;
    roles: Record<RoleName, RoleConfig>;
    /** Analysis thresholds / weights (see config/settings.ts); completed with the defaults. */
    settings?: Partial<Settings>;
    /**
     * Which event values apply (config/events.ts): "auto" (default) = the event whose traits
     * the roster carries, "none" = never, or an event id (e.g. "epicBall").
     */
    eventMode?: string;
    /** Values of each event (`events.<id>`), merged over the profile when the event applies. */
    events?: Record<string, EventParams>;
    /** Set by normalizeParams: the event whose values were merged (null = none). */
    activeEvent?: { id: string; name: string; offensiveStackFactor: number } | null;
}

/** User values of an event (`events.<id>` block of params.json). */
export interface EventParams {
    /** Multiplies the event's trait bonuses (default 1). */
    traitWeight?: number;
    /**
     * A ball carries a single effect: on one player the best offensive event trait counts in
     * full, each other one × this factor (1 = they add up, 0 = only the best). Default 1.
     */
    offensiveStackFactor?: number;
    /** Event trait bonuses per role (points, like `roles.<role>.traitBonuses`). */
    roles?: Partial<Record<RoleName, { traitBonuses?: Record<string, number> }>>;
    /** Settings that replace the profile's during the event (e.g. lineup.subObjectiveWeight). */
    settings?: Record<string, unknown>;
}
