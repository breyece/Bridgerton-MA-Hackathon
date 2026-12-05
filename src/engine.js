/* Bridge Follow-up Desk scoring and scheduling. Pure functions. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BridgeEngine = api;
})(typeof self !== "undefined" ? self : this, function () {
  const DAY = 86400000;
  const PATCH = "Patch potholes on bridge deck";
  const SEAL = "Seal deck cracks";
  const JOINT = "Reseal deck joint";
  const RAIL = "Repair guardrail / bridge railing after collision";
  const DEBRIS = "Remove debris at piers / upstream face";
  const PAINT = "Spot-paint corroded steel";
  const BEAR = "Clean and lubricate bearings";
  const SIGN = "Install / replace signs (clearance, posting, object markers)";
  const ELEMENTS = ["Wearing surface", "Beams/girders", "Map cracking", "Joints", "Railing", "Bearings", "Diaphragms", "Abutments", "Piers", "Wingwalls", "Wingwall", "Drainage", "Deck", "Channel", "Scour", "Culvert", "Signs", "Sign"];
  const TRIGGER_SEV = { SCOUR: 1, FORECAST: 2, DROP: 3, NOWO: 4, CONTRACT: 5, WINTER: 6, GRANT: 7 };
  const STATE_ORDER = { Raised: 0, Active: 1, Watching: 2, Resting: 3, Closed: 4 };
  const URGENCY_ORDER = { Immediate: 0, ASAP: 1, Prioritize: 2, Schedule: 3 };
  const DEFAULT_RATE = 43.05;

  function d0(s) {
    if (!s) return null;
    const t = Date.parse(String(s).slice(0, 10) + "T00:00:00Z");
    return Number.isNaN(t) ? null : t;
  }
  function iso(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }
  function days(from, to) {
    const a = d0(from), b = d0(to);
    if (a == null || b == null) return null;
    return Math.round((b - a) / DAY);
  }
  function addDays(s, n) {
    return iso(d0(s) + n * DAY);
  }
  function monday(s) {
    const t = d0(s);
    const wd = new Date(t).getUTCDay();
    return addDays(s, -((wd + 6) % 7));
  }
  function springSlot(asOf) {
    const y = +asOf.slice(0, 4), m = +asOf.slice(5, 7);
    if (m === 12) return (y + 1) + "-04-01";
    if (m < 4) return y + "-04-01";
    return null;
  }
  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function splitElement(desc) {
    const text = desc || "";
    for (const el of ELEMENTS) {
      if (text.toLowerCase().startsWith(el.toLowerCase())) {
        return { el, rest: text.slice(el.length).replace(/^[\s:-]+/, "") };
      }
    }
    return { el: "", rest: text.trim() };
  }

  /* Same assumption as scripts/build_desk.py map_work_types. First match wins. */
  function mapWorkTypes(component, desc) {
    const { el, rest } = splitElement(desc || "");
    const blob = (el + " " + rest).toLowerCase();
    const restL = rest.toLowerCase();
    const elL = el.toLowerCase();
    const comp = (component || "").toUpperCase();
    if (elL === "joints" || blob.startsWith("joint")) return [JOINT];
    if (elL === "railing" || elL.includes("railing") || (blob.includes("guardrail") && (elL === "railing" || elL === ""))) return [RAIL];
    if (elL === "bearings") {
      if (/(replace|jack|replacement)/.test(restL)) return [];
      return [BEAR];
    }
    if (elL === "signs" || elL === "sign") return [SIGN];
    if (restL.includes("paint") || blob.includes("paint system")) return [PAINT];
    if (elL === "wearing surface" || blob.includes("pothole")) return [PATCH];
    if (comp === "DECK" && /(partial-depth|delaminat|spall)/.test(blob)) return [PATCH];
    if (blob.includes("spall") && (elL === "deck" || elL === "wearing surface" || (comp === "DECK" && (elL === "deck" || elL === "")))) return [PATCH];
    if (blob.includes("map cracking") || (comp === "DECK" && restL.includes("crack") && (elL === "deck" || elL === "map cracking" || elL === ""))) return [SEAL];
    if (restL.includes("debris") && (elL === "channel" || elL === "culvert" || elL === "drainage" || elL === "")) return [DEBRIS];
    return [];
  }

  function applyCorrections(f, st) {
    const c = (st && st.corrections) || {};
    const desc = c.desc != null && c.desc !== "" ? c.desc : f.desc;
    const component = c.component || f.component;
    const split = splitElement(desc);
    return Object.assign({}, f, {
      desc,
      component,
      element: c.element != null && c.element !== "" ? c.element : (c.desc ? split.el : f.element),
      qty: c.qty != null && c.qty !== "" ? +c.qty : f.qty,
      unit: c.unit || f.unit,
      severity: c.severity || f.severity,
      urgency: c.urgency || f.urgency
    });
  }

  function typesFor(f, state) {
    if (state && state.ruleOverride && state.ruleOverride.length) {
      const desc = (f.desc || "").toLowerCase();
      const el = (f.element || splitElement(f.desc).el).toLowerCase();
      const comp = (f.component || "").toUpperCase();
      for (const rule of state.ruleOverride) {
        if (rule.enabled === false) continue;
        const elementHit = rule.element && el === String(rule.element).toLowerCase();
        const keyHit = (rule.keywords || []).some(k => desc.includes(String(k).toLowerCase()));
        if (!elementHit && !keyHit) continue;
        if (rule.component && comp !== rule.component && !elementHit) continue;
        return (rule.types || []).slice();
      }
      return [];
    }
    return mapWorkTypes(f.component, f.desc);
  }

  function rematch(f, types, workOrders) {
    if (!types.length || !f.inspDate) return [];
    const rows = (workOrders && workOrders[f.structure]) || [];
    return rows.filter(w => w.date >= f.inspDate && types.includes(w.type)).map(w => w.id);
  }

  function healthPart(f, bridge) {
    const sev = { Critical: 4, Severe: 3, Moderate: 2, Minor: 1 }[f.severity] || 0;
    const low = bridge && bridge.lowest;
    let fromRating = 0;
    if (low != null) {
      if (low <= 2) fromRating = 4;
      else if (low <= 4) fromRating = 3;
      else if (low <= 5) fromRating = 2;
      else if (low <= 6) fromRating = 1;
    }
    return Math.max(sev, fromRating);
  }
  function impactPart(bridge) {
    const adt = (bridge && bridge.adt) || 0;
    const det = (bridge && bridge.detourKm) || 0;
    if (adt >= 40000 || det >= 8) return 2;
    if (adt >= 8000 || det >= 3) return 1;
    return 0;
  }
  function agePart(bridge, asOf) {
    const y = bridge && bridge.yearBuilt;
    if (!y) return 0;
    const age = +String(asOf).slice(0, 4) - y;
    if (age >= 80) return 2;
    if (age >= 50) return 1;
    return 0;
  }

  function citedFloodDate(desc) {
    const m = String(desc || "").match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2}),\s+(\d{4})/i);
    if (!m) return null;
    const months = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, sept: 9, october: 10, november: 11, december: 12, jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const month = months[m[1].toLowerCase()];
    if (!month) return null;
    return m[3] + "-" + String(month).padStart(2, "0") + "-" + String(+m[2]).padStart(2, "0");
  }

  function relevantFlood(bridge, finding) {
    const floods = (bridge && bridge.floods) || [];
    const cited = citedFloodDate(finding.desc);
    if (cited) {
      const near = floods.filter(ev => Math.abs(days(ev.date, cited) || 99) <= 3);
      if (near.length) return near[near.length - 1];
    }
    if (finding.inspDate) {
      const near = floods.filter(ev => {
        const d = days(ev.date, finding.inspDate);
        return d != null && d >= -5 && d <= 60;
      });
      if (near.length) return near[near.length - 1];
    }
    return null;
  }

  function weatherSensitive(f) {
    if (winterClass(f)) return true;
    const text = ((f.element || "") + " " + (f.desc || "") + " " + (f.mappedTypes || []).join(" ")).toLowerCase();
    return /paint|coat|seal|joint|spall|concrete/.test(text);
  }

  function forecastDays(bridge) {
    return (bridge && bridge.forecast && bridge.forecast.days) || [];
  }

  function dayForecast(bridge, iso) {
    return forecastDays(bridge).find(d => d.date === iso) || null;
  }

  function winterClass(f) {
    const types = f.mappedTypes || [];
    const el = (f.element || "").toLowerCase();
    const desc = (f.desc || "").toLowerCase();
    if (types.includes(JOINT) || el === "joints") return "joint";
    if (types.includes(SEAL)) return "concrete";
    if ((types.includes(PATCH) || desc.includes("spall")) && (f.component || "").toUpperCase() === "DECK" && desc.includes("spall")) return "concrete";
    return null;
  }

  function exposurePart(f, bridge, flood) {
    const text = ((f.element || "") + " " + (f.desc || "")).toLowerCase();
    const scourText = /scour|undermin/.test(text);
    const code = bridge && typeof bridge.scour113 === "number" ? bridge.scour113 : null;
    if ((scourText || (code != null && code <= 3)) && flood) return 2;
    if ((code != null && code <= 5 && flood) || scourText || flood) return 1;
    return 0;
  }

  function triggersFor(f, bridge, asOf, flood) {
    const t = [];
    const text = ((f.element || "") + " " + (f.desc || "")).toLowerCase();
    const scourText = /scour|undermin/.test(text);
    const code = bridge && typeof bridge.scour113 === "number" ? bridge.scour113 : null;
    if (scourText && flood) t.push("SCOUR");
    else if (code != null && code <= 5 && flood) t.push("SCOUR");
    if (!f.matchedWoIds || !f.matchedWoIds.length) t.push("NOWO");
    if (bridge && bridge.drop && bridge.drop.year >= 2020) t.push("DROP");
    if (!f.mappedTypes || !f.mappedTypes.length) t.push("CONTRACT");
    if (winterClass(f) && springSlot(asOf)) t.push("WINTER");
    const heavySoon = forecastDays(bridge).some(d => d.heavy);
    if (heavySoon && (scourText || (code != null && code <= 5))) t.push("FORECAST");
    const posted = bridge && "PRK".includes(bridge.posted || "");
    if (bridge && bridge.grantEligible && (bridge.condition === "P" || posted) && (!f.matchedWoIds || !f.matchedWoIds.length)) t.push("GRANT");
    t.sort((a, b) => TRIGGER_SEV[a] - TRIGGER_SEV[b]);
    return t;
  }

  function cardState(st, triggers, asOf) {
    if (st && st.decision === "approve") return "Active";
    if (st && st.decision === "reject") return "Closed";
    if (st && (st.decision === "defer" || st.decision === "escalate")) {
      const d = days(st.lastAnsweredOn, asOf);
      if (st.decision === "defer" && d != null && d >= 0 && d <= 2) return "Resting";
      return "Watching";
    }
    return triggers.length ? "Raised" : "Watching";
  }

  function hourDefault(f, hourMedians) {
    const t = (f.mappedTypes || [])[0];
    if (t && hourMedians && hourMedians[t] != null) return hourMedians[t];
    return null;
  }

  function costOf(f, prices, hours, rate) {
    const qty = +f.qty;
    const unit = String(f.unit || "").toUpperCase();
    const desc = (f.desc || "").toLowerCase();
    const types = f.mappedTypes || [];
    const lines = [];
    let material = null;
    if (types.includes(JOINT) && (unit === "LF" || unit === "FT") && prices.jointSeal && prices.jointSeal.price != null) {
      material = qty * prices.jointSeal.price;
      lines.push({ label: "Joint seal", trace: "DERIVED_unit_costs.csv item 482.31 avg_other_bids_unit", math: qty + " " + unit + " × $" + prices.jointSeal.price + "/FT", amount: material, assumption: "1 LF treated as 1 FT. The pay item is sawing and sealing asphalt joints at bridges, used as an order of magnitude." });
    } else if (types.includes(RAIL) && (unit === "LF" || unit === "FT") && prices.guardrail && prices.guardrail.price != null) {
      material = qty * prices.guardrail.price;
      lines.push({ label: "Railing", trace: "DERIVED_unit_costs.csv item 620.13 avg_other_bids_unit", math: qty + " " + unit + " × $" + prices.guardrail.price + "/FT", amount: material, assumption: "Guardrail, TL-3, is not bridge rail. Order of magnitude only." });
    } else if (types.includes(PATCH) && desc.includes("spall") && unit === "SF" && prices.deckExcavation && prices.deckExcavation.price != null) {
      const cy = qty * (2 / 12) / 27;
      material = cy * prices.deckExcavation.price;
      lines.push({ label: "Partial-depth deck repair", trace: "DERIVED_unit_costs.csv item 127.41 avg_other_bids_unit", math: qty + " SF × (2/12)/27 = " + cy.toFixed(2) + " CY × $" + prices.deckExcavation.price, amount: material, assumption: "ASSUMPTION: 2 inch partial depth. The report quantity is SF, the pay item is CY." });
    } else if (types.includes(PATCH) && unit === "TON" && prices.hmaPatch && prices.hmaPatch.price != null) {
      material = qty * prices.hmaPatch.price;
      lines.push({ label: "HMA patching", trace: "DERIVED_unit_costs.csv item 451 avg_other_bids_unit", math: qty + " TON × $" + prices.hmaPatch.price, amount: material });
    } else if (types.includes(PATCH)) {
      lines.push({ label: "HMA patching", trace: "DERIVED_unit_costs.csv item 451", math: "Priced per TON ($" + (prices.hmaPatch && prices.hmaPatch.price) + "). Quantity is " + qty + " " + unit + ".", amount: null, assumption: "SF or LF is not converted to tons. Material dollars are not applied." });
    } else if (/scour|undermin|riprap/.test(desc)) {
      lines.push({ label: "Bridge riprap", trace: "DERIVED_unit_costs.csv item 983.12 avg_other_bids_unit", math: "Priced per TON ($" + (prices.riprap && prices.riprap.price) + "). Quantity is " + qty + " " + unit + ".", amount: null, assumption: "No tons-per-foot factor is applied. Material dollars are not applied." });
    } else if (/section loss|steel/.test(desc)) {
      lines.push({ label: "Structural steel repairs", trace: "DERIVED_unit_costs.csv item 107.97 avg_other_bids_unit", math: "Priced per LB ($" + (prices.steel && prices.steel.price) + "). Quantity is " + qty + " " + unit + ".", amount: null, assumption: "EA or LF is not converted to pounds. Material dollars are not applied." });
    }
    const laborLow = hours && rate ? hours * (rate / 1.5) : null;
    const laborHigh = hours && rate ? hours * rate * 1.25 : null;
    const matLow = material == null ? null : material * 0.75;
    const matHigh = material == null ? null : material * 1.35;
    if (hours) {
      lines.push({
        label: "Crew time",
        trace: rate ? "Hours × BLS wage to loaded rate × 1.25" : "Hours only",
        math: hours + " h × " + (rate ? "($" + (rate / 1.5).toFixed(2) + "–$" + (rate * 1.25).toFixed(2) + ")/h" : "rate not set"),
        amount: laborLow,
        assumption: "Low is the published wage (rate / 1.50). High is the loaded rate plus 25% for a short call. See reference/cost-range.md."
      });
    }
    const has = laborLow != null || material != null;
    const low = has ? (laborLow || 0) + (matLow || 0) : null;
    const high = has ? (laborHigh || 0) + (matHigh || 0) : null;
    const partial = material == null || laborLow == null;
    return { material, labor: laborLow, low, high, total: has ? (low + high) / 2 : 0, partial, lines, hours: hours || null, rate: rate || null };
  }

  function fitDay(crews, cand, bridge, finding, hours, bookings, startDate, skipBad) {
    let best = null;
    cand.forEach(crew => {
      let day = startDate;
      for (let i = 0; i < 120; i++) {
        const fx = dayForecast(bridge, day);
        if (skipBad && weatherSensitive(finding) && fx && fx.bad) {
          day = addDays(day, 1);
          continue;
        }
        const week = monday(day);
        const used = (bookings[crew.id] && bookings[crew.id][week]) || 0;
        const free = crew.hoursPerWeek - used;
        if (hours <= crew.hoursPerWeek && hours <= free) {
          const slot = {
            ok: true, crew: crew.id, crewSize: crew.size, hoursPerWeek: crew.hoursPerWeek,
            date: day, week, hours, bookedThrough: crew.bookedThrough,
            fte: crew.size ? Math.round(crew.size * (hours / crew.hoursPerWeek) * 100) / 100 : null,
            district: crew.district,
            weather: fx ? fx.text : "Past the 7-day forecast",
            temp: fx ? fx.temp : null
          };
          if (!best || slot.date < best.date || (slot.date === best.date && crew.hoursPerWeek > best.hoursPerWeek)) best = slot;
          break;
        }
        day = addDays(monday(day), 7);
      }
    });
    return best;
  }

  function proposeSlot(crews, bridge, finding, asOf, hours, bookings) {
    const contract = !finding.mappedTypes || !finding.mappedTypes.length;
    const dist = bridge ? bridge.district : "";
    const pool = (crews || []).filter(c => c.bookable && c.district === dist);
    if (!pool.length) {
      const named = (crews || []).filter(c => !c.bookable && c.district === dist);
      return { ok: false, contract, reason: named.length
        ? "No bookable crew for District " + dist + ". " + named.map(c => c.id).join(", ") + " has work orders but no calendar row, so it is not booked."
        : "No crew calendar row for District " + dist + ". SIMULATED_crews_calendar.csv covers District 1 and District 6 only." };
    }
    const cand = contract ? pool.filter(c => String(c.id).includes("CONTRACTOR")) : pool.filter(c => !String(c.id).includes("CONTRACTOR"));
    if (!cand.length) return { ok: false, contract, reason: "No " + (contract ? "contractor" : "district") + " crew is bookable in this district." };
    if (!hours || hours <= 0) {
      return { ok: false, contract, reason: contract
        ? "Hours are blank. This task has no EST_HOURS in SIMULATED_work_orders.csv, so the desk will not invent a duration or book a crew."
        : "Enter hours to book a crew. Nothing is reserved until then." };
    }
    const winter = winterClass(finding);
    const spring = winter ? springSlot(asOf) : null;
    let best = null;
    cand.forEach(crew => {
      let start = asOf;
      if (crew.bookedThrough) {
        const after = addDays(crew.bookedThrough, 1);
        if (after > start) start = after;
      }
      if (spring && spring > start) start = spring;
      const calendar = fitDay(crews, [crew], bridge, finding, hours, bookings, start, false);
      if (!calendar) return;
      let suggested = null;
      const fx = dayForecast(bridge, calendar.date);
      if (weatherSensitive(finding) && fx && fx.bad) {
        suggested = fitDay(crews, [crew], bridge, finding, hours, bookings, calendar.date, true);
      }
      const slot = Object.assign(calendar, {
        contract, winter: winter || null,
        suggestedDate: suggested && suggested.date !== calendar.date ? suggested.date : null,
        suggestText: suggested && suggested.date !== calendar.date ? suggested.weather : null,
        suggestTemp: suggested && suggested.date !== calendar.date ? suggested.temp : null
      });
      if (!best || slot.date < best.date || (slot.date === best.date && crew.hoursPerWeek > best.hoursPerWeek)) best = slot;
    });
    if (!best) return { ok: false, contract, winter: winter || null, reason: "Hours do not fit in a week without passing HOURS_PER_WEEK_AVAILABLE." };
    return best;
  }

  function prepareFinding(raw, state, data) {
    const st = (state.st && state.st[raw.id]) || {};
    const f = applyCorrections(raw, st);
    f.mappedTypes = typesFor(f, state);
    const custom = !!(state.ruleOverride && state.ruleOverride.length) || (st.corrections && (st.corrections.desc || st.corrections.component));
    f.matchedWoIds = custom ? rematch(f, f.mappedTypes, data.workOrders) : (raw.matchedWoIds || []);
    if (custom && !(state.ruleOverride && state.ruleOverride.length) && !(st.corrections && (st.corrections.desc || st.corrections.component))) {
      f.matchedWoIds = raw.matchedWoIds || [];
    }
    return f;
  }

  function buildCards(data, state) {
    const asOf = state.asOf;
    const rate = state.rate == null || state.rate === "" ? null : +state.rate;
    const prepared = data.findings.map(raw => {
      const f = prepareFinding(raw, state, data);
      const bridge = data.bridges[f.structure] || {};
      const flood = relevantFlood(bridge, f);
      const triggers = triggersFor(f, bridge, asOf, flood);
      const st = state.st[f.id] || {};
      const hours = st.hours != null && st.hours !== "" ? +st.hours : hourDefault(f, data.hourMedians);
      return { f, bridge, flood, triggers, st, hours };
    });
    const approved = prepared.filter(p => p.st.decision === "approve")
      .sort((a, b) => String(a.st.approvedAt || "").localeCompare(String(b.st.approvedAt || "")));
    const bookings = {};
    const slotById = {};
    approved.forEach(p => {
      const hours = p.st.hours != null && p.st.hours !== "" ? +p.st.hours : null;
      const slot = proposeSlot(data.crews, p.bridge, p.f, asOf, hours, bookings);
      if (slot.ok && p.st.slotDate) {
        slot.date = p.st.slotDate;
        slot.week = monday(p.st.slotDate);
      }
      slotById[p.f.id] = slot;
      if (slot.ok) {
        bookings[slot.crew] = bookings[slot.crew] || {};
        bookings[slot.crew][slot.week] = (bookings[slot.crew][slot.week] || 0) + hours;
      }
    });
    return prepared.map(p => {
      const previewHours = p.st.decision === "approve"
        ? (p.st.hours != null && p.st.hours !== "" ? +p.st.hours : null)
        : p.hours;
      const slot = p.st.decision === "approve"
        ? slotById[p.f.id]
        : proposeSlot(data.crews, p.bridge, p.f, asOf, previewHours, bookings);
      const cost = costOf(p.f, data.prices, previewHours, rate);
      const parts = {
        health: healthPart(p.f, p.bridge),
        exposure: exposurePart(p.f, p.bridge, p.flood),
        impact: impactPart(p.bridge),
        age: agePart(p.bridge, asOf)
      };
      parts.total = parts.health + parts.exposure + parts.impact + parts.age;
      const stateName = cardState(p.st, p.triggers, asOf);
      return {
        id: p.f.id,
        structure: p.f.structure,
        state: stateName,
        triggers: p.triggers,
        top: p.triggers[0] || null,
        severity: p.triggers.length ? TRIGGER_SEV[p.triggers[0]] : 9,
        urgency: p.f.urgency,
        parts,
        priority: parts.total,
        flood: p.flood,
        slot,
        cost,
        hours: previewHours,
        finding: p.f,
        bridge: p.bridge,
        rank: priorityOf(p.f, p.bridge),
        stage: (p.st && p.st.stage) || "found",
        status: stageLabel((p.st && p.st.stage) || "found")
      };
    });
  }

  function stack(cards, district) {
    const list = cards.filter(c => !district || district === "all" || c.bridge.district === district);
    list.sort((a, b) =>
      STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
      a.severity - b.severity ||
      (URGENCY_ORDER[a.urgency] ?? 9) - (URGENCY_ORDER[b.urgency] ?? 9) ||
      b.priority - a.priority ||
      String(b.finding.inspDate || "").localeCompare(String(a.finding.inspDate || "")) ||
      a.id.localeCompare(b.id));
    return list;
  }

  function dayBatch(raised) {
    const bridges = [];
    const seen = new Set();
    raised.forEach(c => { if (!seen.has(c.structure)) { seen.add(c.structure); bridges.push(c.structure); } });
    const batch = [];
    for (const id of bridges) {
      const group = raised.filter(c => c.structure === id);
      if (batch.length >= 6) break;
      if (batch.length >= 4 && batch.length + group.length > 8) break;
      batch.push.apply(batch, group);
    }
    return batch;
  }

  function potKey(bridge, st, budgets) {
    if (st && st.chargeGrant && bridge.grantEligible) return "smallBridge";
    if (bridge.owner === "03" || bridge.owner === "04") return "chapter90:" + bridge.town;
    if (budgets.useProgram) return "program";
    if (bridge.district === "01") return "district01";
    if (bridge.district === "06") return "district06";
    return "program";
  }

  function commitments(cards, state) {
    const byPot = {};
    let total = 0;
    let crossings = 0;
    const bridges = new Set();
    cards.forEach(c => {
      if (c.state !== "Active") return;
      const st = state.st[c.id] || {};
      const key = potKey(c.bridge, st, state.budgets);
      const amount = c.cost.total || 0;
      byPot[key] = (byPot[key] || 0) + amount;
      total += amount;
      if (st.lastAnsweredOn === state.asOf && !bridges.has(c.structure)) {
        bridges.add(c.structure);
        crossings += c.bridge.adt || 0;
      }
    });
    return { byPot, total, crossings, bridges: bridges.size };
  }

  function allocation(budgets, key, bridge) {
    if (key === "smallBridge") return budgets.smallBridge;
    if (key === "program") return budgets.program;
    if (key === "district01") return budgets.district01;
    if (key === "district06") return budgets.district06;
    if (key && key.startsWith("chapter90:")) {
      const town = key.slice("chapter90:".length);
      return budgets.chapter90 ? budgets.chapter90[town] : null;
    }
    return null;
  }

  const STAGE_LABEL = {
    found: "Found",
    verified: "Verified",
    referred: "With engineer",
    accepted: "Accepted",
    approved: "Approved & funded",
    scheduled: "Scheduled",
    progress: "In progress",
    linked: "Linked",
    done: "Done"
  };

  function stageLabel(stage) { return STAGE_LABEL[stage] || "Found"; }

  function priorityOf(finding, bridge) {
    const f = finding || {};
    const b = bridge || {};
    const low = typeof b.lowest === "number" ? b.lowest : null;
    const scour = typeof b.scour113 === "number" ? b.scour113 : null;
    const posted = b.posted || "";
    const closed = posted === "K" || posted === "B" || posted === "D" || posted === "E" || posted === "R";
    let level = 4, name = "Monitor", key = "monitor";
    if (f.severity === "Critical" || f.urgency === "Immediate" || (low != null && low <= 2) || (scour != null && scour <= 3) || closed) {
      level = 1; name = "Critical"; key = "crit";
    } else if (f.severity === "Severe" || f.urgency === "ASAP" || b.condition === "P" || (low != null && low <= 4) || posted === "P") {
      level = 2; name = "Urgent"; key = "urgent";
    } else if (f.severity === "Moderate" || f.urgency === "Prioritize" || b.condition === "F" || (low != null && low <= 6)) {
      level = 3; name = "Routine"; key = "routine";
    }
    const ambiguous = !!(f.needsReview || f.ocr || f.severity === "Unclassified");
    if (ambiguous && level >= 3) { level = 5; name = "Needs review"; key = "review"; }
    return { level, name, key, needsReview: ambiguous };
  }

  function likelyDrop(bridge) {
    const series = (bridge && bridge.trend) || [];
    if (series.length < 2) return { flag: false, text: "" };
    let dropped = false;
    for (let i = 1; i < series.length; i++) {
      if (series[i][0] === series[i - 1][0] + 1 && series[i][1] < series[i - 1][1]) dropped = true;
    }
    const last = series[series.length - 1];
    const flat = bridge.flatYears || 1;
    const low = last[1];
    const age = bridge.yearBuilt ? 2026 - bridge.yearBuilt : 0;
    const scour = typeof bridge.scour113 === "number" ? bridge.scour113 : 99;
    const adt = bridge.adt || 0;
    const flag = dropped && low <= 5 && (flat >= 5 || scour <= 5 || age >= 80);
    if (!flag) return { flag: false, text: "" };
    const bits = ["the lowest rating dropped in an earlier year"];
    if (flat >= 5) bits.push("it has sat at " + low + " for " + flat + " years");
    if (scour <= 3) bits.push("item 113 is " + scour + ", scour critical");
    else if (scour === 4) bits.push("item 113 is 4, stable for the assessed scour condition, with protective action needed");
    else if (scour === 5) bits.push("item 113 is 5, stable for the assessed scour condition");
    if (age >= 80) bits.push("it was built in " + bridge.yearBuilt);
    if (adt >= 8000) bits.push("daily traffic is " + adt);
    return { flag: true, text: "Likely to drop. " + bits.join(", ") + "." };
  }

  function needsEngineer(finding) {
    const severity = finding && finding.severity;
    const urgency = finding && finding.urgency;
    return severity === "Critical" || severity === "Severe" || urgency === "Immediate" || urgency === "ASAP";
  }

  /* One proposed next step per finding. It does not book a crew or change a ticket. */
  const ROUTINE_TASKS = [
    { name: "drains", keywords: ["drain", "scupper"], winter: false },
    { name: "joints", keywords: ["joint"], winter: true },
    { name: "deck patching", keywords: ["deck patch", "pothole"], winter: true },
    { name: "railing", keywords: ["railing", "guardrail"], winter: false },
    { name: "signs", keywords: ["sign", "marker"], winter: false }
  ];
  const SPECIALIST_WORDS = ["beam", "girder", "pier", "abutment", "scour", "undermin", "bearing", "section loss", "weld", "structural", "rebar"];

  function nextSeason(day) {
    if (!day) return day;
    const y = +String(day).slice(0, 4);
    const m = +String(day).slice(5, 7);
    if (m >= 12) return (y + 1) + "-04-01";
    if (m <= 3) return y + "-04-01";
    return String(day).slice(0, 10);
  }

  function nextStep(finding, bridge, crews, asOf) {
    const f = finding || {};
    const text = ((f.component || "") + " " + (f.element || "") + " " + (f.desc || "")).toLowerCase();
    if (f.severity === "Critical" || f.severity === "Severe" || f.urgency === "Immediate" || f.urgency === "ASAP") {
      return {
        action: "Promptly present the cited finding to the responsible bridge engineer for evaluation and a decision on interim measures. Do not put it in the routine maintenance queue.",
        constraint: "Urgent review must not wait for a booked crew. No closure, load restriction, or structural adequacy decision is made here."
      };
    }
    if (f.severity === "Unclassified" || (f.publicReport && !f.severity && !f.urgency)) {
      return {
        action: "Engineer to classify this public-report excerpt and confirm whether action remains outstanding.",
        constraint: "Urgency and severity were not inferred from narrative text."
      };
    }
    if (/\brepaired\b|\breplaced\b/.test(text)) {
      return {
        action: "Confirm the scope of the reported repair and whether any deficiency remains.",
        constraint: "A repair statement is not automatically treated as resolution of another finding."
      };
    }
    if (SPECIALIST_WORDS.some(word => text.includes(word))) {
      return {
        action: "Engineer to define the repair scope and determine specialist or contract requirements.",
        constraint: "Routine crews are not assigned to structural repair, bearing replacement, or scour countermeasures."
      };
    }
    const task = ROUTINE_TASKS.find(row => row.keywords.some(word => text.includes(word)));
    const stateOwned = bridge && String(bridge.owner) === "01";
    if (!task || !stateOwned) {
      return {
        action: "Confirm the responsible owner and repair scope before proposing delivery resources.",
        constraint: "No verified routine capability or ownership match."
      };
    }
    let earliest = null;
    let who = "";
    (crews || []).forEach(crew => {
      const id = String(crew.id || "");
      const can = String(crew.canDo || "").toLowerCase();
      if (id.includes("CONTRACTOR") || !can.includes(task.name) || !crew.bookedThrough) return;
      let day = addDays(crew.bookedThrough, 1);
      const start = String(asOf || "").slice(0, 10);
      if (start && day < start) day = start;
      if (task.winter) day = nextSeason(day);
      if (!earliest || day < earliest) { earliest = day; who = crew.persona || id; }
    });
    const bound = earliest ? " Earliest simulated eligibility is " + earliest + (who ? " (" + who + ")" : "") + ". That is not an appointment." : "";
    return {
      action: "Engineer to confirm a " + task.name + " work scope before creating a work order.",
      constraint: "Dates are earliest eligibility bounds only, not appointments. No task duration, travel time, holiday calendar, or competing-work allocation is known." + bound
    };
  }

  function answer(data, state, cmd) {
    const next = clone(state);
    next.hist = next.hist || [];
    next.hist.push(JSON.stringify({ st: state.st, log: state.log, woSeq: state.woSeq, batchIds: state.batchIds, batchKey: state.batchKey }));
    if (next.hist.length > 30) next.hist.shift();
    const who = (cmd.who != null ? cmd.who : state.who || "").trim();
    const roleName = (cmd.personRole || cmd.role || state.personRole || "").trim();
    const action = cmd.action;
    if (!who) {
      next.hist.pop();
      return { ok: false, error: "Enter who is signing before you record an action.", state: next };
    }
    if (roleName !== "Program manager" && roleName !== "Dispatcher" && roleName !== "Engineer") {
      next.hist.pop();
      return { ok: false, error: "Choose Program manager, Dispatcher, or Engineer.", state: next };
    }
    const raw = data.findings.find(f => f.id === cmd.id);
    if (!raw) {
      next.hist.pop();
      return { ok: false, error: "Unknown finding.", state: next };
    }
    const st = Object.assign({}, next.st[cmd.id]);
    let reason = (cmd.reason || "").trim();
    if (st.locked && action !== "reopen") {
      next.hist.pop();
      return { ok: false, error: "This decision is locked. Record a new decision to add another log row.", state: next };
    }
    if ((action === "defer" || action === "escalate" || action === "reject" || action === "request" || action === "schedule" || action === "approve") && !reason) {
      next.hist.pop();
      return { ok: false, error: "A rationale is required.", state: next };
    }
    if (action === "approve" && !st.verified && !cmd.verified) {
      next.hist.pop();
      return { ok: false, error: "Verify the extracted finding before approving.", state: next };
    }
    if (cmd.corrections) st.corrections = Object.assign({}, st.corrections, cmd.corrections);
    if (cmd.hours != null && cmd.hours !== "") st.hours = +cmd.hours;
    if (cmd.chargeGrant != null) st.chargeGrant = !!cmd.chargeGrant;
    let label = action;
    if (action === "approve") {
      if (needsEngineer(raw)) {
        next.hist.pop();
        return { ok: false, error: "Critical, Severe, or Immediate findings go to an engineer. They do not wait for a crew slot.", state: next };
      }
      st.locked = true;
      st.decision = "approve";
      st.verified = true;
      st.approvedBy = who;
      st.approvedAt = new Date().toISOString();
      st.woId = st.woId || ("DESK-" + String(next.woSeq).padStart(4, "0"));
      next.woSeq = (next.woSeq || 1) + (st.woId.endsWith(String(next.woSeq).padStart(4, "0")) ? 1 : 0);
      if (!cmd.keepSeq) {
        /* woSeq already incremented only when we just minted. Recompute simply: */
      }
      label = "Approve " + st.woId;
    } else if (action === "defer") {
      st.decision = "defer"; st.reason = reason; st.locked = true; label = "Defer";
    } else if (action === "escalate") {
      st.decision = "escalate"; st.reason = reason; st.locked = true; label = "Escalate";
    } else if (action === "reject") {
      st.decision = "reject"; st.reason = reason; st.locked = true; label = "Not a finding";
    } else if (action === "hours") {
      label = "Set hours " + st.hours;
    } else if (action === "link") {
      const orderId = (cmd.orderId || "").trim();
      if (!orderId) {
        next.hist.pop();
        return { ok: false, error: "Enter the existing work order id.", state: next };
      }
      if (!reason) {
        next.hist.pop();
        return { ok: false, error: "A rationale is required.", state: next };
      }
      if (!cmd.verified && !st.verified) {
        next.hist.pop();
        return { ok: false, error: "Check that you reviewed the evidence. That check is separate from urgency.", state: next };
      }
      if (st.linkedWoId === orderId) {
        next.hist.pop();
        return { ok: false, error: "Ticket " + cmd.id + " is already linked to " + orderId + ". That pair is not duplicated.", state: next };
      }
      st.stage = "linked";
      st.linkedWoId = orderId;
      st.reason = reason;
      st.evidenceVerified = true;
      st.verified = true;
      label = "Linked " + orderId;
    } else if (action === "route") {
      if (!reason) {
        next.hist.pop();
        return { ok: false, error: "Write the referral question.", state: next };
      }
      if (!cmd.verified && !st.verified) {
        next.hist.pop();
        return { ok: false, error: "Check that you reviewed the evidence. That check is separate from urgency.", state: next };
      }
      st.stage = "referred";
      st.referral = reason;
      st.reason = reason;
      st.evidenceVerified = true;
      st.verified = true;
      label = "Sent to Keanu Reeves";
    } else if (action === "accept") {
      if (st.stage !== "referred") {
        next.hist.pop();
        return { ok: false, error: "Accept is for a referral that is with the engineer.", state: next };
      }
      st.stage = "accepted";
      st.acceptedBy = who;
      label = "Accepted";
    } else if (action === "return") {
      if (!reason) {
        next.hist.pop();
        return { ok: false, error: "A rationale is required.", state: next };
      }
      st.stage = "found";
      st.referral = st.referral || "";
      st.reason = reason;
      label = "Sent to Denzel Washington";
    } else if (action === "resolve") {
      if (!reason) {
        next.hist.pop();
        return { ok: false, error: "A rationale is required.", state: next };
      }
      st.stage = "done";
      st.doneOn = next.asOf;
      st.reason = reason;
      label = "Resolved";
    } else if (action === "verify") {
      if (!st.verified && !cmd.verified) {
        next.hist.pop();
        return { ok: false, error: "Check that you reviewed the evidence.", state: next };
      }
      if (!reason) {
        next.hist.pop();
        return { ok: false, error: "A rationale is required.", state: next };
      }
      st.verified = true;
      st.evidenceVerified = true;
      st.stage = "verified";
      st.verifiedBy = who;
      st.reason = reason;
      label = "Sent to Viola Davis";
    } else if (action === "fund") {
      if ((st.stage || "found") !== "verified") {
        next.hist.pop();
        return { ok: false, error: "The dispatcher verifies the quote before the program manager approves funding.", state: next };
      }
      if (!reason) {
        next.hist.pop();
        return { ok: false, error: "A rationale is required.", state: next };
      }
      st.stage = "approved";
      st.decision = "approve";
      st.funded = true;
      st.reason = reason;
      st.approvedBy = who;
      st.approvedAt = new Date().toISOString();
      label = "Sent to Keanu Reeves";
    } else if (action === "start") {
      if (st.stage !== "scheduled") {
        next.hist.pop();
        return { ok: false, error: "Schedule the crew before marking the work in progress.", state: next };
      }
      st.stage = "progress";
      label = "In progress";
    } else if (action === "finish") {
      if (st.stage !== "progress") {
        next.hist.pop();
        return { ok: false, error: "Mark the work in progress before marking it done.", state: next };
      }
      st.stage = "done";
      st.doneOn = next.asOf;
      label = "Done";
    } else if (action === "briefed") {
      st.briefed = !st.briefed;
      label = st.briefed ? "On the board" : "Off the board";
    } else if (action === "reopen") {
      st.locked = false;
      label = "New decision";
    } else if (action === "request") {
      if (!st.verified && !cmd.verified) {
        next.hist.pop();
        return { ok: false, error: "Check that you reviewed the evidence before requesting a work order.", state: next };
      }
      st.verified = true;
      st.requested = true;
      const n = state.woSeq || 1;
      st.woId = st.woId || ("DESK-" + String(n).padStart(4, "0"));
      if (!(state.st[cmd.id] && state.st[cmd.id].woId)) next.woSeq = n + 1;
      st.requestedBy = who;
      st.requestedAt = new Date().toISOString();
      if (needsEngineer(raw)) {
        st.engineerReview = true;
        st.locked = true;
        label = "Sent to engineer review " + st.woId;
      } else {
        label = "Work order requested " + st.woId;
      }
    } else if (action === "schedule") {
      if (st.stage !== "approved" && st.stage !== "accepted" && !st.requested) {
        next.hist.pop();
        return { ok: false, error: "The program manager approves funding before a crew date is set.", state: next };
      }
      if (!st.verified && !cmd.verified) {
        next.hist.pop();
        return { ok: false, error: "Check that you reviewed the evidence before scheduling.", state: next };
      }
      st.scheduled = true;
      st.stage = "scheduled";
      st.decision = "approve";
      st.locked = false;
      st.approvedBy = who;
      st.approvedAt = new Date().toISOString();
      st.slotDate = cmd.slotDate || st.slotDate || null;
      st.dateChoice = cmd.dateChoice || "kept";
      label = "Scheduled for " + (st.slotDate || "unspecified") + (st.woId ? " as " + st.woId : "");
      reason = reason + (st.dateChoice === "suggested" ? " Accepted suggested day." : " Kept calendar day.");
    } else if (action !== "correct") {
      next.hist.pop();
      return { ok: false, error: "Unknown action.", state: next };
    } else label = "Corrected fields";
    if (action === "approve") {
      const n = (state.woSeq || 1);
      st.woId = "DESK-" + String(n).padStart(4, "0");
      next.woSeq = n + 1;
      label = "Approve " + st.woId;
    }
    st.lastAnsweredOn = next.asOf;
    st.who = who;
    next.st[cmd.id] = st;
    next.log.push({
      at: new Date().toISOString(),
      asOf: next.asOf,
      role: roleName,
      who,
      ticket: cmd.id,
      findingId: cmd.id,
      orderId: st.linkedWoId || "",
      referral: st.referral || "",
      structure: raw.structure,
      bdept: raw.bdept,
      action: label,
      reason: reason || st.reason || "",
      corrections: st.corrections || null
    });
    return { ok: true, state: next };
  }

  function initialState(data) {
    const b = data.budgets;
    return {
      asOf: data.meta.asOfDefault || "2026-12-05",
      who: "",
      role: "pm",
      personRole: "Program manager",
      filter: "all",
      rate: b.laborRate != null ? b.laborRate : DEFAULT_RATE,
      budgets: {
        district01: b.districtMaintenance["01"].amount,
        district06: b.districtMaintenance["06"].amount,
        program: b.bridgeProgramAnnual,
        useProgram: false,
        smallBridge: b.smallBridgeAnnual,
        smallBridgeCap: b.smallBridgeCap,
        chapter90: Object.assign({}, b.chapter90 || {})
      },
      ruleOverride: null,
      st: {},
      log: [],
      hist: [],
      woSeq: 1,
      batchKey: null,
      batchIds: null
    };
  }

  function weatherLine(bridge, finding) {
    const days = forecastDays(bridge);
    const asOf = bridge && bridge.forecast && bridge.forecast.asOf;
    if (!days.length) return "";
    const when = asOf ? String(asOf).slice(0, 16).replace("T", " ") + " UTC" : "";
    const heavy = days.find(d => d.heavy);
    const text = ((finding && finding.desc) || "") + " " + ((finding && finding.element) || "");
    const code = bridge && typeof bridge.scour113 === "number" ? bridge.scour113 : null;
    if (heavy && (/scour|undermin/i.test(text) || (code != null && code <= 5))) {
      return "Rain in the forecast " + heavy.date.slice(5) + (heavy.text ? " · " + heavy.text : "") + (when ? " · " + when : "");
    }
    if (finding && weatherSensitive(finding)) {
      const dry = days.find(d => !d.bad);
      const n = days.filter(d => !d.bad && (d.temp == null || d.temp > 35)).length;
      return (dry ? "Next dry day " + dry.date.slice(5) : "No dry day in this forecast") + " · " + n + " of " + days.length + " workable";
    }
    const first = days[0];
    return (first.text || "Forecast") + (when ? " · " + when : "");
  }

  function noWorkOrderCount(cards) {
    return cards.filter(c => !c.finding.matchedWoIds || !c.finding.matchedWoIds.length).length;
  }

  return {
    DEFAULT_RATE, PATCH, SEAL, JOINT, RAIL, DEBRIS, PAINT, BEAR, SIGN, TRIGGER_SEV,
    d0, days, addDays, monday, springSlot, splitElement, mapWorkTypes, typesFor,
    healthPart, impactPart, agePart, exposurePart, winterClass, relevantFlood, citedFloodDate,
    proposeSlot, costOf, buildCards, stack, dayBatch, commitments, potKey, allocation,
    weatherSensitive, forecastDays, dayForecast, weatherLine, priorityOf, likelyDrop, stageLabel,
    answer, initialState, noWorkOrderCount, cardState, hourDefault, applyCorrections, nextStep
  };
});
