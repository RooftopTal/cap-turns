import { Familiar, Item, mallPrice, print, squareRoot } from "kolmafia";
import {
  $effect,
  $familiar,
  $item,
  $items,
  $monster,
  clamp,
  get,
  have,
  SkeletonOfCrimboPast,
  sum,
  totalFamiliarWeight,
} from "libram";
import { fmtMeat as fmt } from "./prep";
import { estimateWeenValue } from "./weenValue";

/**
 * Which familiar fights freecandy's tricks, by expected meat per fight.
 *
 * The trick monsters drop next to no meat, so meat familiars are left out;
 * what's left is the Temporal Riftlet (bonus adventures, worth a turn of
 * trick-or-treating each) against familiars that drop items. The drop
 * familiars and their rates are garbo's (packages/garbo/src/familiar/
 * dropFamiliars.ts and constantValueFamiliars.ts), valued at the current
 * lowest mall price instead of garboValue.
 *
 * A "limited" familiar's drops slow down or stop as the day's count rises,
 * so cap runs one block with it and asks again. An unlimited one (the
 * Riftlet, a constant-rate dropper) stays the best once it's the best, so it
 * gets the rest of the turns.
 */

export type FightFamiliar = {
  familiar: Familiar;
  perFight: number;
  limited: boolean;
  /** For limited ones: expected fights until the next drop. */
  fightsPerDrop?: number;
  /** What it's worth per fight for good once its limited drops are done (the Cookbookbat's ingredients). */
  floor?: number;
  note: string;
};

const RIFTLET = $familiar`Temporal Riftlet`;
// freecandy's MAGIC_NUMBER: bonus adventures per pound per fight. At ~80 lb
// that's ~0.1 a fight, which matches the 15 adventures from ~155 Riftlet
// fights on 2026-12-16.
const RIFTLET_ADVS_PER_LB = 0.00123839009288;

/** Current lowest mall price; 0 for things that can't be sold. */
const price = (item: Item): number => Math.max(0, mallPrice(item));
const average = (items: Item[]): number => sum(items, price) / items.length;

type Dropper = {
  familiar: Familiar;
  /** Expected fights for drop n (0-based, the day's drop count); undefined/Infinity once it stops. */
  expected: number[] | ((n: number) => number);
  drop: Item | Item[];
  extra?: () => number;
};

const STANDARD = [3.03, 3.42, 3.91, 4.52, 5.29];
const COOKBOOK_INGREDIENTS = () =>
  (3 * average($items`Vegetable of Jarlsberg, Yeast of Boris, St. Sneaky Pete's Whey`)) / 11;

