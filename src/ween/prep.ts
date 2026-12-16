import {
  allNormalOutfits,
  canEquip,
  closetAmount,
  displayAmount,
  equippedAmount,
  historicalPrice,
  Item,
  itemAmount,
  outfit as wear,
  outfitPieces,
  outfitTreats,
  print,
  putCloset,
  putDisplay,
  takeCloset,
  takeDisplay,
  toItem,
} from "kolmafia";
import { sum } from "libram";

/**
 * Picking freecandy's outfit and getting it into inventory, which is all
 * freecandy looks at: pvp-safety closets anything over 20k, and some gear
 * lives in the display case. planTreatOutfit has no side effects, so the
 * Halloween guard can show it.
 *
 * cap passes the outfit as both freecandy's treatOutfit and trickOutfit.
 * Left to itself freecandy fights its tricks in a Halloween costume hat
 * (wolfman mask, mummy costume, ...), and then visits the next block's treat
 * houses still wearing it unless the treat outfit has a hat of its own -- and
 * KoL throws away a costume hat worn at a treat house. On 2026-12-16 that ate
 * ~51 mummy costumes, then a wolfman mask, and KoLmafia's lost track of the hat
 * crashed freecandy. Any full outfit counts as a costume for tricks too, and
 * the trick monsters are trivial, so one outfit for both needs no hat at all.
 */

type Source = "closet" | "display";
type Pull = { item: Item; from: Source };

export const fmtMeat = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const inHand = (item: Item) => itemAmount(item) + equippedAmount(item);
export const historical = (item: Item) => Math.max(0, historicalPrice(item));

function sourceOf(item: Item): Source | null {
  if (closetAmount(item) > 0) return "closet";
  if (displayAmount(item) > 0) return "display";
  return null;
}

function take(pull: Pull): boolean {
  return pull.from === "closet" ? takeCloset(1, pull.item) : takeDisplay(1, pull.item);
}

/** Average value of one candy from an outfit's treat house. */
export function treatValue(outfit: string, price: (item: Item) => number): number {
  return sum(Object.entries(outfitTreats(outfit)), ([name, chance]) => chance * price(toItem(name)));
}

// ---------- treat outfit ----------

export type OutfitOption = { outfit: string; treat: number; pulls: Pull[] };

/** Every treat outfit we could wear today, from inventory, closet or display
 * case, best treat first (historical prices, so no mall searches). */
export function treatOutfitOptions(): OutfitOption[] {
  const options: OutfitOption[] = [];
  // Typed as string[], but KoLmafia returns a map of outfit id -> name, which
  // arrives as a plain object: not iterable.
  for (const name of Object.values(allNormalOutfits() as unknown as Record<string, string>)) {
    if (!Object.keys(outfitTreats(name)).length) continue;
    const pieces = outfitPieces(name);
    if (!pieces.every((p) => canEquip(p))) continue;
    const pulls: Pull[] = [];
    let available = true;
    for (const piece of pieces) {
      if (inHand(piece) > 0) continue;
      const from = sourceOf(piece);
      if (!from) {
        available = false;
        break;
      }
      pulls.push({ item: piece, from });
    }
    if (available) options.push({ outfit: name, treat: treatValue(name, historical), pulls });
  }
  return options.sort((a, b) => b.treat - a.treat);
}

/**
 * Prints the best trick-or-treating outfits in the game (by the historical
 * price of their treat), whether we own them, where the pieces are, and what
 * the missing ones would cost -- to spot one worth buying.
 */
export function reportTreatOutfits(count = 20): void {
  const rows = Object.values(allNormalOutfits() as unknown as Record<string, string>)
    .filter((name) => Object.keys(outfitTreats(name)).length > 0)
    .map((name) => ({ name, treat: treatValue(name, historical), pieces: outfitPieces(name) }))
    .sort((a, b) => b.treat - a.treat)
    .slice(0, count);
  print(`Best trick-or-treating outfits (treat value per candy, historical prices; 3 candies a block):`, "blue");
  rows.forEach(({ name, treat, pieces }, i) => {
    const missing = pieces.filter((p) => inHand(p) === 0 && !sourceOf(p));
    const stored = pieces.filter((p) => inHand(p) === 0 && sourceOf(p));
    const cantWear = pieces.filter((p) => !canEquip(p));
    let status: string;
    let color: string | undefined;
    if (missing.length) {
      const cost = sum(missing, historical);
      status = `missing ${missing.map((p) => p.name).join(", ")}${cost ? ` (~${fmtMeat(cost)} to buy)` : ""}`;
      color = "gray";
    } else if (stored.length) {
      status = `owned; in closet/display: ${stored.map((p) => p.name).join(", ")}`;
      color = "orange";
    } else {
      status = "owned";
      color = "green";
    }
    if (cantWear.length) status += `; can't wear ${cantWear.map((p) => p.name).join(", ")} yet`;
    print(`${i + 1}. ${name}: ${fmtMeat(treat)} -- ${status}`, color);
  });
}

/** Only fetch gear out of storage for a real gain: not worth exposing it to
 * PvP for a few percent. */
const PULL_MARGIN = 1.05;

/** The outfit freecandy should get: the best one in hand, unless one we'd
 * have to fetch is clearly better. */
export function planTreatOutfit(): OutfitOption | null {
  const options = treatOutfitOptions();
  const bestInHand = options.find((o) => !o.pulls.length) ?? null;
  const best = options[0] ?? null;
  if (best && best.pulls.length && (!bestInHand || best.treat > bestInHand.treat * PULL_MARGIN)) return best;
  return bestInHand;
}

/** Fetches the planned outfit's pieces. Returns what it took, for putBack. */
export function pullTreatOutfit(plan: OutfitOption | null): Pull[] {
  if (!plan || !plan.pulls.length) return [];
  const taken = plan.pulls.filter(take);
  print(`Took ${plan.outfit} out (${taken.map((p) => `${p.item.name} from ${p.from}`).join(", ")}) for trick-or-treating`, "blue");
  return taken;
}

/** Returns pulled pieces to where they came from. */
export function putBack(pulls: Pull[]): void {
  if (!pulls.length) return;
  wear("birthday suit");
  for (const { item, from } of pulls) {
    if (itemAmount(item) < 1) continue;
    if (from === "closet") putCloset(1, item);
    else putDisplay(1, item);
  }
  print(`Put back ${pulls.map((p) => p.item.name).join(", ")}`, "blue");
}
