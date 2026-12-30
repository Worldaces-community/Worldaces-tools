import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { idealScore, MAX_TRAITS, normalizeParams } from "../src/config/roleConfig";
import { applySettings, resolveSettings } from "../src/config/settings";
import { LineupBuilder } from "../src/lineup/lineupBuilder";
import { Player, RoleName, ScoredPlayer } from "../src/types";
import { recruitGains } from "../src/analysis/recruitmentAnalyzer";

const ROLES: RoleName[] = ["setter", "outsideHitter", "middleBlocker", "oppositeHitter", "libero"];
const profile = (extra: object = {}) => ({
    roles: Object.fromEntries(ROLES.map((r) => [r, {
        statsWeights: { serve: 5 },
        traitBonuses: r === "libero" ? { "Last Resort": 14, Guardian: 10, "Meteor Serve": 3, "Float Serve": 2 } : { Vigorous: 8, Marksman: 4 },
        signBonuses: {},
    }])),
    ...extra,
});
const reset = () => { applySettings(resolveSettings({})); LineupBuilder.clearCache(); };
beforeEach(reset);
afterEach(reset);

describe("equalTraitWeight", () => {
    it("gives every role the same ceiling and keeps the ratios inside a role", () => {
        const p = normalizeParams(profile({ equalTraitWeight: true, traitWeight: 0.5 }));
        const ideals = ROLES.map((r) => idealScore(p.roles[r]));
        for (const i of ideals) expect(i).toBeCloseTo(ideals[0], 6);
        // Average of the best totals: (4 × 12 + 27) / 5 = 15, × traitWeight.
        expect(ideals[0]).toBeCloseTo(99 + 15 * 0.5, 6);
        const t = p.roles.libero.traitBonuses;
        expect(t["Last Resort"] / t.Guardian).toBeCloseTo(1.4, 6);
        expect(MAX_TRAITS).toBe(4);
    });
    it("changes nothing by default", () => {
        expect(normalizeParams(profile()).roles.libero.traitBonuses["Last Resort"]).toBe(14);
    });
    it("leaves a role without rated traits alone", () => {
        const raw: any = profile({ equalTraitWeight: true });
        raw.roles.setter.traitBonuses = { Vigorous: 0 };
        const p = normalizeParams(raw);
        expect(p.roles.setter.traitBonuses.Vigorous).toBe(0);
        expect(idealScore(p.roles.libero)).toBeCloseTo(idealScore(p.roles.middleBlocker), 6);
    });
});

describe("lineup.subRoleWeights", () => {
    const sp = (fullName: string, score: number): ScoredPlayer => ({
        player: { fullName, sign: null, traits: [] } as unknown as Player,
        score, statScore: score, traitScore: 0, signScore: 0, connectionScore: 0,
    });
    // X can be the substitute of the setter (75) or of the opposite (70).
    const rankings: Record<RoleName, ScoredPlayer[]> = {
        setter: [sp("S1", 80), sp("X", 75), sp("S2", 60)],
        outsideHitter: [sp("A", 80), sp("B", 80), sp("C", 60), sp("D", 60)],
        middleBlocker: [sp("M1", 80), sp("M2", 80), sp("M3", 60), sp("M4", 60)],
        oppositeHitter: [sp("O1", 80), sp("X", 70), sp("O2", 60)],
        libero: [sp("L1", 80), sp("L2", 50)],
    };
    const subs = () => {
        const b = new LineupBuilder(rankings);
        const { lineup } = b.buildFiveOneLineup();
        const defs = LineupBuilder.getFiveOneSubSlots();
        return Object.fromEntries(b.getSubstitutes(lineup, defs).map((s, j) => [defs[j].role, s.sub?.player.fullName]));
    };
    const withWeights = (subRoleWeights: object) => applySettings(resolveSettings({ lineup: { subObjectiveWeight: 0.6, reserveObjectiveWeight: 0.1, subRoleWeights } }));

    it("sends a versatile substitute where the bench weighs more (cache keyed on the weights)", () => {
        withWeights({});
        expect(subs().setter).toBe("X");
        withWeights({ setter: 0.5 });
        expect(subs()).toMatchObject({ oppositeHitter: "X", setter: "S2" });
    });
    it("lowers the value of a bench-only libero recruit", () => {
        withWeights({});
        const full = recruitGains(rankings, ["libero"], 78).get("libero")!.gain;
        withWeights({ libero: 0.25 });
        expect(recruitGains(rankings, ["libero"], 78).get("libero")!.gain).toBeLessThan(full);
    });
    it("ignores unknown roles and values outside 0-1", () => {
        expect(resolveSettings({ lineup: { subRoleWeights: { setter: 2, coach: 0.5, libero: 0.5 } } }).lineup.subRoleWeights).toEqual({ libero: 0.5 });
    });
});