const DROPPERS: Dropper[] = [
  {
    familiar: $familiar`Fist Turkey`,
    expected: [3.91, 4.52, 4.52, 5.29, 5.29],
    drop: $item`Ambitious Turkey`,
  },
  {
    familiar: $familiar`Llama Lama`,
    expected: [3.42, 3.91, 4.52, 5.29, 5.29],
    drop: $item`llama lama gong`,
  },
  {
    familiar: $familiar`Astral Badger`,
    expected: STANDARD,
    drop: $item`astral mushroom`,
  },
  {
    familiar: $familiar`Li'l Xenomorph`,
    expected: STANDARD,
    drop: $item`transporter transponder`,
  },
  {
    familiar: $familiar`Rogue Program`,
    expected: STANDARD,
    drop: $item`Game Grid token`,
  },
  {
    familiar: $familiar`Bloovian Groose`,
    expected: STANDARD,
    drop: $item`groose grease`,
  },
  {
    familiar: $familiar`Baby Sandworm`,
    expected: STANDARD,
    drop: $item`agua de vida`,
  },
  {
    familiar: $familiar`Green Pixie`,
    // garbo: no absinthe drops while Absinthe-Minded
    expected: (n) => (have($effect`Absinthe-Minded`) ? Infinity : STANDARD[n]),
    drop: $item`tiny bottle of absinthe`,
  },
  {
    familiar: $familiar`Blavious Kloop`,
    expected: STANDARD,
    drop: $item`devilish folio`,
  },
  {
    familiar: $familiar`Galloping Grill`,
    expected: STANDARD,
    drop: $item`hot ashes`,
  },
  {
    familiar: $familiar`Grim Brother`,
    expected: STANDARD,
    drop: $item`grim fairy tale`,
  },
  {
    familiar: $familiar`Golden Monkey`,
    expected: STANDARD,
    drop: $item`powdered gold`,
  },
  {
    familiar: $familiar`Unconscious Collective`,
    expected: STANDARD,
    drop: $item`Unconscious Collective Dream Jar`,
  },
  {
    familiar: $familiar`Ms. Puck Man`,
    expected: Array($familiar`Ms. Puck Man`.dropsLimit).fill(12.85),
    drop: $item`power pill`,
    extra: () => price($item`yellow pixel`),
  },
  {
    familiar: $familiar`Puck Man`,
    expected: Array($familiar`Puck Man`.dropsLimit).fill(12.85),
    drop: $item`power pill`,
    extra: () => price($item`yellow pixel`),
  },
  {
    familiar: $familiar`Adventurous Spelunker`,
    expected: [7.0],
    drop: $item`Tales of Spelunking`,
  },
  {
    familiar: $familiar`Angry Jung Man`,
    expected: [30.0],
    drop: $item`psychoanalytic jar`,
  },
  {
    familiar: $familiar`Grimstone Golem`,
    expected: [45.0],
    drop: $item`grimstone mask`,
  },
  {
    familiar: $familiar`Cookbookbat`,
    expected: [33.0],
    drop: $items`Recipe of Before Yore: Deep Dish of Legend, Recipe of Before Yore: Pizza of Legend, Recipe of Before Yore: Calzone of Legend, Recipe of Before Yore: plain calzone, Recipe of Before Yore: roasted vegetable focaccia, Recipe of Before Yore: baked veggie ricotta, Recipe of Before Yore: roasted vegetable of J., Recipe of Before Yore: Pete's rich ricotta, Recipe of Before Yore: Boris's bread, Recipe of Before Yore: Boris's beer, Recipe of Before Yore: honey bun of Boris, Recipe of Before Yore: ratatouille de Jarlsberg, Recipe of Before Yore: Jarlsberg's vegetable soup, Recipe of Before Yore: Pete's wily whey bar, Recipe of Before Yore: St. Pete's sneaky smoothie`,
    extra: COOKBOOK_INGREDIENTS,
  },
  {
    familiar: $familiar`Hobo in Sheep's Clothing`,
    expected: (n) => 10 * n + 10,
    drop: $item`grubby wool`,
  },
  {
    familiar: $familiar`Jill-of-All-Trades`,
    expected: (n) => 3 * Math.pow(20, n),
    drop: $item`map to a candy-rich block`,
  },
  {
    familiar: $familiar`Rockin' Robin`,
    expected: (n) => (n === $familiar`Rockin' Robin`.dropsToday ? clamp(30 - get("rockinRobinProgress"), 1, 30) : 30),
    drop: $item`robin's egg`,
  },
  {
    familiar: $familiar`Optimistic Candle`,
    expected: (n) =>
      n === $familiar`Optimistic Candle`.dropsToday ? clamp(30 - get("optimisticCandleProgress"), 1, 30) : 30,
    drop: $item`glob of melted wax`,
  },
  {
    familiar: $familiar`Garbage Fire`,
    expected: (n) => (n === $familiar`Garbage Fire`.dropsToday ? clamp(30 - get("garbageFireProgress"), 1, 30) : 30),
    drop: $items`burning newspaper, extra-toasted half sandwich, mulled hobo wine`,
  },
];

