import { cliExecute, myAdventures, print } from "kolmafia";
import { get, set } from "libram";
import {
  TURNS_TO_SAVE_OVERNIGHT,
  VALUE_EVENING,
  VALUE_MORNING,
  VALUE_OVERDRUNK,
  VALUE_WEEN_OVERRIDE,
  WORTHWHILE_ADVS,
} from "../lib/constants";
import { assertReachedTrashIsland, checkWorthGarboing, garboTarget, safeGarbo } from "./cap_garbo";
import { drinkNightcap } from "../consumption/drinkNightcap";
import { genericLoopStuff } from "./loop";
import { stooperDrink } from "../consumption/stooperDrink";
import { useCenser } from "../daily/useCenser";
import { planTreatOutfit, pullTreatOutfit, putBack } from "../ween/prep";

/**
 * Ported from daily-cap.ash's aftercore_actions().
 *
 * `valueOverride` replaces the leg's usual valueOfAdventure. It exists for
 * the leg that follows a multi-day ascension finishing: that runs in the
 * evening slot, but it's the day's first farming, so main.ts values it
 * between the two halves instead of at the evening rate. Nothing else about
 * the leg changes -- it still holds back the overnight turns and ends at the
 * nightcap.
 *
 * `doRealms` false skips PirateRealm/FantasyRealm after garbo; see safeGarbo.
 */
export function aftercoreActions(isMorning: boolean, doRealms: boolean, valueOverride?: number): void {
  print("Starting aftercore actions");

  // TODO make this more sensible
  cliExecute("cast generate irony");
  set("_generateIronyUsed", 0);
  cliExecute("cast generate irony");

  let turnsToSave: number;
  if (isMorning) {
    const value = valueOverride ?? VALUE_MORNING;
    print(`first half of loop; value is: ${value}`);
    set("valueOfAdventure", value);
    turnsToSave = 0; // use all turns in the first half of loop
  } else {
    const value = valueOverride ?? VALUE_EVENING;
    const half = valueOverride === undefined ? "second half of loop" : "first farming of the day, in the evening slot";
    print(`${half}; value is: ${value}`);
    set("valueOfAdventure", value);
    turnsToSave = TURNS_TO_SAVE_OVERNIGHT; // see constants.ts; currently none
  }

  genericLoopStuff();
  safeGarbo(turnsToSave, doRealms, !isMorning);

  if (isMorning) {
    if (myAdventures() > WORTHWHILE_ADVS) {
      print("Trying to overdrink while there's still adventures left", "red");
      throw new Error("shouldn't be drinking here");
    }

    // we only do this in the morning to eke out a few more garbo turns; in
    // the evening we do this as part of the nightcap, since the turns are
    // better spent garbo'ing with a real familiar the next day
    stooperDrink();
    drinkNightcap(VALUE_OVERDRUNK, true);

    cliExecute("garbo ascend");
  }

  useCenser();
}

/**
 * Ported from daily-cap.ash's trick_or_treat(). The leg is valued at
 * `cap_valueWeen` if set, else the leg's usual value (daily-cap.ash used
 * VALUE_MORNING for both legs).
 */
export function trickOrTreat(isMorning: boolean): void {
  print("starting to knock on doors");
  const loopValue = VALUE_WEEN_OVERRIDE || (isMorning ? VALUE_MORNING : VALUE_EVENING);
  print(`ween loop; value is: ${loopValue}`);
  set("valueOfAdventure", loopValue);

  genericLoopStuff();

  // Cockroach farm -- garbo sets up the PirateRealm side itself
  checkWorthGarboing();
  const target = garboTarget();
  const garboCommand = `garbo ${target}nobarf`;
  print(`Garbo command: ${garboCommand}`);
  cliExecute(garboCommand);
  assertReachedTrashIsland(target);

  // If garbo didn't diet, diy
  cliExecute("CONSUME ALL");

  // trick/treat
  // One outfit for treats and tricks, so freecandy never wears (and loses) a
  // costume hat -- see prep.ts. Fetched from the closet/display case if it's
  // worth it, and put back after, even if freecandy throws. (An abort can't be
  // caught; then pvp-safety re-closets anything valuable at the end of the day.)
  const plan = planTreatOutfit();
  if (!plan) throw new Error("No outfit to trick-or-treat in");
  const pulled = pullTreatOutfit(plan);
  try {
    runFreecandy(plan.outfit);

    // overdrink
    if (isMorning) {
      if (myAdventures() > WORTHWHILE_ADVS) {
        print("Trying to overdrink while there's still adventures left", "red");
        throw new Error("shouldn't be drinking here");
      }

      // we only do this in the morning to eke out a few more WEEN turns; in
      // the evening we do this as part of the nightcap, since the turns are
      // better spent garbo'ing with a real familiar the next day
      stooperDrink();
      drinkNightcap(loopValue, true);

      runFreecandy(plan.outfit);
    }
  } finally {
    putBack(pulled);
  }

  useCenser();
}

/** Trick-or-treats in `outfit` until the adventures run out. */
function runFreecandy(outfit: string): void {
  // cap_weenFreecandyFights lets freecandy dress the fights itself (a costume
  // hat plus its best fight gear). Only safe with a freecandy that takes the
  // hat off for treats (RooftopTal fork, pending upstream); an older one loses
  // a hat every block. Off by default: fight in the treat outfit too.
  const outfits = get("cap_weenFreecandyFights", false)
    ? `treatOutfit="${outfit}"`
    : `treatOutfit="${outfit}" trickOutfit="${outfit}"`;
  const command = `freecandy familiar "Temporal Riftlet" ${outfits}`;
  print(`weening: ${command}`);
  cliExecute(command);
}
