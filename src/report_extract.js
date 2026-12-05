/* Read an inspection PDF in the browser. Same rules as bridge_report_extraction. No server. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ReportExtract = api;
})(typeof self !== "undefined" ? self : this, function () {
  const COMPONENTS = {
    deck: "deck", super: "superstructure", superstructure: "superstructure",
    sub: "substructure", substructure: "substructure", channel: "channel", culvert: "culvert",
    joint: "joint", joints: "joint", bearing: "bearing", bearings: "bearing",
    rail: "railing", railing: "railing", railings: "railing"
  };
  const ITEM_COMPONENT = { "58": "deck", "59": "superstructure", "60": "substructure", "61": "channel", "62": "culvert" };
  const COMPONENT_ITEM = { deck: "58", superstructure: "59", substructure: "60", channel: "61", culvert: "62" };
  const KEYWORDS = [
    ["beam", "superstructure"], ["girder", "superstructure"],
    ["abutment", "substructure"], ["pier", "substructure"], ["wingwall", "substructure"],
    ["scour", "channel"], ["channel", "channel"], ["bank", "channel"],
    ["culvert", "culvert"], ["joint", "joint"], ["bearing", "bearing"],
    ["rail", "railing"], ["deck", "deck"]
  ];
  const SKIP_LABELS = {
    "inspection date": 1, bin: 1, "b.i.n": 1, city: 1, town: 1, "city/town": 1, facility: 1,
    owner: 1, weather: 1, temp: 1, item: 1, component: 1, rating: 1, condition: 1,
    recommendations: 1, remarks: 1, page: 1, district: 1, structure: 1, "team leader": 1,
    inspector: 1, consultant: 1, "br. dept. no": 1, "features intersected": 1
  };
  const SECTION = { DECK: 1, SUPERSTRUCTURE: 1, SUBSTRUCTURE: 1, CHANNEL: 1, CULVERT: 1, REMARKS: 1 };
  const UNITS = "EA|SF|LF|SY|CY|FT|LB|TON|%";
  const SEV = "Critical|Major|Moderate|Minor|Severe";
  const URG = "Immediate|Schedule|Monitor|Routine|ASAP|Prioritize";
  const ROW_RE = new RegExp(
    "^(?<n>\\d+)\\s+(?<comp>DECK|SUPER(?:STRUCTURE)?|SUB(?:STRUCTURE)?|CHANNEL|CULVERT|JOINT|BEARING|RAIL\\w*)" +
    "\\s*/\\s*(?<body>.+?)\\s+(?<qty>\\d+(?:\\.\\d+)?)\\s+(?<unit>" + UNITS + ")\\s+" +
    "(?<sev>" + SEV + ")\\s+(?<urg>" + URG + ")\\b",
    "i"
  );
  const RATING_ITEM_RE = /\b(5[89]|6[0-2])\s+(DECK|SUPERSTRUCTURE|SUBSTRUCTURE|CHANNEL(?:\s*&\s*CHANNEL\s*PROTECTION)?|CULVERT)\s+([0-9])\b/gi;
  const RATED_RE = /\b(Deck|Superstructure|Substructure|Channel|Culvert):\s*rated\s+([0-9])\b/gi;
  const ITEM_PAREN_RE = /\b(Deck|Superstructure|Substructure|Channel|Culvert)\s*\(Item\s+(5[89]|6[0-2])\)\s*:\s*([0-9])\b/gi;
  const LINE_RE = /\b(Deck|Superstructure|Substructure|Channel|Culvert)\s+([0-9])\s+(?=Deck|Superstructure|Substructure|Channel|Culvert|$)/gi;
  const QTY_RE = new RegExp("(?:approximately\\s+)?(\\d+(?:\\.\\d+)?)\\s+(" + UNITS + ")\\b", "i");
  const NARR_LABELS = ["Beams/girders", "Wearing surface", "Abutments", "Wingwalls", "Wingwall", "Piers", "Scour", "Channel", "Culvert", "Joints", "Joint", "Bearings", "Bearing", "Railing", "Deck"];
  const NARR_RE = new RegExp("(" + NARR_LABELS.join("|") + "):\\s*(.+?)(?=(?:" + NARR_LABELS.join("|") + "):|RECOMMENDATIONS|$)", "gi");
  const BDEPT_RE = /\b([A-Z]-\d{2}-\d{3})\b/;
  const BIN_RE = /\b([A-Z0-9]{3})\b/;
  const MDY_RE = /\b(\d{2}\/\d{2}\/\d{4})\b/;
  const MON_RE = /\b([A-Z]{3})\s+(\d{1,2}),\s+(\d{4})\b/;
  const NAME_RE = /([A-Z]-\d{2}-\d{3})_([A-Z0-9]{3})_/i;
  const MONTHS = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12" };

  function componentOf(token) {
    const word = String(token || "").toLowerCase().split("&")[0].trim();
    if (word.startsWith("super")) return "superstructure";
    if (word.startsWith("sub")) return "substructure";
    return COMPONENTS[word] || COMPONENTS[word.replace(/s$/, "")];
  }
  function elementOf(body) {
    const parts = String(body || "").split(/\s+/).filter(Boolean);
    if (!parts.length) return [null, ""];
    const name = [parts[0]];
    let i = 1;
    while (i < parts.length && /^[a-z]/.test(parts[i])) { name.push(parts[i]); i += 1; }
    return [name.join(" "), parts.slice(i).join(" ")];
  }
  function priority(sev, urg) {
    const bits = [];
    if (sev) bits.push(sev.toLowerCase() === "asap" ? "ASAP" : sev.charAt(0).toUpperCase() + sev.slice(1).toLowerCase());
    if (urg) bits.push(urg.toLowerCase() === "asap" ? "ASAP" : urg.charAt(0).toUpperCase() + urg.slice(1).toLowerCase());
    return bits.join(" ") || null;
  }
  function linesOf(text) {
    const out = [];
    String(text || "").split(/\n/).forEach(raw => {
      const line = raw.trim();
      if (!line || /^[A-Z]$/.test(line)) return;
      if (line.startsWith("SIMULATED report") || line.startsWith("PAGE ")) return;
      out.push(line);
    });
    return out;
  }
  function item(component, element, defect, qty, unit, ratingItem, ratingValue, pri, findingText, page, ocr, parsedFrom) {
    return {
      component, element_name: element, defect: defect || null, qty, unit,
      rating_item: ratingItem, rating_value: ratingValue, priority: pri,
      finding_text: String(findingText || "").replace(/\s+/g, " ").trim(),
      page, ocr: !!ocr, parsed_from: parsedFrom
    };
  }
  function ratings(pages) {
    const found = [];
    const seen = {};
    pages.forEach(page => {
      const text = page.text || "";
      const hits = [];
      for (const re of [RATING_ITEM_RE, RATED_RE, ITEM_PAREN_RE, LINE_RE]) re.lastIndex = 0;
      let m;
      while ((m = RATING_ITEM_RE.exec(text))) hits.push([m[2], m[1], +m[3], m[0]]);
      while ((m = RATED_RE.exec(text))) hits.push([m[1], COMPONENT_ITEM[componentOf(m[1])], +m[2], m[0]]);
      while ((m = ITEM_PAREN_RE.exec(text))) hits.push([m[1], m[2], +m[3], m[0]]);
      while ((m = LINE_RE.exec(text))) hits.push([m[1], COMPONENT_ITEM[componentOf(m[1])], +m[2], m[0]]);
      hits.forEach(hit => {
        const comp = componentOf(hit[0]);
        if (!comp || seen[comp]) return;
        seen[comp] = 1;
        found.push(item(comp, null, null, null, null, hit[1], hit[2], null, hit[3].trim(), page.page, page.ocr, "ratings"));
      });
    });
    return found;
  }
  function tableRows(pages) {
    const rows = [];
    let capturing = false;
    let buf = "";
    let bufPage = null;
    let bufOcr = false;
    function flush() {
      const text = buf.replace(/\s+/g, " ").trim();
      buf = "";
      if (!text) return;
      const m = ROW_RE.exec(text);
      ROW_RE.lastIndex = 0;
      if (!m) return;
      const comp = componentOf(m.groups.comp);
      const split = elementOf(m.groups.body);
      let defect = m.groups.body;
      if (split[0] && defect.toLowerCase().startsWith(split[0].toLowerCase())) defect = defect.slice(split[0].length).replace(/^[\s-]+/, "");
      rows.push(item(
        comp, split[0], defect || null, parseFloat(m.groups.qty), m.groups.unit.toUpperCase(),
        null, null, priority(m.groups.sev, m.groups.urg), text, bufPage, bufOcr, "table"
      ));
    }
    pages.forEach(page => {
      linesOf(page.text).forEach(line => {
        const upper = line.toUpperCase();
        if (upper.includes("DEFICIENCY SUMMARY")) { capturing = true; return; }
        if (!capturing) return;
        if (upper.startsWith("SEVERITY:") || upper.startsWith("REMARKS") || upper.startsWith("RECOMMENDATIONS")) {
          flush(); capturing = false; return;
        }
        if (upper.startsWith("# ") || (upper.includes("COMPONENT") && upper.includes("URGENCY"))) return;
        if (/^\d+\s+[A-Z]/.test(line)) {
          flush();
          buf = line; bufPage = page.page; bufOcr = page.ocr;
        } else if (buf) {
          buf += " " + line.replace(/^-/, "").trim();
          bufOcr = bufOcr || page.ocr;
        }
      });
    });
    flush();
    return rows;
  }
  function joinLabels(lines) {
    const joined = [];
    let hold = "";
    lines.forEach(line => {
      if (hold) { line = hold + " " + line; hold = ""; }
      if (/(?:^|\s)[A-Za-z][A-Za-z/]{1,40}:$/.test(line)) { hold = line; return; }
      joined.push(line);
    });
    if (hold) joined.push(hold);
    return joined;
  }
  function narratives(pages) {
    const items = [];
    let capturing = false;
    let chunk = [];
    let chunkPage = null;
    let chunkOcr = false;
    function flush() {
      const blob = chunk.join(" ").replace(/\s+/g, " ").trim();
      chunk = [];
      if (!blob) return;
      NARR_RE.lastIndex = 0;
      let m;
      while ((m = NARR_RE.exec(blob))) {
        const label = m[1].trim();
        const body = m[2].replace(/^[\s.]+|[\s.]+$/g, "");
        if (!body || SKIP_LABELS[label.toLowerCase()] || SECTION[label.toUpperCase()]) continue;
        let comp = null;
        for (const pair of KEYWORDS) {
          if (label.toLowerCase().includes(pair[0])) { comp = pair[1]; break; }
        }
        if (!comp) continue;
        const qm = QTY_RE.exec(body);
        const rm = /rated\s+([0-9])\b/i.exec(body);
        const sm = new RegExp("\\b(" + SEV + ")\\b", "i").exec(body);
        const um = new RegExp("\\b(" + URG + ")\\b", "i").exec(body);
        const pri = (sm || um) ? priority(sm && sm[1], um && um[1]) : null;
        items.push(item(
          comp, label, body, qm ? parseFloat(qm[1]) : null, qm ? qm[2].toUpperCase() : null,
          rm ? COMPONENT_ITEM[comp] : null, rm ? +rm[1] : null,
          pri, label + ": " + body, chunkPage, chunkOcr, "narrative"
        ));
      }
    }
    pages.forEach(page => {
      joinLabels(linesOf(page.text)).forEach(line => {
        const upper = line.toUpperCase();
        if (upper.startsWith("REMARKS")) {
          capturing = true;
          line = line.slice(0, 8).includes(":") ? line.split(":").slice(1).join(":").trim() : line.slice("REMARKS".length).trim();
          chunkPage = page.page;
          chunkOcr = page.ocr;
          if (!line) return;
        }
        if (!capturing) return;
        if (upper.startsWith("RECOMMENDATIONS") || upper.startsWith("PHOTO")) { flush(); capturing = false; return; }
        if (chunkPage == null) { chunkPage = page.page; chunkOcr = page.ocr; }
        chunk.push(line);
        chunkOcr = chunkOcr || page.ocr;
      });
    });
    flush();
    return items;
  }
  function fieldItems(pages) {
    const items = [];
    let inRemarks = false;
    let pageNo = 1;
    let current = null;
    function flush() {
      if (!current) return;
      const body = current.lines.join(" ").replace(/\s+/g, " ").trim().replace(/^[\s-]+|[\s-]+$/g, "");
      const saved = current;
      current = null;
      if (body.length < 40 || /^(see remarks|see sketch|refer to item)\b/i.test(body)) return;
      const major = String(saved.code).slice(0, 2);
      const comp = { "58": "deck", "59": "superstructure", "60": "substructure", "61": "channel", "62": "culvert" }[major] || "other";
      items.push(item(comp, saved.element, body, null, null, null, null, null, saved.element + ": " + body, saved.page, false, "field"));
    }
    pages.forEach(page => {
      String(page.text || "").split(/\n/).forEach(raw => {
        const line = raw.trim();
        const mpage = /PAGE\s+(\d+)\s+OF/i.exec(line);
        if (mpage) pageNo = +mpage[1];
        if (/DEFICIENCY REPORTING GUIDE/i.test(line)) { flush(); inRemarks = false; return; }
        if (line === "REMARKS") { flush(); inRemarks = true; return; }
        if (!inRemarks) return;
        if (line.startsWith("ITEM ") || line.startsWith("REMARKS")) { flush(); return; }
        const hit = /^Item\s+([0-9]+(?:\.[0-9]+)*(?:\.[a-z])?)\s+-\s+(.+?)\s*$/.exec(line);
        if (hit) { flush(); current = { page: pageNo, code: hit[1], element: hit[2].trim(), lines: [] }; return; }
        if (!current) return;
        if (!line || line.startsWith("CITY/TOWN") || line.startsWith("REM.")) return;
        if (BDEPT_RE.test(line) && /INSPECTION DATE/i.test(line)) return;
        if (/^PAGE\s+\d+\s+OF/i.test(line)) return;
        current.lines.push(line);
      });
    });
    flush();
    return items;
  }
  function parseItems(pages) {
    const rows = tableRows(pages);
    const notes = narratives(pages).concat(fieldItems(pages));
    const rates = [];
    ratings(pages).forEach(row => {
      if (notes.some(n => n.component === row.component && n.rating_value === row.rating_value)) return;
      if ((rows.concat(notes)).some(r => r.component === row.component && r.parsed_from !== "ratings")) {
        if (notes.some(n => n.component === row.component && n.rating_value === row.rating_value)) return;
      }
      rates.push(row);
    });
    return rows.concat(notes, rates.filter(row => !notes.some(n => n.component === row.component && n.rating_value === row.rating_value)));
  }
  function words(text) {
    return new Set((String(text || "").toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => w.length > 2));
  }
  function overlap(a, b) {
    const wa = words(a), wb = words(b);
    if (!wa.size || !wb.size) return 0;
    let both = 0;
    wa.forEach(w => { if (wb.has(w)) both += 1; });
    const union = wa.size + wb.size - both;
    return union ? both / union : 0;
  }
  function blank(value) { return value == null || value === ""; }
  function mergeItems(items) {
    const kept = [];
    items.forEach(row => {
      const quote = row.defect || row.finding_text || "";
      const match = kept.find(prev => prev.component === row.component && overlap(quote, prev.defect || prev.finding_text || "") >= 0.35);
      if (!match) { row.also_on_pages = []; kept.push(row); return; }
      ["priority", "qty", "unit", "rating_item", "rating_value", "element_name"].forEach(key => {
        if (blank(match[key]) && !blank(row[key])) match[key] = row[key];
      });
      if (match.ocr && !row.ocr && row.finding_text) {
        match.finding_text = row.finding_text;
        match.defect = row.defect;
        match.ocr = false;
        match.page = row.page;
      }
      if (row.page !== match.page && match.also_on_pages.indexOf(row.page) < 0) match.also_on_pages.push(row.page);
    });
    return kept;
  }
  function dateOf(text) {
    const mdy = MDY_RE.exec(text || "");
    if (mdy) return mdy[1];
    const mon = MON_RE.exec(text || "");
    if (!mon) return null;
    const mm = MONTHS[mon[1].toUpperCase()];
    if (!mm) return null;
    return mm + "/" + String(mon[2]).padStart(2, "0") + "/" + mon[3];
  }
  function reportType(text, name) {
    const blob = ((text || "") + " " + name).toUpperCase();
    if (blob.includes("POST-FLOOD") || blob.includes("POST FLOOD")) return "post-flood";
    if (blob.includes("SPECIAL")) return "special";
    if (blob.includes("ROUTINE")) return "routine";
    return null;
  }
  function sourceOf(text, name) {
    const blob = ((text || "") + " " + name).toUpperCase();
    if (blob.includes("SIMULATED") || blob.includes("SYNTHETIC")) return "SIMULATED";
    if (String(name).toUpperCase().includes("PUBLIC")) return "PUBLIC";
    if (/STRUCTURES INSPECTION FIELD REPORT/i.test(text || "")) return "PUBLIC";
    return null;
  }
  function parseHeader(pages, name) {
    const text = pages.slice(0, 2).map(p => p.text || "").join("\n");
    let bdept = null, bin = null;
    const m = BDEPT_RE.exec(text);
    if (m) {
      bdept = m[1];
      const window = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
      const bm = BIN_RE.exec(window);
      if (bm) bin = bm[1];
    }
    if (!bdept) {
      const nm = NAME_RE.exec(name);
      if (nm) { bdept = nm[1].toUpperCase(); bin = nm[2].toUpperCase(); }
    }
    return {
      file: name,
      type: reportType(text, name),
      inspection_date: dateOf(text) || dateOf(String(name).replace(/-/g, "/")),
      source_label: sourceOf(text, name),
      pages: pages.length,
      ocr_pages: pages.filter(p => p.ocr).map(p => p.page),
      bdept, bin
    };
  }
  function num(value) {
    if (value == null || value === "" || value === "N") return null;
    const n = parseInt(value, 10);
    return Number.isNaN(n) ? null : n;
  }
  function bridgeView(row) {
    if (!row) return null;
    return {
      structure_number: row.STRUCTURE_NUMBER_008,
      town: String(row.TOWN || "").replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()),
      facility: String(row.FACILITY_CARRIED_007 || "").trim(),
      feature: String(row.FEATURES_DESC_006A || "").trim(),
      condition: String(row.BRIDGE_CONDITION || "").trim(),
      district: String(row.HIGHWAY_DISTRICT_002 || "").trim(),
      owner: row.OWNER_022 || row.owner || null,
      nbi_2025: {
        deck: num(row.DECK_COND_058),
        superstructure: num(row.SUPERSTRUCTURE_COND_059),
        substructure: num(row.SUBSTRUCTURE_COND_060),
        channel: num(row.CHANNEL_COND_061),
        culvert: num(row.CULVERT_COND_062)
      }
    };
  }
  function matchBridge(bdept, bin, bridges) {
    if (!bdept) return null;
    const key = bdept.replace(/-/g, "");
    const cands = (bridges || []).filter(b => String(b.STRUCTURE_NUMBER_008 || "").startsWith(key));
    if (bin) {
      const exact = cands.filter(b => String(b.STRUCTURE_NUMBER_008).slice(6, 9) === bin);
      if (exact.length >= 1) return exact[0];
      if (cands.length === 1) return cands[0];
      return null;
    }
    if (cands.length === 1) return cands[0];
    return null;
  }
  function fromDesk(bridges) {
    return Object.keys(bridges || {}).map(sn => {
      const b = bridges[sn] || {};
      return {
        STRUCTURE_NUMBER_008: b.structure || sn,
        TOWN: b.town || "",
        FACILITY_CARRIED_007: b.facility || "",
        FEATURES_DESC_006A: b.feature || "",
        BRIDGE_CONDITION: b.condition || "",
        HIGHWAY_DISTRICT_002: b.district || "",
        OWNER_022: b.owner || "",
        DECK_COND_058: b.deck, SUPERSTRUCTURE_COND_059: b.super, SUBSTRUCTURE_COND_060: b.sub,
        CHANNEL_COND_061: b.channel, CULVERT_COND_062: b.culvert
      };
    });
  }
  async function sha8(text) {
    const data = new TextEncoder().encode(text);
    if (globalThis.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 8);
    }
    return require("crypto").createHash("sha256").update(text).digest("hex").slice(0, 8);
  }
  function confidence(quote, pageText, ratingValue, ocr) {
    let score = 0.5;
    if (quote && pageText && pageText.includes(quote)) score += 0.3;
    if (ratingValue != null && quote && quote.includes(String(ratingValue))) score += 0.2;
    if (ocr) score *= 0.85;
    return Math.round(Math.min(score, 1) * 100) / 100;
  }
  function empty(status, header, notes, bridge) {
    return {
      status,
      report: {
        file: header.file, type: header.type, inspection_date: header.inspection_date,
        source_label: header.source_label, pages: header.pages, ocr_pages: header.ocr_pages || []
      },
      structure_number: bridge ? bridge.STRUCTURE_NUMBER_008 : null,
      bdept: header.bdept || null,
      bin: header.bin || null,
      bridge: bridgeView(bridge),
      findings: [],
      notes,
      processed_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z")
    };
  }
  async function toFinding(fileName, header, row, pageText) {
    const id = await sha8([fileName || "", String(row.page || ""), row.component || "", (row.finding_text || "").slice(0, 160)].join("|"));
    return {
      finding_id: "F-" + id,
      structure_number: null,
      bdept: header.bdept,
      bin: header.bin,
      report: {
        file: fileName, type: header.type, inspection_date: header.inspection_date,
        source_label: header.source_label, page: row.page
      },
      component: row.component || "other",
      element: { name: row.element_name, element_no: null, cs3_qty: row.qty, cs4_qty: null, unit: row.unit },
      rating: { item: row.rating_item, value: row.rating_value },
      defect: row.defect,
      priority: row.priority,
      recommendation: null,
      finding_text: row.finding_text,
      extraction_confidence: confidence(row.finding_text, pageText, row.rating_value, row.ocr),
      extraction_method: "rules",
      parsed_from: row.parsed_from,
      needs_review: row.parsed_from === "field",
      also_on_pages: row.also_on_pages || []
    };
  }
  async function extractPages(name, pages, bridges) {
    const header = parseHeader(pages, name);
    if (!pages.length) return empty("no_findings", header, ["No pages were read."]);
    const bridge = matchBridge(header.bdept, header.bin, bridges);
    if (!bridge) {
      const who = header.bdept || "an unreadable header";
      return empty("no_match", header, ["No bridge matches " + who + " / BIN " + (header.bin || "none") + "."]);
    }
    let items = [];
    try { items = mergeItems(parseItems(pages)); }
    catch (exc) { return empty("no_findings", header, ["Nothing parsed. " + exc.message], bridge); }
    const notes = [];
    if (header.ocr_pages.length) notes.push("Pages " + header.ocr_pages.join(", ") + " have no text layer. A scan is not read in the browser.");
    if (!items.length) {
      notes.push(header.ocr_pages.length && !pages.some(p => String(p.text || "").trim())
        ? "Scan without readable text."
        : "The bridge matched, and no findings were parsed from this layout.");
      return empty("no_findings", header, notes, bridge);
    }
    const byPage = {};
    pages.forEach(p => { byPage[p.page] = p.text || ""; });
    const findings = [];
    for (const row of items) {
      const finding = await toFinding(header.file, header, row, byPage[row.page] || "");
      finding.structure_number = bridge.STRUCTURE_NUMBER_008;
      findings.push(finding);
    }
    const result = empty("ok", header, notes, bridge);
    result.findings = findings;
    return result;
  }
  function linesFromItems(items) {
    const rows = [];
    (items || []).forEach(item => {
      const str = item.str || "";
      if (!str) return;
      const y = item.transform ? item.transform[5] : 0;
      const x = item.transform ? item.transform[4] : 0;
      let row = rows.find(r => Math.abs(r.y - y) <= 2);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x, str, width: item.width || 0 });
    });
    rows.sort((a, b) => b.y - a.y);
    return rows.map(row => {
      row.parts.sort((a, b) => a.x - b.x);
      let line = "";
      let end = null;
      row.parts.forEach(part => {
        if (end != null && part.x > end + 1.5 && line && !/\s$/.test(line)) line += " ";
        line += part.str;
        end = part.x + (part.width || 0);
      });
      return line.trim();
    }).filter(Boolean).join("\n");
  }
  function pdfjs() {
    if (typeof pdfjsLib !== "undefined") return pdfjsLib;
    if (globalThis.pdfjsLib) return globalThis.pdfjsLib;
    return null;
  }
  async function readPdf(data) {
    const lib = pdfjs();
    if (!lib) throw new Error("The PDF reader did not load.");
    if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc && typeof document !== "undefined") {
      lib.GlobalWorkerOptions.workerSrc = new URL("vendor/pdf.worker.min.js", document.baseURI).href;
    }
    const task = lib.getDocument({ data, isEvalSupported: false });
    const doc = await task.promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = linesFromItems(content.items);
      pages.push({ page: i, text, ocr: String(text).trim().length < 50 });
    }
    return pages;
  }
  async function extractFile(file, bridges) {
    const name = file.name || "report.pdf";
    const header = { file: name, type: null, inspection_date: null, source_label: null, pages: 0, ocr_pages: [], bdept: null, bin: null };
    const image = /^image\//.test(file.type || "") || /\.(png|jpe?g)$/i.test(name);
    if (image) return empty("no_findings", header, ["A photo is not read in the browser. Choose a PDF with a text layer."]);
    let bytes;
    try { bytes = new Uint8Array(await file.arrayBuffer()); }
    catch (exc) { return empty("no_findings", header, ["The file could not be read. " + exc.message]); }
    let pages;
    try { pages = await readPdf(bytes); }
    catch (exc) { return empty("no_findings", header, ["The file could not be read. " + (exc && exc.message ? exc.message : exc)]); }
    return extractPages(name, pages, bridges);
  }

  return { extractFile, extractPages, fromDesk, parseItems, linesFromItems, readPdf };
});