/** Constant-rate droppers: no daily limit, so the value never changes. */
const CONSTANT: { familiar: Familiar; perFight: () => number }[] = [
  {
    familiar: $familiar`Obtuse Angel`,
    perFight: () => 0.02 * price($item`time's arrow`),
  },
  {
    familiar: $familiar`Shorter-Order Cook`,
    perFight: () =>
      average($items`short beer, short stack of pancakes, short stick of butter, short glass of water, short white`) /
      11,
  },
  {
    familiar: $familiar`Twitching Space Critter`,
    perFight: () => Math.min(price($item`twitching space egg`) * 0.0002, 690),
  },
  { familiar: $familiar`Cookbookbat`, perFight: COOKBOOK_INGREDIENTS },
  {
    familiar: $familiar`Mini Kiwi`,
    perFight: () => clamp(totalFamiliarWeight($familiar`Mini Kiwi`) * 0.005, 0, 1) * price($item`mini kiwi`),
  },
  {
    familiar: $familiar`Quantum Entangler`,
    perFight: () => price($item`quantized familiar experience`) / 11,
  },
  {
    familiar: $familiar`Peace Turkey`,
    perFight: () =>
      (average($items`whirled peas, whirled peas, piece of cake, peace shooter`) *
        (0.24 + squareRoot(totalFamiliarWeight($familiar`Peace Turkey`)) / 100)) /
      2,
  },
  {
    familiar: $familiar`XO Skeleton`,
    perFight: () => average($items`X, O`) / 9,
  },
];

const SKELETON = $familiar`Skeleton of Crimbo Past`;
// Almost every trick fight is this kid (a dude: 0.5 knucklebones a fight;
// 2026-12-16 saw ~0.53). libram returns 0 once _knuckleboneDrops hits 100.
const TRICK_MONSTER = $monster`kid who is too old to be Trick-or-Treating`;

/**
 * garbo's knucklebone value (garbo-lib value.ts): the best of the skeleton
 * shop's top-tier items, over 2,687, its average price in knucklebones.
 * Knucklebones can't be sold, so this is what they buy, not what they fetch.
 */
export function knuckleboneValue(): number {
  return Math.max(...$items`tiny plastic sword, A Crimbo Carol\, Ch. 1, Rethinking Candy`.map(price)) / 2687;
}

function expectedFights(d: Dropper): number {
  const n = d.familiar.dropsToday;
  const fights = Array.isArray(d.expected) ? d.expected[n] : d.expected(n);
  return fights && fights > 0 ? fights : Infinity;
}

