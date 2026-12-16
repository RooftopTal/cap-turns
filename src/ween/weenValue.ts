import { Item, mallPrice, print } from "kolmafia";
import { $familiar, $item, $items, have, sum } from "libram";
import { VALUE_MORNING } from "../lib/constants";
import { fmtMeat as fmt, planTreatOutfit, treatOutfitOptions, treatValue } from "./prep";

/**
 * What a turn of trick-or-treating is worth, worked out the way freecandy
 * does it (its baseAdventureValue). Per block of 12 houses (5 adventures):
 * - 3 houses give the outfit's candy (x1.6 with a Trick-or-Treating Tot);
 * - 4 houses give a generic candy. freecandy leaves these out; we count them,
 *   but show them separately;
 * - 1 block in 5 has a star house: a huge bowl of candy;
 * - with the Tot, each block also averages 0.8 Prunets;
 * - the 5 fights are free, and their small drops aren't counted.
 * The outfit is the one cap will hand freecandy (see prep.ts), which may
 * come out of the closet or display case first.
 */
export type WeenEstimate = {
  outfit: string | null;
  perTurn: number;
  outfitCandy: number; // per turn
  bowl: number; // per turn
  generic: number; // per turn
  prunets: number; // per turn
  compareTo: number;
};

const BLOCK_TURNS = 5;
const STAR_HOUSE_CHANCE = 0.2;
const GENERIC_TREATS = $items`Swizzler, Milk Studs, PEEZ dispenser, box of Dweebs, bag of W&Ws`;

/** Current lowest mall price; 0 for things that can't be sold. */
const value = (item: Item): number => Math.max(0, mallPrice(item));

export function estimateWeenValue(): WeenEstimate {
  const haveTot = have($familiar`Trick-or-Treating Tot`);
  const outfit = planTreatOutfit()?.outfit ?? null;
  const outfitCandy = outfit ? (3 * treatValue(outfit, value) * (haveTot ? 1.6 : 1)) / BLOCK_TURNS : 0;
  const bowl = (STAR_HOUSE_CHANCE * value($item`huge bowl of candy`)) / BLOCK_TURNS;
  const generic = (4 * sum(GENERIC_TREATS, value)) / GENERIC_TREATS.length / BLOCK_TURNS;
  const prunets = haveTot ? (4 * 0.2 * value($item`Prunets`)) / BLOCK_TURNS : 0;
  return {
    outfit,
    perTurn: outfitCandy + bowl + generic + prunets,
    outfitCandy,
    bowl,
    generic,
    prunets,
    compareTo: VALUE_MORNING,
  };
}

/** Prints the estimate (green if trick-or-treating beats a garbo turn, red if
 * not), what cap will fetch for it, and the best outfits owned. */
export function reportWeenValue(): WeenEstimate {
  const e = estimateWeenValue();
  const diff = e.perTurn - e.compareTo;
  const color = diff > 0 ? "green" : "red";
  print(
    `Ween estimate: ~${fmt(e.perTurn)} meat/turn trick-or-treating vs ${fmt(e.compareTo)} for a garbo turn ` +
      `(${diff > 0 ? "+" : ""}${fmt(diff)})`,
    color,
  );
  print(
    `  outfit: ${e.outfit ?? "none wearable!"} -- outfit candy ${fmt(e.outfitCandy)}, huge bowl ${fmt(e.bowl)}, ` +
      `generic candy ${fmt(e.generic)}${e.prunets ? `, Prunets ${fmt(e.prunets)}` : ""} (per turn, at current mall prices)`,
    color,
  );

  const plan = planTreatOutfit();
  if (plan?.pulls.length) {
    print(`  will take out for it: ${plan.pulls.map((p) => `${p.item.name} (${p.from})`).join(", ")}; put back afterwards`);
  }
  const options = treatOutfitOptions().slice(0, 4);
  print(
    "  best outfits you own (treat value each, historical prices): " +
      (options.map((o) => `${o.outfit} ${fmt(o.treat)}${o.pulls.length ? " (in closet/display)" : ""}`).join("; ") ||
        "none"),
  );
  return e;
}
