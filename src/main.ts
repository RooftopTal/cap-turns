import { Args } from "grimoire-kolmafia";
import { cliExecute, getProperty, holiday, myName, myPath, print, runChoice, setProperty, userConfirm, visitUrl } from "kolmafia";
import { $path, get } from "libram";
import { aftercoreActions, trickOrTreat } from "./farming/aftercore";
import { clearPledge } from "./daily/clearPledge";
import { run } from "./lib/cliRun";
import {
  DAY_TOLERANCE,
  NIGHT_TOLERANCE,
  VALUE_EVENING,
  VALUE_MORNING,
  VALUE_NIGHTCAP,
  VALUE_OVERDRUNK,
  VALUE_POST_ASCENSION,
} from "./lib/constants";
import { dayAhead } from "./daily/day";
import { endOfDay } from "./daily/endOfDay";
import { doPvp } from "./pvp/pvp";
import { setSitCourse } from "./daily/setSitCourse";
import { checkMallPrices } from "./mall/checkMallPrices";
import { checkTickets } from "./mall/tickets";
import { triggerStandardAscension } from "./ascensions/triggerStandardAscension";
import { brightfeatherVolcano } from "./brightfeather/volcano";
import { isCharacter } from "./lib/character";
import { reportWeenValue } from "./ween/weenValue";
import { reportTreatOutfits } from "./ween/prep";
import { reportFightFamiliars } from "./ween/fightFamiliar";
import { resetCodpiece } from "./codpiece/gems";
import { reportMysTest } from "./daily/mysTestReport";

export const args = Args.create("cap", "Captain Yaksworth's daily turns.", {
  path: Args.string({
    help: "Which ascension path to run.",
    options: [
      ["sccs", "Community Service"],
      ["boris", "Avatar of Boris"],
      ["smol", "A Shrunken Adventurer am I"],
      ["standard", "Standard"],
    ],
    default: "sccs",
  }),
  farm: Args.string({
    help: "Seasonal farming mode instead of the usual aftercore day.",
    options: [
      ["none", "Normal garbo day"],
      ["ween", "Trick-or-treating"],
      ["crimbo", "Crimbo"],
    ],
    default: "none",
  }),
  hardcore: Args.flag({
    help: "Ascend into hardcore.",
    setting: "",
  }),
  // Keys here must match STANDARD_CLASS_IDS in lib/triggerStandardAscension.ts.
  class: Args.string({
    help: "Which class to ascend as. Only used for --path standard.",
    options: [
      ["seal-clubber", "Seal Clubber"],
      ["turtle-tamer", "Turtle Tamer"],
      ["pastamancer", "Pastamancer"],
      ["sauceror", "Sauceror"],
      ["disco-bandit", "Disco Bandit"],
      ["accordion-thief", "Accordion Thief"],
    ],
    default: "seal-clubber",
  }),
  manual: Args.flag({
    help: "Do the prep, then stop before ascending.",
    setting: "",
  }),
  weenvalue: Args.flag({
    help: "Print what a turn of trick-or-treating looks to be worth against a garbo turn, then stop.",
    setting: "",
  }),
  weenoutfits: Args.flag({
    help: "List the best trick-or-treating outfits, whether we own them and what the missing pieces cost, then stop.",
    setting: "",
  }),
  weenfamiliars: Args.flag({
    help: "Rank the familiars for trick-or-treat fights by meat per fight, then stop.",
    setting: "",
  }),
  skipween: Args.flag({
    help: "Run a normal day on Halloween instead of aborting (without farm=ween, cap refuses to run on Halloween).",
    setting: "",
  }),
  // Persisted via the cap_realms setting: `set cap_realms = false` to keep
  // them off without typing it every day.
  realms: Args.boolean({
    help: "Run PirateRealm/FantasyRealm after garbo, holding back turns for them. false gives garbo every turn.",
    default: true,
  }),
  // Persisted via the cap_meteoriteade setting: `set cap_meteoriteade = false`
  // for seasons where the extra fights aren't worth it.
  meteoriteade: Args.boolean({
    help: "Drink Meteorite-Ade for extra PvP fights. false fights with only the day's natural fights.",
    default: true,
  }),
});

