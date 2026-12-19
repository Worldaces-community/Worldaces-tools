import { describe, it, expect, beforeEach } from "vitest";
import { Player, RoleName, ScoredPlayer } from "../src/types";
import { recruitGains } from "../src/analysis/recruitmentAnalyzer";
import { LineupBuilder } from "../src/lineup/lineupBuilder";
import { applySettings, resolveSettings } from "../src/config/settings";

/** Minimal scored player, no sign (neutral chemistry). */
function sp(fullName: string, score: number): ScoredPlayer {
    const player = { fullName, sign: null, traits: [] } as unknown as Player;
    return { player, score, statScore: score, traitScore: 0, signScore: 0, connectionScore: 0 };
}

beforeEach(() => {
    applySettings(resolveSettings({}));
    LineupBuilder.clearCache();
});

describe("recruitment gain = best 5-1 recomputed with the recruit", () => {
    // V is the best OH (90) but plays libero (85): the other liberos are weak.
    const rankings: Record<RoleName, ScoredPlayer[]> = {
        setter: [sp("S1", 80), sp("S2", 60)],
        outsideHitter: [sp("V", 90), sp("A", 70), sp("B", 70), sp("C", 60), sp("D", 60)],
        middleBlocker: [sp("M1", 80), sp("M2", 80), sp("M3", 60), sp("M4", 60)],
        oppositeHitter: [sp("O1", 80), sp("O2", 60)],
        libero: [sp("V", 85), sp("L2", 50), sp("L3", 50)],
    };

    it("a libero recruit frees the versatile player for OH and beats an OH recruit", () => {
        const base = new LineupBuilder(rankings).buildFiveOneLineup().lineup;
        expect(base["Libero"]?.player.fullName).toBe("V");

        const gains = recruitGains(rankings, ["libero", "outsideHitter"], 78);
        const lib = gains.get("libero")!;
        const oh = gains.get("outsideHitter")!;
        expect(lib.moves).toContain("V LIB → OH");
        expect(lib.gain).toBeGreaterThan(oh.gain);
        // The weakest-starter view would have said the opposite (libero at 85, OH at 70).
        expect(oh.gain).toBeGreaterThan(0);
    });

    it("a recruit below every starter only improves the bench (and reserves)", () => {
        const gains = recruitGains(rankings, ["setter"], 70);
        const s = gains.get("setter")!;
        expect(s.moves).toEqual([]);
        // Bench 60 → 70, S2 (60) moves down to the reserve.
        expect(s.gain).toBeCloseTo(
            LineupBuilder.subObjectiveWeight * 10 + LineupBuilder.reserveObjectiveWeight * 60, 6);
    });
});