/** Every owned candidate, best first. */
export function fightFamiliarOptions(exclude: Familiar[] = []): FightFamiliar[] {
  const options: FightFamiliar[] = [];

  if (have(SKELETON)) {
    const bones = SkeletonOfCrimboPast.expectedBones(TRICK_MONSTER);
    if (bones > 0) {
      const each = knuckleboneValue();
      options.push({
        familiar: SKELETON,
        perFight: bones * each,
        limited: true,
        fightsPerDrop: 1 / bones,
        note: `${bones} knucklebones/fight at ${fmt(each)} each (${get("_knuckleboneDrops")}/100 today)`,
      });
    }
  }

  if (have(RIFTLET)) {
    const weight = totalFamiliarWeight(RIFTLET);
    const advs = clamp(RIFTLET_ADVS_PER_LB * weight, 0, 1);
    const turnValue = estimateWeenValue().perTurn;
    options.push({
      familiar: RIFTLET,
      perFight: advs * turnValue,
      limited: false,
      note: `${advs.toFixed(3)} adventures/fight at ${weight} lb, x ${fmt(turnValue)}/turn`,
    });
  }

  for (const d of DROPPERS) {
    if (!have(d.familiar)) continue;
    const fights = expectedFights(d);
    if (fights === Infinity) continue;
    const drop = Array.isArray(d.drop) ? average(d.drop) : price(d.drop);
    options.push({
      familiar: d.familiar,
      perFight: drop / fights + (d.extra?.() ?? 0),
      limited: true,
      fightsPerDrop: fights,
      note: `drop ${d.familiar.dropsToday + 1} (${fmt(drop)}) every ~${fights.toFixed(1)} fights`,
    });
  }

  for (const c of CONSTANT) {
    if (!have(c.familiar)) continue;
    options.push({
      familiar: c.familiar,
      perFight: c.perFight(),
      limited: false,
      note: "constant rate",
    });
  }

  // A familiar can be in both lists (the Cookbookbat: one recipe a day on top
  // of endless ingredients). Keep its better entry; while that's the limited
  // one, say what it falls back to once the drop is done.
  const best = new Map<Familiar, FightFamiliar>();
  for (const o of options) {
    const seen = best.get(o.familiar);
    if (!seen) {
      best.set(o.familiar, o);
      continue;
    }
    const [hi, lo] = o.perFight > seen.perFight ? [o, seen] : [seen, o];
    best.set(
      o.familiar,
      hi.limited && !lo.limited
        ? {
            ...hi,
            floor: lo.perFight,
            note: `${hi.note}; then ${fmt(lo.perFight)}/fight for good`,
          }
        : hi,
    );
  }
  return [...best.values()].filter((o) => !exclude.includes(o.familiar)).sort((a, b) => b.perFight - a.perFight);
}

/**
 * Whether the best familiar can have the rest of the turns in one go: it has
 * no limit, or what it's worth for good (its floor) already beats everything
 * else. Limited values only fall and constant ones stay put, so nothing can
 * overtake it later.
 */
export function runsTheRest(options: FightFamiliar[]): boolean {
  const [best, next] = options;
  if (!best || !best.limited) return true;
  return best.floor !== undefined && best.floor >= (next?.perFight ?? 0);
}

/** Owned familiars that are out of drops for today, and why. */
export function exhaustedFamiliars(): { familiar: Familiar; note: string }[] {
  const fresh = new Set(fightFamiliarOptions().map((o) => o.familiar));
  const out: { familiar: Familiar; note: string }[] = [];
  if (have(SKELETON) && !fresh.has(SKELETON)) {
    out.push({
      familiar: SKELETON,
      note: `${get("_knuckleboneDrops")}/100 knucklebones today`,
    });
  }
  for (const d of DROPPERS) {
    if (!have(d.familiar) || fresh.has(d.familiar) || out.some((o) => o.familiar === d.familiar)) continue;
    const absinthe = d.familiar === $familiar`Green Pixie` && have($effect`Absinthe-Minded`);
    out.push({
      familiar: d.familiar,
      note: absinthe ? "no absinthe while Absinthe-Minded" : `${d.familiar.dropsToday} drops today, no more`,
    });
  }
  return out;
}

/**
 * Prints the ranking; `cap weenfamiliars`. Colours as in the other reports:
 * the pick in green, the rest in the default text colour, exhausted ones in
 * gray, so it reads on a dark gCLI too.
 */
export function reportFightFamiliars(count = 12): void {
  const options = fightFamiliarOptions();
  print("Fresh familiars for trick-or-treat fights, meat per fight:", "blue");
  if (!options.length) print("  none");
  const restNow = runsTheRest(options);
  options.slice(0, count).forEach((o, i) => {
    const how = i === 0 && restNow ? " (rest of the turns)" : o.limited ? " (rechecked each block)" : "";
    const line = `${fmt(o.perFight)}  ${o.familiar}${how} -- ${o.note}`;
    if (i === 0) print(line, "green");
    else print(line);
  });
  const exhausted = exhaustedFamiliars();
  if (exhausted.length) {
    print("Exhausted familiars, no more drops today:", "blue");
    for (const e of exhausted) print(`         ${e.familiar} -- ${e.note}`, "gray");
  }
}