/** Runs autoscend, first setting whether it should free the king at the end.
 * It can only do that as one of the six standard classes; anything else (an
 * avatar path such as Boris) gets an abort at the prism whatever the setting,
 * so there we keep auto_stayInRun on and free the king ourselves. Either way
 * an abort from autoscend halts cap too: nothing after this call runs. */
function runAutoscend(freeKingItself: boolean): void {
  setProperty("auto_stayInRun", String(!freeKingItself));
  cliExecute("autoscend");
}

/** Boris's prism asks which class to become; 1 is Seal Clubber
 * (2 TT, 3 PM, 4 SA, 5 DB, 6 AT). */
function freeBorisKing(): void {
  visitUrl("place.php?whichplace=nstower&action=ns_11_prism");
  visitUrl("main.php");
  runChoice(1);
  visitUrl("main.php");
}

/** What this run was asked to do, as daily-cap.ash used to print it --
 * the first thing to check when a day goes wrong. */
function printChoices(): void {
  const flag = (name: string, on: boolean) => print(`${name} = ${on}`, on ? "green" : "red");
  print(`Path = ${args.path}${args.path === "standard" ? ` (${args.class})` : ""}`, "blue");
  flag("Hardcore", Boolean(args.hardcore));
  flag("Manual", Boolean(args.manual));
  print(`Farm = ${args.farm}`, args.farm === "none" ? "blue" : "green");
  flag("Realms", args.realms);
  flag("Meteorite-Ade", args.meteoriteade);
  flag("Skip ween", Boolean(args.skipween));
  const overridden = ["cap_valueMorning", "cap_valueEvening", "cap_valueOverdrunk"].some((p) => getProperty(p) !== "");
  print(
    `Value of adventure = ${VALUE_MORNING} / ${VALUE_EVENING} / ${VALUE_OVERDRUNK} overdrunk${overridden ? " (overridden)" : ""}`,
    "blue",
  );
}

/** Ported from daily-cap.ash's trick_or_treat/crimbone/aftercore_actions
 * dispatch. crimbone is still ASH -- there's no real logic in it to port,
 * the actual crimbo behavior is commented out in the source. */
function runAftercoreLoop(
  isMorning: boolean,
  farmingWeen: boolean,
  farmingCrimbo: boolean,
  valueOverride?: number,
): void {
  const half = isMorning ? "morning" : "evening";
  if (farmingWeen) {
    // The seasonal farm modes set their own value and are left alone --
    // valueOverride only applies to a normal aftercore day.
    trickOrTreat(isMorning);
  } else if (farmingCrimbo) {
    if (!cliExecute(`crimbone ${half}`)) {
      throw new Error(`Failed to perform aftercore actions (${half})`);
    }
  } else {
    aftercoreActions(isMorning, args.realms, valueOverride);
  }
  print(`Successfully executed aftercore actions (${half})`, "green");
}

