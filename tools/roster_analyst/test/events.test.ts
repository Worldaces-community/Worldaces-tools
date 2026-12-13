import { describe, it, expect, afterEach } from "vitest";
import { normalizeParams, idealScore } from "../src/config/roleConfig";
import { parseCSVText } from "../src/models/playerParser";
import { scorePlayer } from "../src/scoring/scorer";
import { detectEvent } from "../src/config/events";
import type { Player } from "../src/types";

const role = (traitBonuses: Record<string, number> = {}) => ({ statsWeights: { spike: 1 }, traitBonuses, signBonuses: {} });

function baseParams(extra: Record<string, unknown> = {}) {
    return {
        traitWeight: 2,
        roles: {
            setter: role({ "Master Mind": 4 }),
            outsideHitter: role({ Marksman: 3 }),
            middleBlocker: role(),
            oppositeHitter: role(),
            libero: role(),
        },
        events: {
            epicBall: {
                traitWeight: 1,
                offensiveStackFactor: 0.5,
                roles: { outsideHitter: { traitBonuses: { Hex: 8, Thunder: 6, Heal: 10, Marksman: 99 } } },
                settings: { lineup: { subObjectiveWeight: 0.8 } },
            },
        },
        ...extra,
    };
}

const player = (traits: string[], spike = 60): Player =>
    ({ fullName: "P", traits, roles: ["Outside Hitter"], spike, sign: null } as unknown as Player);

afterEach(() => normalizeParams(baseParams({ eventMode: "none" })));

describe("event values", () => {
    it("are not applied without event traits in the roster", () => {
        const p = normalizeParams(baseParams(), [player(["Marksman"])]);
        expect(p.activeEvent).toBeNull();
        expect(p.roles.outsideHitter.traitBonuses).toEqual({ Marksman: 6 });
        expect(p.settings!.lineup!.subObjectiveWeight).toBe(0.5);
    });

    it("are merged when a player carries an event trait (auto)", () => {
        const p = normalizeParams(baseParams(), [player(["Heal"])]);
        expect(p.activeEvent).toEqual({ id: "epicBall", name: "Epic Ball", offensiveStackFactor: 0.5 });
        // Profile bonuses in effective points (× traitWeight 2), event bonuses × the event weight;
        // a non-event trait in the event block is ignored.
        expect(p.roles.outsideHitter.traitBonuses).toEqual({ Marksman: 6, Hex: 8, Thunder: 6, Heal: 10 });
        expect(p.traitWeight).toBe(1);
        expect(p.settings!.lineup!.subObjectiveWeight).toBe(0.8);
    });

    it("follow eventMode", () => {
        expect(normalizeParams(baseParams({ eventMode: "none" }), [player(["Heal"])]).activeEvent).toBeNull();
        expect(normalizeParams(baseParams({ eventMode: "epicBall" }), [player([])]).activeEvent?.id).toBe("epicBall");
    });

    it("stack the offensive traits: best in full, the others × factor", () => {
        const p = normalizeParams(baseParams(), [player(["Heal"])]);
        const cfg = p.roles.outsideHitter;
        const both = scorePlayer(player(["Hex", "Thunder", "Heal"]), cfg);
        const ideal = idealScore(cfg);
        // Hex 8 + Thunder 6 × 0.5 + Heal 10 = 21 raw points.
        expect(both.traitScore).toBeCloseTo((21 / ideal) * 99, 6);
        // Ceiling: Heal 10, Hex 8, Marksman 6, Thunder × 0.5 = 3.
        expect(ideal).toBeCloseTo(99 + 10 + 8 + 6 + 3, 6);
    });
});

describe("event rosters", () => {
    it("translate the French event trait names and the Event rarity", () => {
        const csv = "Prénom,Nom,Rareté,Rôles,Traits\nA,B,Événement,Libéro,Soin; Purification; Vengeance\nC,D,Event,Setter,Spread; Empower; Martyr\n";
        const players = parseCSVText(csv);
        expect(players[0].traits).toEqual(["Heal", "Cleanse", "Revenge"]);
        expect(players[0].rarity).toBe("Event");
        expect(detectEvent(players)?.id).toBe("epicBall");
    });
});
