/*
 * Load calc + duct sizing engine (simplified Manual J / Manual D style).
 * PRACTICE TOOL — NOT FOR PERMITS. Use ACCA-approved software for real jobs.
 *
 * Every factor below has a note on where it comes from. Change them here.
 */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------------
  // Reference tables
  // ---------------------------------------------------------------------
  // Whole-assembly U-values (Btu/h·ft²·°F), typical ASHRAE/Manual J ballparks.
  const WALL_U = {
    none: { label: "No insulation (pre-1970s)", u: 0.25 },
    r11: { label: "R-11 (2x4, older)", u: 0.09 },
    r13: { label: "R-13 (2x4)", u: 0.08 },
    r15: { label: "R-15 (2x4, dense)", u: 0.07 },
    r19: { label: "R-19/R-21 (2x6)", u: 0.06 },
  };
  const CEILING_U = {
    none: { label: "No attic insulation", u: 0.30 },
    r11: { label: "R-11 (~3.5 in)", u: 0.083 },
    r19: { label: "R-19 (~6 in)", u: 0.05 },
    r30: { label: "R-30 (~10 in)", u: 0.032 },
    r38: { label: "R-38 (~12 in)", u: 0.026 },
    r49: { label: "R-49 (~16 in)", u: 0.02 },
  };
  // U = conduction, shgc = solar heat gain coefficient
  const WINDOW = {
    single: { label: "Single pane, metal frame", u: 1.10, shgc: 0.75 },
    double: { label: "Double pane, clear", u: 0.55, shgc: 0.62 },
    lowe: { label: "Double pane, low-E", u: 0.35, shgc: 0.35 },
    lowe_new: { label: "Newer low-E (2015+)", u: 0.30, shgc: 0.25 },
  };
  // Peak solar gain per ft² of glass per unit SHGC, Btu/h·ft² (simplified,
  // afternoon-peak style values for ~35°N, the Panhandle's latitude).
  const SOLAR = { N: 25, NE: 70, E: 115, SE: 95, S: 55, SW: 95, W: 120, NW: 70, SKY: 200 };
  const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW", "SKY"];

  // Air changes per hour (heating / cooling). Cooling ACH is lower because
  // there's less stack effect and wind in summer.
  const TIGHTNESS = {
    tight: { label: "Tight (newer, sealed)", achH: 0.35, achC: 0.2 },
    average: { label: "Average", achH: 0.6, achC: 0.3 },
    leaky: { label: "Leaky (older, drafty)", achH: 1.0, achC: 0.5 },
  };
  // Duct loss/gain multipliers (simplified from Manual J duct load factors).
  const DUCT_LOC = {
    attic: { label: "Attic (most Amarillo homes)", heat: 0.15, cool: 0.20 },
    crawl: { label: "Crawlspace", heat: 0.10, cool: 0.08 },
    basement: { label: "Basement / unconditioned", heat: 0.08, cool: 0.05 },
    inside: { label: "Inside conditioned space", heat: 0.0, cool: 0.0 },
    none: { label: "Ductless (mini split)", heat: 0.0, cool: 0.0 },
  };
  // Floors. Slab uses F-factor × exposed perimeter; crawl uses U × area.
  const FLOOR = {
    slab: { label: "Slab on grade (uninsulated)", f: 0.73 },
    slab_ins: { label: "Slab on grade (edge insulated)", f: 0.45 },
    crawl: { label: "Over vented crawlspace (no insulation)", u: 0.25 },
    crawl_ins: { label: "Over vented crawlspace (R-19)", u: 0.05 },
    conditioned: { label: "Over conditioned space (2nd floor)", u: 0 },
  };
  const DOOR_U = 0.40;       // insulated steel/wood exterior door
  const DOOR_AREA = 20;      // ft², standard 3'0" × 6'8"
  const PERSON_SENS = 230;   // Btu/h sensible per person (Manual J)
  const PERSON_LAT = 200;    // Btu/h latent per person (Manual J)
  const CRAWL_DT_FACTOR = 0.6; // crawlspace runs warmer than outdoors in winter
  const ATTIC_EXTRA_F = 30;  // summer attic runs ~30°F above outdoor air
  const WALL_SOLAR_F = 1.2;  // sunny walls see more than air ΔT (simplified CLTD)

  const STD_ROUND = [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24];
  const MINI_HEADS = [6000, 9000, 12000, 18000, 24000];
  const AC_TONS = [1.5, 2, 2.5, 3, 3.5, 4, 5];
  const FURNACE_INPUT = [40000, 60000, 80000, 100000, 120000];

  const DEFAULTS = {
    project: { name: "Sample ranch home", address: "Amarillo, TX", notes: "" },
    design: {
      outdoorWinter: 12,   // °F, approx. Manual J 99% heating for Amarillo — verify in Table 1A
      outdoorSummer: 96,   // °F, approx. Manual J 1% cooling for Amarillo — verify in Table 1A
      indoorWinter: 70,
      indoorSummer: 75,
      grainsDiff: 10,      // outdoor minus indoor moisture, gr/lb. Amarillo is dry, so this is small
      altitudeFactor: 0.88 // air density correction at ~3,600 ft
    },
    house: {
      tightness: "average",
      ductLoc: "attic",
      wall: "r13",
      ceiling: "r30",
      window: "double",
      floor: "slab",
      cfmPerTon: 400,
      tempRise: 45,        // furnace temperature rise °F (check the furnace's rated range)
      furnaceDerate: 0,    // % output lost to altitude per the furnace maker (0 if rated for 3,600 ft)
      miniColdFactor: 0.85 // mini split heating output at design cold vs nameplate (check maker's tables)
    },
    duct: {
      externalStatic: 0.5,   // in. w.c., blower rating
      filterDrop: 0.08,      // 1" pleated filter, properly sized
      coilDrop: 0.20,
      grilleDrop: 0.06,      // supply register + return grille
      otherDrop: 0.03,       // balancing damper, etc.
      tel: 175,              // total effective length, ft (longest supply + longest return incl. fittings)
      material: "flex",
      maxRunCfm: 150,        // split a room into more runs above this
      trunkHeight: 8,        // in., for rectangular trunk equivalents
    },
    rooms: [
      room("Living room", 20, 16, 8, 36, true, 36, [["S", 6, 5, 1], ["W", 3, 5, 1]], 3, 0, 1),
      room("Kitchen / dining", 18, 14, 8, 18, true, 18, [["W", 4, 4, 1], ["N", 3, 3, 1]], 2, 1200, 0),
      room("Primary bedroom", 16, 14, 8, 30, true, 30, [["E", 4, 5, 1], ["N", 3, 5, 1]], 2, 0, 0),
      room("Primary bath", 10, 8, 8, 10, true, 10, [["N", 2, 3, 1]], 0, 0, 0),
      room("Bedroom 2", 12, 11, 8, 23, true, 23, [["E", 4, 4, 1]], 1, 0, 0),
      room("Bedroom 3", 12, 11, 8, 23, true, 23, [["S", 4, 4, 1]], 1, 0, 0),
      room("Hall bath", 9, 6, 8, 9, true, 9, [], 0, 0, 0),
      room("Laundry / hall", 14, 6, 8, 6, true, 6, [], 0, 300, 0),
    ],
  };

  function room(name, length, width, height, extWall, ceiling, slabPerim, windows, people, gains, doors) {
    return {
      name, length, width, height,
      extWall,            // ft of exterior wall
      ceilingExposed: ceiling, // attic above?
      slabPerim,          // ft of exposed slab edge (slab floors only)
      windows: windows.map(([dir, w, h, qty]) => ({ dir, w, h, qty })),
      people, gains, doors,
    };
  }

  // ---------------------------------------------------------------------
  // Loads
  // ---------------------------------------------------------------------
  function num(v, d) { const n = parseFloat(v); return isFinite(n) ? n : (d || 0); }

  function roomLoads(r, d, h) {
    const dtH = d.indoorWinter - d.outdoorWinter;
    const dtC = d.outdoorSummer - d.indoorSummer;
    const L = num(r.length), W = num(r.width), H = num(r.height, 8);
    const area = L * W, volume = area * H;
    const win = WINDOW[h.window], wallU = WALL_U[h.wall].u, ceilU = CEILING_U[h.ceiling].u;
    const tight = TIGHTNESS[h.tightness], fl = FLOOR[h.floor], duct = DUCT_LOC[h.ductLoc];
    const acf = num(d.altitudeFactor, 1);

    let winArea = 0, skyArea = 0, winHeat = 0, winCool = 0;
    (r.windows || []).forEach((w) => {
      const a = num(w.w) * num(w.h) * num(w.qty, 1);
      if (a <= 0) return;
      if (w.dir === "SKY") skyArea += a; else winArea += a; // skylights come out of the ceiling, not the wall
      winHeat += win.u * a * dtH;
      winCool += win.u * a * dtC + a * win.shgc * (SOLAR[w.dir] || 0) * 0.85; // 0.85 = typical blinds/screens
    });
    const doorArea = num(r.doors) * DOOR_AREA;
    const grossWall = num(r.extWall) * H;
    const netWall = Math.max(0, grossWall - winArea - doorArea);
    const openingsTooBig = grossWall > 0 ? winArea + doorArea > grossWall : winArea + doorArea > 0;
    const ceilArea = Math.max(0, area - skyArea);

    const parts = {
      walls: { h: wallU * netWall * dtH, c: wallU * netWall * dtC * WALL_SOLAR_F },
      windows: { h: winHeat, c: winCool },
      doors: { h: DOOR_U * doorArea * dtH, c: DOOR_U * doorArea * dtC },
      ceiling: r.ceilingExposed
        ? { h: ceilU * ceilArea * dtH, c: ceilU * ceilArea * (dtC + ATTIC_EXTRA_F) }
        : { h: 0, c: 0 },
      floor: { h: 0, c: 0 },
      infiltration: {
        h: 1.1 * acf * (tight.achH * volume / 60) * dtH,
        c: 1.1 * acf * (tight.achC * volume / 60) * dtC,
      },
      people: { h: 0, c: num(r.people) * PERSON_SENS },
      appliances: { h: 0, c: num(r.gains) },
    };
    if (fl.f !== undefined) parts.floor.h = fl.f * num(r.slabPerim) * dtH;
    else parts.floor.h = fl.u * area * dtH * CRAWL_DT_FACTOR;

    let heat = 0, sens = 0;
    Object.values(parts).forEach((p) => { heat += p.h; sens += p.c; });
    const ductH = heat * duct.heat, ductC = sens * duct.cool;
    parts.ducts = { h: ductH, c: ductC };
    heat += ductH; sens += ductC;

    // Dry Amarillo air can make the infiltration moisture number negative. Don't let it cancel real latent load.
    const infLatent = Math.max(0, 0.68 * acf * (tight.achC * volume / 60) * num(d.grainsDiff));
    const latent = infLatent + num(r.people) * PERSON_LAT;
    const bad = L <= 0 || W <= 0 || H <= 0;
    return { name: r.name || "Room", area, volume, heat, sens, latent, parts, openingsTooBig, bad };
  }

  function calc(input) {
    const d = input.design, h = input.house, dc = input.duct;
    const rooms = input.rooms.map((r) => roomLoads(r, d, h));
    const tot = rooms.reduce((a, r) => ({
      area: a.area + r.area, heat: a.heat + r.heat, sens: a.sens + r.sens, latent: a.latent + r.latent,
    }), { area: 0, heat: 0, sens: 0, latent: 0 });
    tot.cool = tot.sens + tot.latent;
    tot.shr = tot.cool ? tot.sens / tot.cool : 1;
    tot.tons = tot.cool / 12000;
    tot.sqftPerTon = tot.tons ? tot.area / tot.tons : 0;

    // Equipment (Manual S style: AC 95–115% of total cooling load).
    // Nominal tons are NOT delivered capacity at 96°F and 3,600 ft: confirm with the maker's expanded performance data.
    const pickTons = AC_TONS.find((t) => t * 12000 >= tot.cool * 0.95) || null; // null = bigger than one standard system
    const oversize = pickTons && tot.cool ? (pickTons * 12000) / tot.cool : 0;
    const derate = 1 - Math.min(50, Math.max(0, num(h.furnaceDerate))) / 100;
    const furnaces = [0.8, 0.96].map((afue) => {
      // AFUE is used here as a stand-in for steady-state efficiency. Use the furnace's rated output for a final pick.
      const input = FURNACE_INPUT.find((i) => i * afue * derate >= tot.heat) || null;
      const output = input ? input * afue * derate : 0;
      return { afue, input, output, ratio: tot.heat && output ? output / tot.heat : 0 };
    });

    // Airflow. Cooling blower CFM comes from tons × CFM/ton. Heating blower CFM comes from furnace output
    // and temperature rise: CFM = output ÷ (1.08 × altitude factor × rise).
    const acf = num(d.altitudeFactor, 1);
    const coolCfm = (pickTons || tot.cool / 12000) * num(h.cfmPerTon, 400);
    const f80 = furnaces[0];
    const heatOut = f80.output || tot.heat;
    const heatCfm = heatOut / (1.08 * acf * Math.max(20, num(h.tempRise, 45)));
    const sysCfm = Math.max(coolCfm, heatCfm);
    // Each room gets its own heating and cooling CFM (its share of each blower airflow).
    // Branches are sized for the larger one, and both show as balancing targets. No scaling down.
    rooms.forEach((r) => {
      r.coolCfm = tot.sens ? coolCfm * r.sens / tot.sens : 0;
      r.heatCfm = tot.heat ? heatCfm * r.heat / tot.heat : 0;
      r.cfm = Math.max(r.coolCfm, r.heatCfm);
    });

    // Friction rate = available static pressure × 100 / total effective length
    const components = num(dc.filterDrop) + num(dc.coilDrop) + num(dc.grilleDrop) + num(dc.otherDrop);
    const aspRaw = num(dc.externalStatic) - components;
    const tel = num(dc.tel, 250);
    const ductOk = aspRaw > 0 && tel > 0;
    const asp = aspRaw;
    const fr = ductOk ? aspRaw * 100 / tel : 0;
    const flex = dc.material === "flex";
    const maxRun = Math.max(25, num(dc.maxRunCfm, 150));
    const cold = Math.min(1, Math.max(0.3, num(h.miniColdFactor, 0.85)));

    rooms.forEach((r) => {
      r.runs = Math.max(1, Math.ceil(r.cfm / maxRun));
      r.runCfm = r.cfm / r.runs;
      r.runSize = ductOk ? ductSize(r.runCfm, fr, flex, 700) : { d: 0, fpm: 0, fail: true };
      // Head must cover the room's full cooling load and its full design heating load at the cold-weather output.
      r.head = MINI_HEADS.find((s) => s >= r.sens + r.latent && s * cold >= r.heat) || null;
    });

    const supplyTrunk = ductOk ? ductSize(sysCfm, fr, false, 900) : { d: 0, fpm: 0, fail: true };
    const returnTrunk = ductOk ? ductSize(sysCfm, fr, false, 700) : { d: 0, fpm: 0, fail: true };
    const trunkRect = rectFor(supplyTrunk.d, num(dc.trunkHeight, 8), sysCfm, 900);
    const returnRect = rectFor(returnTrunk.d, num(dc.trunkHeight, 8), sysCfm, 700);
    // Return grille: ~400 fpm through the free area. Free area is ~70% of the grille face.
    const returnFreeSqIn = sysCfm / 400 * 144;
    const returnGrilleSqIn = returnFreeSqIn / 0.7; // gross face area
    // Filter grille: ~300 fpm face velocity
    const filterGrilleSqIn = sysCfm / 300 * 144;

    return {
      rooms, tot, sysCfm, coolCfm, heatCfm, pickTons, oversize, furnaces,
      duct: { ok: ductOk, asp, components, fr, supplyTrunk, returnTrunk, trunkRect, returnRect, returnFreeSqIn, returnGrilleSqIn, filterGrilleSqIn },
      warnings: warnings({ tot, oversize, fr, d, pickTons, furnaces, ductOk, aspRaw, tel, rooms, supplyTrunk, returnTrunk, h }),
    };
  }

  // ---------------------------------------------------------------------
  // Duct sizing (ASHRAE friction equation for round galvanized duct)
  //   Δp per 100 ft (in. w.c.) = 0.109136 × CFM^1.9 / D^5.02
  // Flex duct (fully stretched) treated as ~1.3× the friction of metal.
  // ---------------------------------------------------------------------
  function frictionFor(cfm, d, flex) { return 0.109136 * Math.pow(cfm, 1.9) / Math.pow(d, 5.02) * (flex ? 1.3 : 1); }
  function velocity(cfm, d) { return cfm / (Math.PI * d * d / 4 / 144); }
  function ductSize(cfm, fr, flex, maxFpm) {
    if (cfm <= 0) return { d: 0, fpm: 0, exact: 0 };
    const exact = Math.pow(0.109136 * Math.pow(cfm, 1.9) * (flex ? 1.3 : 1) / fr, 1 / 5.02);
    let d = STD_ROUND.find((s) => s >= exact - 0.05);
    if (!d) return { d: 0, exact, fpm: 0, fail: true }; // bigger than 24": split into two ducts
    while (velocity(cfm, d) > maxFpm) {
      const next = STD_ROUND[STD_ROUND.indexOf(d) + 1];
      if (!next) return { d: 0, exact, fpm: 0, fail: true };
      d = next;
    }
    return { d, exact, fpm: velocity(cfm, d), fr: frictionFor(cfm, d, flex) };
  }
  // Equivalent round diameter of a rectangle: De = 1.30 (ab)^0.625 / (a+b)^0.25
  function eqDia(a, b) { return 1.30 * Math.pow(a * b, 0.625) / Math.pow(a + b, 0.25); }
  function rectFor(d, height, cfm, maxFpm) {
    if (!d) return { w: 0, h: height, fail: true };
    for (let w = height; w <= 60; w += 2) {
      const fpm = cfm ? cfm / (w * height / 144) : 0;
      if (eqDia(w, height) >= d && (!maxFpm || fpm <= maxFpm)) return { w, h: height, fpm };
    }
    return { w: 0, h: height, fail: true };
  }

  function warnings(x) {
    const { tot, oversize, fr, d, pickTons, furnaces, ductOk, aspRaw, tel, rooms, supplyTrunk, returnTrunk, h } = x;
    const w = [];
    if (!pickTons) w.push(`Cooling load (${Math.round(tot.cool).toLocaleString()} Btu/h) is beyond a single 5-ton system. Split it into two systems or recheck the inputs.`);
    else if (oversize > 1.15) w.push(`Smallest standard size is ${Math.round(oversize * 100)}% of the cooling load (Manual S limit is about 115%). Consider a variable-speed or 2-stage unit, or recheck the inputs.`);
    if (furnaces.some((f) => !f.input)) w.push("Heating load is beyond a single 120k furnace. Split it into two systems or recheck the inputs.");
    if (num(h.furnaceDerate) === 0) w.push("Furnace sizes assume no altitude derate. At 3,600 ft, check the furnace maker's high-altitude instructions and enter its derate.");
    if (!ductOk) w.push(aspRaw <= 0 ? `No static left for the ducts: component drops are bigger than the blower's static (${aspRaw.toFixed(2)} in. w.c. left). Pick a blower with more static or lower-drop parts. Duct sizes are not shown.` : "Total effective length must be more than 0. Duct sizes are not shown.");
    else {
      if (fr < 0.05) w.push(`Friction rate is low (${fr.toFixed(3)}). Ducts will come out big. Shorten the runs (lower the TEL) or use a blower with more static.`);
      if (fr > 0.18) w.push(`Friction rate is high (${fr.toFixed(3)}). Double-check the static pressure and component drops.`);
      if (supplyTrunk.fail || returnTrunk.fail) w.push("A trunk would need to be bigger than 24 inches round. Split it into two trunks.");
    }
    if (tot.sqftPerTon && (tot.sqftPerTon < 350 || tot.sqftPerTon > 1300)) w.push(`${Math.round(tot.sqftPerTon)} sq ft per ton is unusual. Recheck the room inputs.`);
    if (d.outdoorSummer < d.indoorSummer || d.outdoorWinter > d.indoorWinter) w.push("Design temperatures look backwards.");
    rooms.filter((r) => r.openingsTooBig).forEach((r) => w.push(`${r.name}: windows and doors add up to more than the exterior wall. Check the wall length or window sizes.`));
    rooms.filter((r) => r.bad).forEach((r) => w.push(`${r.name}: length, width and ceiling height must all be more than 0.`));
    rooms.filter((r) => !r.head).forEach((r) => w.push(`${r.name}: no single mini split head covers this room at design cold. Use a bigger head, two heads, or backup heat.`));
    return w;
  }

  root.LoadCalc = {
    calc, roomLoads, ductSize, eqDia, DEFAULTS, WALL_U, CEILING_U, WINDOW, SOLAR, DIRECTIONS,
    TIGHTNESS, DUCT_LOC, FLOOR, MINI_HEADS, AC_TONS, FURNACE_INPUT,
  };
})(typeof window !== "undefined" ? window : globalThis);