export function main(command?: string): void {
  Args.fill(args, command);
  if (args.help) {
    Args.showHelp(args);
    return;
  }

  // One script for both characters. Brightfeather ignores every arg.
  if (isCharacter("Brightfeather")) {
    brightfeatherVolcano();
    return;
  }
  if (!isCharacter("Captain Yaksworth")) {
    throw new Error(`cap doesn't know what to do with ${myName()}; it only runs Captain Yaksworth and Brightfeather`);
  }

  // holiday() lists the game holiday (Porktober 8) and the real-life one
  // (October 31) together, " / "-separated, both as "Halloween", and goes by
  // the rollover date rather than the wall clock.
  const isHalloween = holiday().split(" / ").includes("Halloween");
  if (args.weenvalue) {
    reportWeenValue();
    return;
  }
  if (args.weenoutfits) {
    reportTreatOutfits();
    return;
  }
  if (args.weenfamiliars) {
    reportFightFamiliars();
    return;
  }
  // Shown before the guard, so the choice it asks for is an informed one.
  if (isHalloween) reportWeenValue();
  if (isHalloween && args.farm !== "ween" && !args.skipween) {
    throw new Error("It's Halloween! Run `cap farm=ween`, or `cap skipween` to skip trick-or-treating today.");
  }

  checkMallPrices();
  run("store_mall_data");

  const runningSccs = args.path === "sccs";
  const runningBoris = args.path === "boris";
  const runningSmol = args.path === "smol";
  const runningStandard = args.path === "standard";
  const farmingWeen = args.farm === "ween";
  const farmingCrimbo = args.farm === "crimbo";

  printChoices();
  print("Running Captain Yaksworth's daily turns", "green");

  const ascendedAlready = get("ascensionsToday") > 0;
  // kingLiberated is false while an ascension is in progress (it flips true
  // when the prism breaks, right at the end of a run). Deliberately NOT
  // gated on ascendedAlready: ascensionsToday goes nonzero the instant any
  // trigger_*_ascension fires (see the rest-day check below), including one
  // that already finished earlier the same real-world day -- so
  // ascendedAlready being true doesn't mean the ascension actually in
  // progress now is done, or even that it's the same one. kingLiberated is
  // the only reliable "is there something to resume" signal.
  const ascensionInProgress = !get("kingLiberated");

  // Effective path flags for everything past this point. Normally these
  // just mirror args.path, but get overridden below when resuming: myPath()
  // reflects the ascension actually in progress, which might not match
  // whatever --path was passed (or defaulted to) today.
  let effectiveBoris = runningBoris;
  let effectiveStandard = runningStandard;
  let resumingAscension = false;

  if (ascensionInProgress) {
    const currentPath = myPath();
    const isBorisPath = currentPath === $path`Avatar of Boris`;
    const isStandardPath = currentPath === $path`Standard`;

    // autoscend (boris/standard) breaks cleanly on turn-exhaustion and
    // routinely spans multiple days, so it's worth auto-resuming -- but
    // only once a human's confirmed it, since we're trusting myPath() over
    // whatever --path says. sccs/smol are expected to always finish
    // same-day; if one's mid-run here, that's a bug worth surfacing loudly
    // via check_prism's abort below, not silently working around, so no
    // prompt for those -- resumingAscension just stays false and the
    // normal flow below runs check_prism() into its usual abort.
    if (isBorisPath || isStandardPath) {
      const confirmed = userConfirm(
        `cap detected an ascension already in progress: ${currentPath.name}. Resume it automatically?`,
      );
      if (!confirmed) {
        throw new Error(`Declined to auto-resume detected ascension (${currentPath.name}) -- resolve manually`);
      }
      resumingAscension = true;
      effectiveBoris = isBorisPath;
      effectiveStandard = isStandardPath;
    }
  }

  if (resumingAscension) {
    // Takes priority over ascendedAlready: an unfinished boris/standard
    // ascension needs resuming regardless of whether something else
    // (today's or a stalled previous one) already pushed ascensionsToday
    // above 0.
    print("Ascension already in progress; resuming it", "blue");
  } else if (!ascendedAlready) {
    print("Running first part of loop", "blue");
    run("check_prism");
    checkTickets(false);

    if (dayAhead(DAY_TOLERANCE)) {
      runAftercoreLoop(true, farmingWeen, farmingCrimbo);
    } else {
      print("No day available", "red");
    }

    doPvp(args.meteoriteade);

    // smol has no specific prep yet, so it just grabs the same food as sccs;
    // boris and standard need no prep at all.
    if (!(runningBoris || runningStandard)) {
      run("sccs_preparation");
    }

    // Before the manual stop too, so a hand-run ascension starts right. The
    // run's own snapshot (InstantSCCS's _instant_codpieceGems) is taken after
    // ascending, so this is the socketing it restores at the end. Problems
    // are printed, not thrown: a missing gem shouldn't cost the ascension.
    resetCodpiece();

    if (args.manual) {
      throw new Error("Manual ascension requested");
    }

    if (dayAhead(DAY_TOLERANCE)) {
      throw new Error("There's still time in the day");
    }

    let triggerAscension: boolean;
    if (runningSccs) {
      triggerAscension = cliExecute("trigger_sccs_ascension");
    } else if (runningBoris) {
      triggerAscension = cliExecute("trigger_boris_ascension");
    } else if (runningSmol) {
      triggerAscension = cliExecute("trigger_smol_ascension");
    } else if (runningStandard) {
      triggerAscension = triggerStandardAscension(Boolean(args.hardcore), args.class);
    } else {
      // Default to sccs on no-input var
      triggerAscension = cliExecute("trigger_sccs_ascension");
    }

    if (triggerAscension) {
      print("Successfully ascended!", "blue");
    } else {
      throw new Error("Failed to ascend");
    }
  } else {
    print("Running second part of loop", "blue");
  }

  // Lunch -- skipped on a resumed ascension, since S.I.T. course is an
  // aftercore-only mechanic and we're still mid-run.
  if (!resumingAscension) {
    setSitCourse();
  }

  const kingLiberated = get("kingLiberated");
  print(`King state: ${kingLiberated}`);

  if (!kingLiberated) {
    // effectiveBoris/effectiveStandard checked first: on a resumed
    // ascension these reflect myPath(), not args.path, and must win over
    // runningSccs/runningSmol (which may just be whatever --path defaulted
    // to and could be wrong).
    if (effectiveBoris) {
      // step13 = the Sorceress is beaten and the king is waiting in the
      // prism: autoscend stopped there on an earlier run (its stop halts cap
      // too), so this run only has to free him.
      if (get("questL13Final") !== "step13") {
        runAutoscend(false);
      }
      freeBorisKing();
    } else if (effectiveStandard) {
      runAutoscend(true);
    } else if (runningSccs) {
      run("run_sccs_ascension");
    } else if (runningSmol) {
      // Currently not using forks/mugs
      cliExecute("loopstar path smol goal organ skipfork skipmug");

      // must break prism manually
      visitUrl("place.php?whichplace=nstower&action=ns_11_prism");
      visitUrl("main.php");
    } else {
      run("run_sccs_ascension");
    }
  }

  // For autoscend paths, not finishing today is normal (it can span
  // multiple days) rather than a bug -- stop cleanly as a rest day instead
  // of letting check_prism's assertion below abort. Everything past this
  // point (S.I.T. course, aftercore, do_pvp, end_of_day, ...) assumes a
  // fully-built aftercore character, which we don't have mid-ascension.
  //
  // Re-check kingLiberated here, not ascensionsToday: every trigger_*_ascension
  // starts by submitting the *previous* run's ascend button, which sends the
  // character through Valhalla and increments ascensionsToday immediately --
  // before the newly-triggered run has done anything at all. So
  // ascensionsToday is already nonzero the instant a trigger fires, whether
  // or not that run ever finishes, and can't be used to tell "just started"
  // from "actually done". kingLiberated flips true only when the run
  // currently in progress completes, which is the signal we actually want.
  if ((effectiveBoris || effectiveStandard) && !get("kingLiberated")) {
    print("Ascension still in progress; resting for today", "purple");
    print("storing mall data");
    run("store_mall_data");
    checkMallPrices();
    return;
  }

  run("check_prism");
  clearPledge();

  // Evening. When we've just finished a multi-day ascension, this is the
  // day's *first* farming rather than its second -- the morning leg was
  // skipped at the top to resume the ascension instead -- so the turns are
  // worth more than an evening's. Value them between the two halves.
  // Everything else about the leg is unchanged: it ends at the nightcap
  // like any evening.
  if (dayAhead(NIGHT_TOLERANCE)) {
    runAftercoreLoop(false, farmingWeen, farmingCrimbo, resumingAscension ? VALUE_POST_ASCENSION : undefined);
  } else {
    print("No day available", "red");
  }

  doPvp(args.meteoriteade);

  // Last bits
  endOfDay(VALUE_NIGHTCAP, NIGHT_TOLERANCE);

  print("taking a daily photo");
  cliExecute("av-snapshot");

  print("storing mall data");
  run("store_mall_data");

  // pvp-safety closets anything worth stealing, and philter can't see the
  // closet: without this, yesterday's closeted stock is invisible to it, so
  // it builds up more. Empty it so philter works from the real totals.
  print("emptying the closet so philter sees everything");
  cliExecute("closet empty");
  print("one last philter for the day");
  cliExecute("philter");
  run("pvp-safety");

  checkMallPrices();

  reportMysTest();
}
