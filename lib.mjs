// lib.mjs: pure helpers for the Kriptolia FLOP Agent (no network, no chain), so they can be tested alone.

export const UNIT = 10n ** 18n;
export const TESTNET_GENESIS = "0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800";
const SS58 = /^5[1-9A-HJ-NP-Za-km-z]{47}$/;

/** "0.05" (or "0,05") -> 50000000000000000n (18 decimals). Throws on anything else. */
export function parseFlop(text, label = "amount") {
  let s = String(text ?? "").trim();
  if (/^\d+,\d+$/.test(s)) s = s.replace(",", "."); // Turkish decimal comma

  const m = /^(\d+)(?:\.(\d{1,18}))?$/.exec(s);
  if (m === null) throw new Error(`${label}: expected a FLOP amount like 0.05, got "${s}"`);
  const whole = BigInt(m[1]) * UNIT;
  const frac = m[2] === undefined ? 0n : BigInt(m[2].padEnd(18, "0"));
  return whole + frac;
}

/** 50000000000000000n -> "0.050000" (6 decimals, rounded down). */
export function formatFlop(base, decimals = 6) {
  const v = BigInt(base);
  const sign = v < 0n ? "-" : "";
  const abs = v < 0n ? -v : v;
  const whole = abs / UNIT;
  const frac = (abs % UNIT).toString().padStart(18, "0").slice(0, decimals);
  return `${sign}${whole}.${frac}`;
}

export const maxBig = (...xs) => xs.reduce((a, b) => (b > a ? b : a));
export const minBig = (...xs) => xs.reduce((a, b) => (b < a ? b : a));

/** An option name as typed, with a single hyphen or a dash an editor auto-corrected (— –), as "--name". */
const normalizeOption = (a) => a.replace(/^[-\u2010-\u2015\u2212]{1,2}(?=[A-Za-z])/, "--");

/** Minimal --key value / --flag parser. Returns { command, opts, rest }. */
export function parseArgs(argv) {
  const opts = {};
  const rest = [];
  let command;
  for (let i = 0; i < argv.length; i++) {
    const a = normalizeOption(argv[i]);
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 2) { opts[a.slice(2, eq).toLowerCase()] = a.slice(eq + 1); continue; }
      const key = a.slice(2).toLowerCase();
      const next = argv[i + 1] === undefined ? undefined : normalizeOption(argv[i + 1]);
      if (next === undefined || next.startsWith("--")) opts[key] = true;
      else { opts[key] = argv[i + 1]; i++; }
    } else if (command === undefined) command = a.toLowerCase();
    else rest.push(a);
  }
  return { command, opts, rest };
}

export const KNOWN_OPTIONS = [
  "keystore", "budget", "per-session", "max-per-session", "sessions", "model", "prompt", "max-tokens", "claim",
  "allow-unproven", "no-wait", "no-github", "send", "wait", "yes", "lang", "rpc", "limit", "pause", "help", "version", "all", "retry-minutes",
  "ignore-fees", "max-fee-multiplier", "input-tokens", "ignore-busy", "turns", "parallel", "tip", "new",
  "skip-miner", "add", "remove", "long-window",
];

/**
 * The miner addresses in what the user wrote for --skip-miner, `skip --add` or `skip --remove`: one address, or several
 * with commas or spaces between them. { addresses, bad }: `bad` is the first word that is no address (null when all are).
 * Only the shape is looked at here; the checksum is the caller's to check.
 */
export function minerAddressesIn(text) {
  const words = String(text ?? "").split(/[\s,;]+/).filter((w) => w !== "");
  const addresses = [];
  for (const word of words) {
    if (SS58.test(word) === false) return { addresses: [], bad: word };
    if (addresses.includes(word) === false) addresses.push(word);
  }
  return { addresses, bad: words.length === 0 ? String(text ?? "") : null };
}

/**
 * A row of the community directory's full list (GET /api/miners?all=1) that is worth a look although the directory does
 * not call it ready: a large model, work paid in the last six hours, and no free place right now by the directory's count
 * ("max_concurrency", "slots_full") or a pause of its own ("temporarily_paused"). On 26 December 433 of the 1,399
 * large-model miners were listed that way against 631 ready ones, and they were the busier and the more reliable ones
 * (366 sessions settled in 24 hours against 268, 88% settled against 78%, both medians). The directory counts a miner's
 * unused offers as taken places; a channel opened without an offer needs a free place on the chain, which this tool
 * reads itself.
 */
export function busyDirectoryRow(row, largeModel) {
  if (row === null || typeof row !== "object" || row.ready === true) return false;
  if (largeModel.test(String(row.model ?? "")) === false) return false;
  if (["max_concurrency", "slots_full", "temporarily_paused"].includes(row.statusReason) === false) return false;
  return Number(row.settled6h) > 0;
}

/** True when version `a` (x.y.z) is newer than `b`. */
export function newerVersion(a, b) {
  const parts = (v) => String(v).split(".").map((x) => Number.parseInt(x, 10));
  const [x, y] = [parts(a), parts(b)];
  if (x.length !== 3 || y.length !== 3 || [...x, ...y].some((n) => Number.isInteger(n) === false)) return false;
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] > y[i];
  }
  return false;
}

/** A chain fee multiplier (FixedU128, 1e18 = 1x) as text, e.g. "62.3x"; "?" when it is missing. */
export function multiplierText(raw) {
  if (typeof raw !== "bigint" || raw < 0n) return "?";
  return `${Number((raw + 5n * 10n ** 16n) / 10n ** 17n) / 10}x`;
}

/** Option names the tool does not know (usually a typo), each as "--name". */
export function unknownOptions(opts) {
  return Object.keys(opts).filter((k) => KNOWN_OPTIONS.includes(k) === false).map((k) => `--${k}`);
}

/** A positive whole number from an option, or the default. Throws with the option name. */
export function positiveInt(value, name, fallback) {
  if (value === undefined) return fallback;
  const s = String(value).trim();
  const m = /^([1-9]\d{0,6})(?:[.,]0+)?$/.exec(s); // "3", "3.0" and "3,0" are all 3
  if (m === null) throw new Error(`--${name}: expected a positive whole number, got "${s}"`);
  return Number(m[1]);
}

/** Pull (SS58, https endpoint) pairs out of free text such as GitHub comments. */
export function extractMinerPairs(text) {
  const found = new Map();
  const add = (address, endpoint) => {
    const url = endpoint.replace(/[).,;'"`\]]+$/, "").replace(/\/+$/, "").toLowerCase();
    if (SS58.test(address) === false) return;
    if (/github|flop\.network|flop\.finance|flopscan|githubusercontent|x\.com|twitter/.test(url)) return;
    if (/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(url) === false) return;
    if (found.has(address) === false) found.set(address, url);
  };
  const a = /(5[1-9A-HJ-NP-Za-km-z]{47})[^\n]{0,240}?(https:\/\/[A-Za-z0-9.-]+(?::\d+)?)/g;
  const b = /(https:\/\/[A-Za-z0-9.-]+(?::\d+)?)[^\n]{0,240}?(5[1-9A-HJ-NP-Za-km-z]{47})/g;
  let m;
  while ((m = a.exec(text)) !== null) add(m[1], m[2]);
  while ((m = b.exec(text)) !== null) add(m[2], m[1]);
  return [...found].map(([address, endpoint]) => ({ address, endpoint }));
}

const LONG_SESSION_GN = 2e6; // a session of this much compute had several turns with a table
const TYPICAL_LEAST = 3; // sessions like ours it takes to say what one gets done at a miner
const TYPICAL_LATEST = 12;
const RECENT_ENDS_MS = 6 * 3600e3;

/** Condense a FLOPScan /api/miners/<ss58> record into the numbers the ranking needs. */
export function summarizeFlopscan(record, nowMs) {
  const work = record?.work ?? {};
  const sessions = Array.isArray(work.recentSessions) ? work.recentSessions : [];
  const within2h = (s) => nowMs - Number(s.updatedAt) < 2 * 3600e3;
  const paid = sessions.filter((s) => s.paymentStatus === "PAID" && within2h(s));
  const paidEscrows = paid.map((s) => BigInt(s.escrow));
  const minPaid = paidEscrows.length > 0 ? minBig(...paidEscrows) : null;
  // A refund below the smallest escrow the miner was paid for is usually an agent paying under the
  // miner's minimum, not the miner failing; only refunds at a paying escrow count against it.
  const refunded = sessions.filter((s) => s.paymentStatus === "REFUNDED" && within2h(s)
    && (minPaid === null || BigInt(s.escrow) >= minPaid));
  // A channel still open 20 minutes after it opened has missed its turn: most end in a refund when they expire.
  // Counted like a refund (and only at a paying escrow, for the same reason).
  const stuck20 = sessions.filter((s) => s.status === "open" && nowMs - Number(s.openedAt) > 20 * 60e3
    && nowMs - Number(s.openedAt) < 2 * 3600e3 && (minPaid === null || BigInt(s.escrow ?? 0) >= minPaid)).length;
  const lastPaid = paid.length > 0 ? Math.max(...paid.map((s) => Number(s.updatedAt))) : null;
  const stuck = sessions.filter((s) => s.status === "open" && nowMs - Number(s.openedAt) > 30 * 60e3).length;
  // A channel the miner acknowledged with no free capacity gets a zero cap: it can neither be served nor paid, and is
  // refunded only when it expires. A miner opening many such channels is overbooked right now.
  const lastHour = sessions.filter((s) => nowMs - Number(s.openedAt) < 3600e3 && s.capGflopsPerSec !== undefined && s.capGflopsPerSec !== null);
  const zeroCap = lastHour.filter((s) => Number(s.capGflopsPerSec) === 0).length;
  // Multi-turn sessions stay open for 10 to 50 minutes at a working miner. One open for longer with its capacity still
  // in place (channels nobody uses lose theirs) has most likely got stuck.
  const stuckLong = sessions.filter((s) => s.status === "open" && Number(s.capGflopsPerSec ?? 1) > 0 && nowMs - Number(s.openedAt) > 50 * 60e3
    && nowMs - Number(s.openedAt) < 2 * 3600e3 && (minPaid === null || BigInt(s.escrow ?? 0) >= minPaid)).length;
  // How the channels of the last hours ended, newest first (see endsLikeOurs): "paid" for a multi-turn session,
  // "dropped" when the miner took back the capacity it held for the channel, which can never pay then, or "refunded".
  const lostCap = (s) => s.capGflopsPerSec !== undefined && s.capGflopsPerSec !== null && Number(s.capGflopsPerSec) === 0;
  const endOf = (s) => {
    if (s.paymentStatus === "PAID") return Number(s.aggregateGn ?? 0) >= LONG_SESSION_GN ? "paid" : null;
    return lostCap(s) ? "dropped" : s.paymentStatus === "REFUNDED" ? "refunded" : null;
  };
  const ends = sessions.filter((s) => nowMs - Number(s.openedAt) < RECENT_ENDS_MS && endOf(s) !== null)
    .map((s) => ({ at: Number(s.openedAt), escrow: BigInt(s.escrow ?? 0), agent: s.agent ?? null, end: endOf(s) }))
    .sort((a, b) => b.at - a.at);
  // What the paid ones got done, the short ones too, newest first (see typicalGn).
  const done = sessions.filter((s) => s.paymentStatus === "PAID" && nowMs - Number(s.openedAt) < RECENT_ENDS_MS)
    .map((s) => ({ at: Number(s.openedAt), escrow: BigInt(s.escrow ?? 0), agent: s.agent ?? null, gn: Number(s.aggregateGn ?? 0) }))
    .sort((a, b) => b.at - a.at);
  // The pace at which it really worked such sessions off lately: G_n a minute from open to settlement, the median.
  const paces = paid.map((s) => [Number(s.aggregateGn ?? 0), (Number(s.updatedAt) - Number(s.openedAt)) / 60e3])
    .filter(([gn, minutes]) => gn >= LONG_SESSION_GN && minutes > 0).map(([gn, minutes]) => gn / minutes).sort((a, b) => a - b);
  return {
    active: record?.isActive === true,
    blacklisted: record?.blacklisted === true,
    lease: record?.calibration?.leaseState ?? null,
    availability: record?.availability ?? null,
    settled: Number(work.settled ?? 0),
    inFlight: Number(work.inFlight ?? 0),
    paid2h: paid.length,
    refunded2h: refunded.length,
    agents2h: new Set(paid.map((s) => s.agent).filter(Boolean)).size,
    lastPaidMin: lastPaid === null ? null : Math.max(0, Math.round((nowMs - lastPaid) / 60000)),
    minPaidEscrow: minPaid,
    stuck30m: stuck,
    zeroCap1h: zeroCap,
    stuck20m: stuck20,
    openNow: sessions.filter((s) => s.status === "open").length,
    recentCount: sessions.length,
    opened1h: lastHour.length,
    stuckLong,
    long2h: paces.length,
    longPerMin: paces.length > 0 ? Math.round(paces[Math.floor(paces.length / 2)]) : null,
    ends,
    done,
    worker: record?.workerBuild?.version ?? null,
    cached: false,
  };
}

/**
 * What FLOPScan alone rules out. No record means no evidence that the miner serves, so it is not
 * paid unless the user allows unproven miners; a miner whose refunds match or beat its payments in
 * the last 2 hours is never paid.
 *
 * `long`: for a multi-turn session. Its channel opens at once, without the miner's acknowledgement, and stays open for
 * 10 to 90 minutes, so many open channels, some older than 20 minutes or without capacity, are what a busy miner looks
 * like: on 22 December that left out 198 of 285 miners, the fast ones first, most of them paid minutes ago. What counts
 * is that it is being paid now, that few sessions fail, and the capacity the chain shows (read before this and again
 * before the open; FLOPScan does not always know a lease).
 */
export function flopscanGate(f, { allowUnproven = false, long = false } = {}) {
  if (f === null) return allowUnproven ? null : "no_flopscan";
  if (f.active === false) return "inactive";
  if (f.blacklisted) return "blacklisted";
  if (f.lease !== "active" && (long === false || [null, "unknown"].includes(f.lease) === false)) return "no_calibration";
  if (f.availability === "unavailable") return "unavailable";
  if (long) {
    const failed = f.refunded2h + (f.stuckLong ?? 0);
    if (failed > 0 && failed * 2 >= f.paid2h) return `mostly_refunded:${f.paid2h}/${failed}`;
    if (f.openNow >= 10 && f.lastPaidMin !== null && f.lastPaidMin > 15) return `stalled:${f.lastPaidMin}`;
    return f.paid2h === 0 && allowUnproven === false ? "no_recent_paid" : null;
  }
  const failed2h = f.refunded2h + (f.stuck20m ?? 0);
  if (failed2h > 0 && failed2h >= f.paid2h) return `mostly_refunded:${f.paid2h}/${failed2h}`;
  if ((f.zeroCap1h ?? 0) >= 2 && f.zeroCap1h * 4 >= (f.opened1h ?? 0)) return `overbooked:${f.zeroCap1h}/${f.opened1h}`;
  // Half or more of its latest channels still open: the miner is far behind (and a force-open waits for its
  // acknowledgement, which FLOPScan does not even list), so a new session would most likely wait and fail.
  if ((f.recentCount ?? 0) >= 20 && f.openNow * 2 >= f.recentCount) return `swamped:${f.openNow}/${f.recentCount}`;
  if (f.paid2h === 0 && allowUnproven === false) return "no_recent_paid";
  return null;
}

/** The agents with a paid multi-turn session in these records (summarizeFlopscan's `ends`): they know how to use a channel. */
export const servedAgents = (records) => new Set(records.flatMap((ends) => ends.filter((x) => x.end === "paid" && x.agent !== null).map((x) => x.agent)));

/**
 * How channels like the one we would open ended lately, newest first: those that held about `escrow` (0.8 to 1.25 times)
 * and whose agent has been served somewhere (`served`). A miner that took back a channel's capacity says something about
 * itself only then: elsewhere most of the channels lost that way on 23 December had been opened by wallets that never
 * sent a turn. And a miner can refuse one payment and serve another: that day one operator's 74 miners stopped serving
 * our 1.18 FLOP channels from one minute to the next (they wanted 23.70) and went on serving 10 FLOP ones; within two
 * hours 150 wallets lost 346 channels there, and 11 were paid.
 */
export function endsLikeOurs(ends, escrow, served) {
  return ends.filter((x) => (x.end === "paid" || served.has(x.agent)) && paidAlike(x.escrow, escrow));
}

/** A payment of about the same size: 0.8 to 1.25 times. */
const paidAlike = (one, other) => one * 5n >= other * 4n && one * 4n <= other * 5n;

/**
 * How much compute a session like the one we would open got done lately (`done`, newest first): the average of those that
 * paid about `escrow` and whose agent has been served a multi-turn session somewhere (`served`); null when there are too
 * few. A miner can be paid every time and still be a poor choice: on 23 December sessions at 1 to 1.25 FLOP got 17
 * million G_n done at one miner and 1 to 6 million at another, whose turns took three minutes, so that they were closed
 * early. Both looked about as good, and two of our six sessions went to the second kind.
 */
export function typicalGn(done, escrow, served) {
  const like = done.filter((x) => (x.gn >= LONG_SESSION_GN || served.has(x.agent)) && paidAlike(x.escrow, escrow)).slice(0, TYPICAL_LATEST);
  return like.length < TYPICAL_LEAST ? null : like.reduce((sum, x) => sum + x.gn, 0) / like.length;
}

/**
 * What to expect of our own session: no more than its plan and about what sessions like it got done there (`typical`).
 * Where none says so, 60% of the plan: some of those miners are slow and some refuse a payment like ours.
 */
export const expectedGn = (planned, typical) => minBig(planned, BigInt(Math.round(typical === null ? Number(planned) * 0.6 : typical * 1.1)));

/**
 * Whether a miner turns channels like ours away: it took back two of the last three (`own`), or its operator's miners
 * six of the last ten (`fleet`). "2/3" or "7/10", else null. Judged on what was known when each channel opened, this
 * would have left out 280 of the 566 channels lost at 431 miners with large models on 23 December, and 50 of the 2,591
 * that were paid.
 */
export function turnedAway(own, fleet = []) {
  for (const [list, last, most] of [[own, 3, 2], [fleet, 10, 6]]) {
    const latest = list.slice(0, last);
    const dropped = latest.filter((x) => x.end === "dropped").length;
    if (dropped >= most) return `${dropped}/${latest.length}`;
  }
  return null;
}

/** Why a miner must not be paid now, or null when it may be: its own proof, chain capacity, FLOPScan, escrow. */
export function exclusionReason(c, options = {}) {
  if (c.proof?.ok !== true) return c.proof?.reason ?? "no_proof";
  if (c.capacity && c.capacity.fits === false) return c.capacity.reason ?? "no_capacity";
  const gate = flopscanGate(c.flopscan, options);
  if (gate !== null) return gate;
  if (c.escrow === null) return c.escrowReason ?? "escrow";
  return null;
}

/**
 * The minimum a miner names when it refuses a session, e.g. "escrow of at least 0.9 FLOP per turn
 * (0.9 FLOP for 1 turn(s))" -> 0.9 FLOP in base units; null when the text names none.
 */
export function parseMinimumEscrow(text) {
  const s = String(text ?? "");
  // Current workers answer 402 {"error":"escrow_below_miner_minimum","minEscrowFlop":"1.5",...}: a channel's minimum,
  // raised with the network fee multiplier (1.5 FLOP at 100x on 20 December).
  const json = /"minEscrowFlop"\s*:\s*"?(\d+(?:\.\d{1,18})?)"?/.exec(s);
  // One operator's miners, from 23 December on: "this channel was opened without an offer of this miner, and its deposit
  // of 1.18 FLOP does not cover its 15 answers (at least 23.70 FLOP)", and hours later "its deposit of 1.08151 FLOP is
  // below this miner's price: at least 6 FLOP for 15 answers".
  const answers = /deposit of [\d.]+ FLOP (?:does not cover|is below)\b[^"]{0,120}?\bat least (\d+(?:\.\d{1,18})?) FLOP/.exec(s);
  const total = /\((\d+(?:\.\d{1,18})?) FLOP for 1 turn/.exec(s);
  const perTurn = /escrow of at least (\d+(?:\.\d{1,18})?) FLOP/.exec(s);
  const m = json ?? answers ?? total ?? perTurn;
  return m === null ? null : parseFlop(m[1]);
}

/**
 * A miner refusing an opened channel because its deposit does not pay for the questions it counts, without naming
 * the amount it wants (blindsquirrel fleet, 1 January: "its deposit of 3.70 FLOP does not pay for its 15 questions").
 * The required deposit is unknown, so the only safe answer is to skip that operator's whole fleet, not to guess a
 * bigger deposit and lock more FLOP in the next refused channel.
 */
export function depositRefused(text) {
  return /deposit of [\d.]+ FLOP does not pay for its \d+ questions/.test(String(text ?? ""));
}

/**
 * Higher is better. Recent paid work proves the miner serves (evidence saturates at 5 sessions),
 * refunds take it back, then a short queue, no stuck channels and free capacity decide: the least
 * busy working miner.
 */
export function scoreMiner(c) {
  const f = c.flopscan;
  let s = 0;
  if (f === null) s -= 10;
  else {
    s += 4 * Math.min(f.paid2h, 5);
    if (f.lastPaidMin !== null && f.lastPaidMin <= 15) s += 10;
    else if (f.lastPaidMin !== null && f.lastPaidMin <= 60) s += 5;
    const done = f.paid2h + (f.refunded2h ?? 0);
    if (done > 0) s -= Math.round((30 * (f.refunded2h ?? 0)) / done);
    s -= 2 * f.inFlight;
    s -= 5 * f.stuck30m;
    if (f.cached) s -= 5;
  }
  if (c.capacity && c.capacity.cap > 0n) s += Number((c.capacity.free * 10n) / c.capacity.cap);
  return s;
}

export function rankCandidates(candidates, options = {}) {
  const ok = [];
  const skipped = [];
  for (const c of candidates) {
    const reason = exclusionReason(c, options);
    if (reason === null) ok.push({ ...c, score: scoreMiner(c) });
    else skipped.push({ ...c, reason });
  }
  const inFlight = (c) => (c.flopscan === null ? 1e9 : c.flopscan.inFlight);
  ok.sort((x, y) => y.score - x.score || inFlight(x) - inFlight(y));
  return { ok, skipped };
}

/**
 * The vouchers a multi-turn session is expected to earn per FLOP it costs (its payment, the channel-open fee, and
 * `hourFlop` for each of the `hours` it takes: the same work in half the time is worth more), times the miner's chance
 * to be paid (its sessions of the last two hours). In steps of about 10%, so miners that are about as good tie and the
 * least busy one of them is taken. Higher is better.
 */
export function valueTier({ targetGn, pricePerGn, escrow, openFee = 0n, hours = 0, hourFlop = 0n, paid = 0, failed = 0 }) {
  const cost = escrow + openFee + (BigInt(Math.round(hours * 1000)) * hourFlop) / 1000n;
  const voucher = minBig(targetGn * pricePerGn, escrow);
  if (cost <= 0n || voucher <= 0n) return -1000;
  const share = Number((voucher * 1000000000n) / cost) / 1e9;
  const chance = (paid + 1) / (paid + failed + 2);
  return Math.max(-1000, Math.floor(Math.log(share * chance) / Math.log(1.1)));
}

/**
 * The order in which miners about as good as each other are taken. Everyone who looks at the same moment sees the same
 * list, and its first miner used to get all of them: on 23 December 18 of the 41 sessions opened with this tool's payment
 * within eleven minutes went to one miner, most of them in the same minute. So the miners that share the first one's place
 * in the list (`rank.roomy`, the planned turns and the step of `rank.tier`; the next step too when that makes fewer than
 * `least`) go first in a random order. The others stay where they are.
 */
export function spreadLeaders(list, { least = 8, random = Math.random } = {}) {
  const top = list[0];
  if (list.length < 2 || top.rank === undefined) return list;
  const like = (below) => list.filter((c) => c.rank.roomy === top.rank.roomy && c.long.turns === top.long.turns && c.rank.tier >= top.rank.tier - below);
  const same = like(0);
  const leaders = same.length >= least ? same : like(1);
  for (let i = leaders.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [leaders[i], leaders[j]] = [leaders[j], leaders[i]];
  }
  const first = new Set(leaders);
  return [...leaders, ...list.filter((c) => first.has(c) === false)];
}

const LONG_EDGE_MINUTES = 3; // opening and closing a multi-turn session's channel

/**
 * What to expect of a multi-turn session: about how many minutes it takes, and how much of `targetGn` gets done. It
 * goes at the pace its channel allows (`allowRate` a block of `blockSeconds`) or at the miner's own pace with such
 * sessions lately (`seenPerMin`), whichever is slower; a miner without enough of them (`seenPerMin` null) is taken at
 * 80% of the channel's pace. A session cannot outlast its `window` (blocks): at a slower pace less gets done in it.
 */
export function longSessionOutlook({ targetGn, allowRate, blockSeconds, window, seenPerMin = null }) {
  const allowed = (Number(allowRate) * 60) / blockSeconds;
  const pace = Math.min(allowed, seenPerMin === null ? allowed * 0.8 : seenPerMin * 1.1);
  const most = (Number(window) * blockSeconds) / 60;
  const needed = pace > 0 ? Number(targetGn) / pace + LONG_EDGE_MINUTES : Infinity;
  if (needed <= most) return { minutes: needed, gn: targetGn };
  return { minutes: most, gn: BigInt(Math.round(pace * Math.max(0, most - LONG_EDGE_MINUTES))) };
}

/**
 * Escrow for one session: what the user wants to spend per session, raised to the miner's
 * force-open floor, to twice the worst turn tariff and to the smallest escrow the miner serves
 * (from its refusals, or the smallest it was recently paid for). { escrow } or { escrow: null, reason }.
 */
export function sizeEscrow({ perSession, floor, worstTurn, maxPerSession, remaining, available, minEscrow = 0n }) {
  const need = maxBig(perSession, (floor * 102n) / 100n, worstTurn * 2n, minEscrow);
  if (need > maxPerSession) return { escrow: null, need, reason: "escrow_above_cap" };
  if (need > remaining) return { escrow: null, need, reason: "over_budget" };
  if (need > available) return { escrow: null, need, reason: "low_balance" };
  return { escrow: need, need };
}

/**
 * What recovery can do for a journaled channel at a finalized block. `young` marks an entry whose
 * open transaction may still be in flight, so a channel missing from storage is not yet "done".
 */
export function recoveryAction({ state, block, end, ackDeadline = null, challengeEnd = null, young = false }) {
  if (state === null) return young ? { action: "wait", until: null } : { action: "done" };
  if (state === "Closed") return { action: "done" };
  if (state === "Open") return block > end ? { action: "timeout" } : { action: "wait", until: end + 1n };
  if (state === "PendingAck") {
    if (ackDeadline === null) return block > end ? { action: "expireForceOpen" } : { action: "wait", until: end + 1n };
    return block > ackDeadline ? { action: "expireForceOpen" } : { action: "wait", until: ackDeadline + 1n };
  }
  if (state === "Settling") {
    if (challengeEnd === null) return { action: "unknown" };
    return block >= challengeEnd ? { action: "finalize" } : { action: "wait", until: challengeEnd };
  }
  return { action: "unknown" };
}

/** Qwen3 models think aloud by default; "/no_think" asks for the answer only. */
export function promptFor(model, prompt) {
  return /qwen3/i.test(model) && prompt.includes("/no_think") === false ? `${prompt} /no_think` : prompt;
}

/**
 * A reply without what a confused model puts around it: a "Final Answer" heading, "\boxed{…}" with a role word after it,
 * the chat template's "Assistant:", and a word or a passage repeated over and over (kept once). In a session's history
 * such a reply is imitated by the next ones (22 December: "$$ \boxed{120} $$ Assistant: Assistant: …" from the second
 * answer on, 120 being the number of words we had asked for).
 */
export function tidyReply(text) {
  const given = String(text ?? "").trim();
  const left = given
    .replace(/^[ \t]*[#*]*[ \t]*final answer[ \t]*:?[ \t]*\**[ \t]*:?[ \t]*(?=\r?\n|$|\$|\\|(?<=:[ \t]*\**[ \t]*))/gim, "")
    .replace(/^[ \t]*(?:\${1,2}\s*)?\\boxed\s*\{[^{}]*\}(?:\s*\${1,2})?(?:\s*(?:Human|User|Assistant)\b\s*:?)*/gm, " ")
    .replace(/\\boxed\s*\{([^{}]*)\}/g, "$1")
    .replace(/\bAssistant\s*:\s*/g, "")
    .replace(/(?:^|\s)(?:Assistant|Human)\s*$/, "")
    .replace(/(?<!\S)(\S+)(?:\s+\1(?!\S)){4,}/g, "$1")
    .replace(/(\S.{8,200}?)(?:\s*\1){3,}/gs, "$1")
    .trim();
  return left !== given && left.length < 3 ? "" : left;
}

/**
 * A model's text without its reasoning: closed <think> blocks, what stands before a </think> that was never opened
 * (23 December: "```text ``` </think> The answer…"), and a <think> that was never closed.
 */
function withoutReasoning(text) {
  const s = String(text ?? "")
    .replace(/<think>[\s\S]*?<\/think>/g, " ")
    .replace(/^[\s\S]*<\/think>(?=[\s\S]*\S)/, "")
    .replace(/<\/think>/g, "");
  const open = s.indexOf("<think>");
  return open === -1 ? s : s.slice(0, open);
}

/** Reply text for display: reasoning removed, whitespace collapsed. */
export function cleanReply(text) {
  let s = withoutReasoning(text);
  // Some miners leak the chat template's role line ("assistant" on its own line, or "Assistant:") before the answer.
  s = s.replace(/^\s*(?:<\|im_start\|>)?assistant\s*(?::|\r?\n)\s*/i, "");
  // Small Qwen3 models sometimes echo switch words such as "/yes" before the answer.
  const plain = (x) => x.replace(/\s+/g, " ").trim().replace(/^(?:\/[A-Za-z_]+\s*)+/, "").trim();
  return plain(tidyReply(s)) || plain(s); // nothing but noise is shown as it came
}

export const PROMPTS = {
  // Since runtime 1014057 (16 Dec; announced 17 Dec) an agent's vouchers follow the compute it buys (processed G_n × a fixed price,
  // capped at what it paid), not the payment: real questions that need a thorough answer, kept short themselves.
  tr: [
    "Güneş panelleri elektriği nasıl üretir? Çalışma ilkesini, verimi etkileyen etkenleri, panel türlerini ve evde kullanırken dikkat edilecekleri ayrıntılı anlat.",
    "Blokzincir nasıl çalışır? Blokları, hash'i, mutabakat yöntemlerini, avantajlarını ve sınırlarını örneklerle ayrıntılı açıkla.",
    "Yapay zeka ajanı nedir? Nasıl karar verir, hangi araçları kullanır, nerelerde işe yarar ve riskleri nelerdir? Ayrıntılı anlat.",
    "Verimli çalışmak için uygulanabilir on öneri ver ve her birini kısa bir örnekle açıkla.",
    "GPU ile CPU'yu mimari, paralellik, kullanım alanları ve yapay zeka iş yükleri açısından ayrıntılı karşılaştır.",
    "İnternet bir web sayfasını nasıl getirir? DNS, TCP/IP, HTTPS ve tarayıcının adımlarını sırayla ayrıntılı açıkla.",
    "Bir mobil uygulama fikrini hayata geçirmenin adımlarını araştırma, tasarım, geliştirme, test ve yayın olarak ayrıntılı anlat.",
    "İklim değişikliğinin nedenlerini, etkilerini ve bireylerin alabileceği önlemleri ayrıntılı anlat.",
  ],
  id: [
    "Bagaimana panel surya menghasilkan listrik? Jelaskan prinsip kerjanya, hal yang memengaruhi efisiensi, jenis panel, dan yang perlu diperhatikan di rumah, secara rinci.",
    "Bagaimana blockchain bekerja? Jelaskan blok, hash, metode konsensus, kelebihan, dan batasnya secara rinci dengan contoh.",
    "Apa itu agen AI? Bagaimana dia mengambil keputusan, alat apa yang dipakai, di mana berguna, dan apa risikonya? Jelaskan secara rinci.",
    "Berikan sepuluh tips praktis untuk bekerja fokus dan jelaskan masing-masing dengan contoh singkat.",
    "Bandingkan GPU dan CPU secara rinci: arsitektur, paralelisme, kegunaan, dan beban kerja AI.",
    "Bagaimana internet mengambil halaman web? Jelaskan DNS, TCP/IP, HTTPS, dan langkah browser secara berurutan dan rinci.",
    "Jelaskan secara rinci langkah mengubah ide aplikasi mobile menjadi produk: riset, desain, pengembangan, pengujian, dan peluncuran.",
    "Jelaskan penyebab dan dampak perubahan iklim serta yang bisa dilakukan individu, secara rinci.",
  ],
  en: [
    "How do solar panels make electricity? Explain the working principle, what affects efficiency, the panel types and what to watch for at home, in detail.",
    "How does a blockchain work? Explain blocks, hashes, consensus methods, advantages and limits in detail, with examples.",
    "What is an AI agent? How does it decide, which tools does it use, where is it useful and what are the risks? Explain in detail.",
    "Give ten practical tips for focused work and explain each with a short example.",
    "Compare GPUs and CPUs in detail: architecture, parallelism, uses and AI workloads.",
    "How does the internet fetch a web page? Explain DNS, TCP/IP, HTTPS and the browser's steps in order, in detail.",
    "Explain in detail the steps to turn a mobile app idea into a product: research, design, development, testing and launch.",
    "Explain the causes and effects of climate change and what individuals can do, in detail.",
  ],
};

/** A small seeded generator (mulberry32): the same seed gives the same table. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export const DATA_QUESTION = {
  id: "Di bawah ini pengukuran harian sebuah stasiun cuaca (CSV: date, temperature °C, humidity %, pressure hPa, wind km/h, rain mm). Periksa seluruh tabel dan tulis laporan rinci: tren musiman, periode terpanas dan terdingin, bulan terbasah, nilai pencilan, hubungan antarvariabel, dan tabel ringkasan bulanan singkat.",
  tr: "Aşağıda bir hava istasyonunun günlük ölçümleri var (CSV: tarih, sıcaklık °C, nem %, basınç hPa, rüzgâr km/sa, yağış mm). Tablonun tamamını incele ve ayrıntılı bir rapor yaz: mevsimsel eğilimler, en sıcak ve en soğuk dönemler, en yağışlı aylar, aykırı değerler, değişkenler arasındaki ilişkiler ve kısa bir aylık özet tablo.",
  en: "Below are a weather station's daily readings (CSV: date, temperature °C, humidity %, pressure hPa, wind km/h, rain mm). Go through the whole table and write a detailed report: seasonal trends, the warmest and coldest periods, the wettest months, outliers, relationships between the variables and a short monthly summary table.",
};

/**
 * The long input of a session. Since runtime 1014057 vouchers follow processed compute, and the miner spends as much
 * compute on a prompt token as on a reply token (2·P per token, plus attention) while it reads prompts far faster than
 * it writes. So each session sends a table of daily weather readings (made up, different every session) and asks for
 * an analysis: most of the compute is reading the table. Qwen's tokenizer reads digits one by one, so the table's
 * length in characters is close to its length in tokens.
 */
export function dataPrompt(lang, tokens, seed) {
  const r = seeded(seed);
  const header = "date,temp_c,humidity_pct,pressure_hpa,wind_kmh,rain_mm";
  const start = Date.UTC(2023, 0, 1) + Math.floor(r() * 700) * 86400e3;
  const base = 8 + r() * 10;
  const swing = 6 + r() * 8;
  const rows = [];
  let chars = header.length + 1;
  for (let i = 0; chars < tokens; i++) {
    const day = new Date(start + i * 86400e3);
    const doy = Math.floor((day - Date.UTC(day.getUTCFullYear(), 0, 1)) / 86400e3);
    const season = -Math.cos((2 * Math.PI * (doy - 15)) / 365);
    const temp = base + swing * season + (r() - 0.5) * 6;
    const wet = r() < 0.28 ? Math.pow(r(), 2) * 38 : 0;
    const hum = Math.min(99, Math.max(18, Math.round(70 - season * 12 + (wet > 0 ? 15 : 0) + (r() - 0.5) * 20)));
    const pres = 1013 + (r() - 0.5) * 26 - (wet > 0 ? 6 : 0);
    const wind = Math.max(0, 9 + (r() - 0.3) * 18 + (wet > 0 ? 6 : 0));
    const row = `${day.toISOString().slice(0, 10)},${temp.toFixed(1)},${hum},${pres.toFixed(1)},${wind.toFixed(1)},${wet.toFixed(1)}`;
    rows.push(row);
    chars += row.length + 1;
  }
  return `${DATA_QUESTION[lang] ?? DATA_QUESTION.id}\n\n${header}\n${rows.join("\n")}`;
}

// ---------- multi-turn sessions (--turns) ----------

/** Asked after every multi-turn question: a short reply keeps a turn fast (the table, read in seconds, is the compute). */
export const LONG_BRIEF = {
  id: "Jawabanmu singkat saja: beberapa kalimat atau daftar pendek, dalam teks biasa.",
  tr: "Yanıtını kısa tut: birkaç cümle ya da kısa bir liste, düz metin olarak.",
  en: "Keep your answer short: a few sentences or a short list, in plain text.",
};

/** Stands in the history for a first answer that was nothing but noise. */
export const LONG_NO_ANSWER = {
  id: "Saya sudah membaca tabelnya dan siap untuk pertanyaanmu.",
  tr: "Tabloyu okudum, soruların için hazırım.",
  en: "I have read the table and am ready for your questions.",
};

/** The same after the table, whose task often asks for a whole report: the main findings now, the details turn by turn. */
export const LONG_FIRST_BRIEF = {
  id: `Berikan temuan utamanya saja sekarang; detailnya akan saya tanyakan pada pertanyaan berikutnya. ${LONG_BRIEF.id}`,
  tr: `Şimdi yalnızca en önemli bulguları ver; ayrıntıları sonraki sorularda soracağım. ${LONG_BRIEF.tr}`,
  en: `Give only the main findings now; I will ask for the details in the next questions. ${LONG_BRIEF.en}`,
};

/** Questions about the weather table (the first task of tasks.mjs), one per turn after the table's own. */
export const FOLLOW_UPS = {
  tr: [
    "Tablodan aylık bir özet tablo çıkar: her ay için ortalama, en yüksek ve en düşük sıcaklık, toplam yağış ve ortalama nem.",
    "Yağışlı günlerle kuru günleri karşılaştır: basınç, nem ve rüzgâr bu iki grupta nasıl farklılaşıyor? Sayılarla açıkla.",
    "Tablodaki aykırı değerleri ve olası ölçüm hatalarını bul; her biri için tarihi, değeri ve neden şüpheli olduğunu yaz.",
    "En uzun yağışlı ve en uzun kuru dönemleri bul; başlangıç ve bitiş tarihleriyle ve o dönemlerin ortalama değerleriyle anlat.",
    "Ardışık iki gün arasındaki en büyük sıcaklık ve basınç değişimlerini bul ve bunların hava olaylarıyla ilişkisini yorumla.",
    "Sıcaklık ile nem, basınç ile yağış ve rüzgâr ile yağış arasındaki ilişkileri yorumla; güçlü ve zayıf ilişkileri örnek günlerle göster.",
    "Mevsimlere göre (kış, ilkbahar, yaz, sonbahar) ortalama değerleri karşılaştır ve her mevsimin belirgin özelliklerini anlat.",
    "Haftalık ortalamaları hesapla; en sıcak, en soğuk, en yağışlı ve en rüzgârlı haftaları tarihleriyle yaz.",
    "Bu verilere göre bölgenin iklimini tanımla: hangi iklim tipine benziyor ve neden? Tarım ve günlük yaşam için ne anlama gelir?",
    "Son 30 günün eğilimine bakarak sonraki bir hafta için gerekçeli bir hava tahmini yap.",
    "Tablodan çıkardığın en ilginç beş bulguyu sırala ve her birini verilerle destekle.",
    "Bu analizi bir meteoroloji raporu gibi özetle: önemli sayılar, eğilimler ve öneriler.",
    "Sıcaklığın 7 günlük hareketli ortalamasını yorumla: en hızlı ısınma ve soğuma dönemleri hangileri?",
    "Basıncın ani düştüğü günleri bul ve ertesi günlerde yağış ve rüzgârın nasıl değiştiğini göster.",
    "Her ay için en sıcak ve en soğuk günü tarihleriyle listele ve aradaki farkı yorumla.",
    "Nem oranı %85'in üstünde olan günleri incele: bu günlerin yüzde kaçı yağışlı, ortak özellikleri neler?",
    "Rüzgâr hızının en yüksek olduğu on günü sırala ve o günlerde basınç ve yağış nasıldı, açıkla.",
    "Tabloyu iki yarıya böl ve iki dönemi sıcaklık, yağış ve nem açısından karşılaştır.",
    "Bir tarım danışmanı gibi yaz: bu verilere göre ekim, sulama ve hasat için en uygun dönemler hangileri?",
    "Bu verilerden çıkardığın sonuçların ne kadar güvenilir olduğunu tartış: veri eksikleri, sınırlar ve olası hatalar.",
  ],
  id: [
    "Buat tabel ringkasan bulanan dari pengukuran: untuk tiap bulan suhu rata-rata, tertinggi, dan terendah, total hujan, dan kelembapan rata-rata.",
    "Bandingkan hari hujan dengan hari kering: bagaimana tekanan, kelembapan, dan angin berbeda antara kedua kelompok? Jelaskan dengan angka.",
    "Temukan nilai pencilan dan kemungkinan kesalahan pengukuran dalam tabel; untuk masing-masing berikan tanggal, nilai, dan mengapa terlihat salah.",
    "Temukan periode hujan terpanjang dan periode kering terpanjang; berikan tanggal mulai dan berakhir serta pengukuran rata-ratanya.",
    "Temukan perubahan suhu dan tekanan harian terbesar dan jelaskan hubungannya dengan peristiwa cuaca.",
    "Bahas hubungan antara suhu dan kelembapan, tekanan dan hujan, serta angin dan hujan; tunjukkan yang kuat dan lemah dengan contoh hari.",
    "Bandingkan rata-rata menurut musim (dingin, semi, panas, gugur) dan jelaskan ciri tiap musim.",
    "Hitung rata-rata mingguan; sebutkan minggu terpanas, terdingin, terbasah, dan paling berangin beserta tanggalnya.",
    "Jelaskan iklim setempat dari pengukuran ini: menyerupai tipe iklim apa dan mengapa? Apa artinya untuk pertanian dan kehidupan sehari-hari?",
    "Dari tren 30 hari terakhir, buat perkiraan beralasan untuk minggu berikutnya.",
    "Sebutkan lima temuan paling menarik dari tabel dan dukung masing-masing dengan data.",
    "Ringkas analisis ini seperti laporan layanan cuaca: angka penting, tren, dan rekomendasi.",
    "Bahas rata-rata bergerak suhu 7 hari: periode penghangatan dan pendinginan tercepat yang mana?",
    "Temukan hari ketika tekanan turun tajam dan tunjukkan bagaimana hujan dan angin berubah pada hari sesudahnya.",
    "Untuk tiap bulan sebutkan hari terpanas dan terdingin beserta tanggalnya dan komentari rentangnya.",
    "Lihat hari dengan kelembapan di atas 85%: berapa bagian yang hujan, dan apa kesamaannya?",
    "Urutkan sepuluh hari paling berangin dan jelaskan bagaimana tekanan dan hujan pada hari-hari itu.",
    "Bagi tabel menjadi dua bagian dan bandingkan kedua periode untuk suhu, hujan, dan kelembapan.",
    "Tulis sebagai penasihat pertanian: dari pengukuran ini, periode mana yang paling cocok untuk menanam, irigasi, dan panen?",
    "Bahas seberapa andal kesimpulanmu dari pengukuran ini: celah, batas, dan kemungkinan kesalahan.",
  ],
  en: [
    "Build a monthly summary table from the readings: for each month the average, highest and lowest temperature, total rain and average humidity.",
    "Compare rainy days with dry days: how do pressure, humidity and wind differ between the two groups? Explain with numbers.",
    "Find the outliers and likely measurement errors in the table; for each give the date, the value and why it looks wrong.",
    "Find the longest rainy and the longest dry spells; give their start and end dates and their average readings.",
    "Find the largest day-to-day changes in temperature and pressure and explain how they relate to weather events.",
    "Discuss the relationships between temperature and humidity, pressure and rain, and wind and rain; show strong and weak ones with example days.",
    "Compare the averages by season (winter, spring, summer, autumn) and describe what marks each season.",
    "Compute weekly averages; name the warmest, coldest, wettest and windiest weeks with their dates.",
    "Describe the local climate from these readings: which climate type does it resemble and why? What does it mean for farming and daily life?",
    "From the trend of the last 30 days, make a reasoned forecast for the following week.",
    "List the five most interesting findings from the table and back each with the data.",
    "Summarise this analysis like a weather service report: key numbers, trends and recommendations.",
    "Discuss the 7-day moving average of temperature: which were the fastest warming and cooling periods?",
    "Find the days when pressure fell sharply and show how rain and wind changed on the days after.",
    "For each month list the warmest and coldest day with dates and comment on the spread.",
    "Look at the days with humidity above 85%: what share of them were rainy, and what do they have in common?",
    "Rank the ten windiest days and explain what pressure and rain were like on those days.",
    "Split the table into two halves and compare the two periods for temperature, rain and humidity.",
    "Write as a farming adviser: from these readings, which periods suit sowing, irrigation and harvest best?",
    "Discuss how reliable your conclusions from these readings are: gaps, limits and possible errors.",
  ],
};

const ceilDivBig = (a, b) => (a + b - 1n) / b;

/**
 * A multi-turn session's size, before its channel is bought. A bare open costs the miner's reservation rate × window
 * × tariff whatever is used; the channel settles at most min(rate, cap) × window G_n, and only as fast as the window
 * passes (min(rate, cap) × elapsed blocks), so the turns are spaced out. The window holds `turns` turns of about
 * `turnGn` each, then one turn timeout and a margin (the SDK starts no turn in a window's last turn timeout), within
 * maxBlocks (the runtime's longest bare window), maxWallBlocks (the longest session we run) and what maxEscrow pays.
 * { window, turns, escrow, targetGn, allowRate } or { reason: "escrow" | "slow_rate" | "no_rate", need }.
 */
export function planLongSession({
  rate, cap = null, turnGn, turns, tariff, maxBlocks, maxWallBlocks, turnBlocks, safetyBlocks = 40n, maxEscrow, minEscrow = 0n, minTurns = 2, maxTurns = 40,
}) {
  const allowRate = cap !== null && cap < rate ? cap : rate;
  if (rate <= 0n || allowRate <= 0n || tariff <= 0n || turnGn <= 0n) return { reason: "no_rate", need: 0n };
  const tail = turnBlocks + safetyBlocks;
  const blocksFor = (n) => ceilDivBig(BigInt(n) * turnGn, allowRate) + tail;
  const floorOf = (blocks) => rate * blocks * tariff;
  const costFor = (blocks) => maxBig(floorOf(blocks), minEscrow);
  const fitIn = (blocks) => (blocks > tail ? Number(((blocks - tail) * allowRate) / turnGn) : 0);
  const byTime = minBig(maxBlocks, maxWallBlocks);
  // The miner's minimum is paid whatever the window, so only a payment limit below it rules the miner out.
  const limit = maxEscrow < minEscrow ? 0n : minBig(byTime, maxEscrow / (rate * tariff));
  let n = Math.min(turns, fitIn(limit));
  if (n < minTurns) {
    const blocks = blocksFor(minTurns);
    return { reason: blocks > byTime ? "slow_rate" : "escrow", need: costFor(blocks) };
  }
  let window = blocksFor(n);
  // A minimum above this window's floor buys a longer window anyway: more turns for the same payment.
  const minBinding = minEscrow > floorOf(window);
  if (minBinding) {
    const paidFor = minBig(byTime, minEscrow / (rate * tariff));
    const more = Math.min(maxTurns, fitIn(paidFor));
    if (more > n) {
      n = more;
      window = blocksFor(n);
    }
  }
  return { window, turns: n, escrow: costFor(window), targetGn: BigInt(n) * turnGn, allowRate, minBinding: minEscrow > floorOf(window) };
}

/**
 * Formula order besar (31 Desember 2026): fee buka channel hampir sama untuk order kecil dan besar,
 * jadi satu order direncanakan besar sekalian. Ronde pertama kecil untuk membuktikan miner bekerja,
 * ronde berikutnya panjang, maksimum 15 ronde (mulai ronde ke-16 ada pemeriksaan acak tambahan),
 * target minimal 9.900.000 gN dan praktik maksimum sekitar 19.250.000 gN. Deposit yang dipilih
 * 0,5-1 FLOP: voucher order adalah yang terkecil antara yang diterima miner (85% deposit) dan
 * gN x 0,00000002, jadi deposit di atas itu tidak menambah voucher. Biaya buka maksimum 1,5 FLOP,
 * dan pembayaran ke miner harus memenuhi minimum refill 0,425 FLOP.
 */
export const BIG_ORDER = {
  minGn: 9900000n, maxGn: 19250000n, maxTurns: 15,
  firstTurnMaxGn: 270000n, turnGn: 1300000n,
  minEscrow: 500000000000000000n, maxEscrow: 1000000000000000000n,
  maxOpenFee: 1500000000000000000n, refillMinimum: 425000000000000000n,
  offerMinBlocksLeft: 45n, busyRetryMs: 10 * 60e3, closeResendMs: 30e3,
};

/** Rencana ronde order besar: berapa ronde (termasuk ronde pertama kecil) untuk mencapai target. */
export function planBigOrder({ firstTurnGn = BIG_ORDER.firstTurnMaxGn, turnGn = BIG_ORDER.turnGn, maxTurns = BIG_ORDER.maxTurns } = {}) {
  const first = BigInt(firstTurnGn) > BIG_ORDER.firstTurnMaxGn ? BIG_ORDER.firstTurnMaxGn : BigInt(firstTurnGn);
  const each = BigInt(turnGn);
  const cap = Math.min(Number(maxTurns), BIG_ORDER.maxTurns);
  if (each <= 0n || cap < 1) return { turns: 0, targetGn: 0n, ok: false };
  let turns = 1;
  let targetGn = first;
  while (targetGn < BIG_ORDER.minGn && turns < cap) { turns++; targetGn += each; }
  if (targetGn > BIG_ORDER.maxGn) targetGn = BIG_ORDER.maxGn;
  return { turns, targetGn, ok: targetGn >= BIG_ORDER.minGn };
}

/**
 * Gerbang order besar sebelum tanda tangan: null bila boleh dibuka, selain itu alasannya.
 * `available` adalah saldo bebas sebelum membuka; cadangan fee refund harus tertutup di luar
 * deposit dan fee buka, supaya channel yang gagal tetap bisa di-refund.
 */
export function bigOrderGate({ targetGn, escrow, openFee = 0n, refundFee = 0n, available = null }) {
  if (BigInt(targetGn) < BIG_ORDER.minGn) return "below_big_order";
  if (BigInt(escrow) < BIG_ORDER.minEscrow) return "escrow_below_big_order";
  if (BigInt(escrow) > BIG_ORDER.maxEscrow) return "escrow_above_big_order";
  if ((BigInt(escrow) * 85n) / 100n < BIG_ORDER.refillMinimum) return "payout_below_refill";
  if (BigInt(openFee) > BIG_ORDER.maxOpenFee) return "open_fee_above_big_order";
  if (available !== null && BigInt(available) < BigInt(escrow) + BigInt(openFee) + BigInt(refundFee)) return "refund_not_covered";
  return null;
}

/**
 * Offer boleh dipakai untuk order besar: batas ronde minimal 15, deposit yang diminta miner
 * (minEscrow) tidak melebihi batas per sesi `cap`, dan sisa masa berlaku minimal 45 blok dari
 * blok finalized terakhir. Channel hanya dibuka di atas offer bertanda tangan miner ini, dengan
 * deposit sebesar yang miner minta, supaya miner tidak menolak deposit yang tidak membayar
 * pertanyaannya. Urutan offer tidak diubah: index-0 mailbox adalah yang di-lease untuk kita.
 */
export function bigOrderOfferOk(signed, finalizedBlock, cap = BIG_ORDER.maxEscrow) {
  const o = signed?.offer ?? signed;
  if (!o || typeof o !== "object") return false;
  if (Number(o.maxTurns) < BIG_ORDER.maxTurns) return false;
  if (BigInt(o.minEscrow ?? 0n) > BigInt(cap)) return false;
  if (finalizedBlock !== null && finalizedBlock !== undefined && BigInt(o.expiry ?? 0n) - BigInt(finalizedBlock) < BIG_ORDER.offerMinBlocksLeft) return false;
  return true;
}

/**
 * Daftar hitam operator dari riwayat channel kita sendiri (terbaru dulu): operator dilewati
 * sekitar sehari bila >=2 order dibuka tetapi ronde pertama tidak pernah jalan, 3 timeout
 * inferensi berurutan, penyelesaian on-chain ditunda, atau channel tidak dikenali miner.
 * Entri: { end: "paid"|"unserved"|"timeout"|"late_settle"|"unknown_channel"|..., at }.
 */
export function operatorBlacklisted(history = [], nowMs = Date.now()) {
  const day = 24 * 3600e3;
  const recent = history.filter((x) => nowMs - Number(x.at ?? 0) < day);
  if (recent.filter((x) => x.end === "unserved").length >= 2) return "unserved_twice";
  let streak = 0;
  for (const x of recent) {
    if (x.end === "timeout") { streak++; if (streak >= 3) return "timeout_thrice"; }
    else if (x.end === "paid") streak = 0;
  }
  if (recent.some((x) => x.end === "late_settle")) return "late_settle";
  if (recent.some((x) => x.end === "unknown_channel")) return "unknown_channel";
  return null;
}

/**
 * Miner sibuk sebelum mulai menghitung: tunggu di channel yang sama dan coba lagi berkala
 * sampai 10 menit, jangan langsung refund. Sesudah permintaan terkirim dan koneksi putus,
 * permintaan tidak dikirim ulang; order ditutup berdasarkan ronde yang sudah selesai.
 */
export function busyRetryDecision({ busyBeforeStart, sentAlready, waitedMs }) {
  if (sentAlready) return "close_on_finished_turns";
  if (busyBeforeStart && waitedMs < BIG_ORDER.busyRetryMs) return "wait_and_retry";
  return "give_up";
}

/**
 * Attention work per context step (4·d_attn·n_layer, in G_n per million steps) of the models the network serves;
 * the per-token part is the catalog's price (≈ 2·P_active / 10⁹). Other models: price / 20000.
 */
const ATTENTION_PER_MILLION = [
  [/qwen3-coder-30b/i, 786n], [/qwen3-32b/i, 2097n], [/qwen3-14b/i, 819n], [/qwen3-8b/i, 590n], [/qwen3-4b/i, 590n], [/qwen3-1\.7b/i, 229n],
  [/qwen2\.5-32b/i, 1311n], [/qwen2\.5-14b/i, 983n], [/qwen2\.5-7b/i, 401n],
];

/**
 * G_n per token of the models the network serves (flop_meter: 2·P_active / 10⁹; the gateway catalog's and the model
 * registry's figures of 17–23 December 2026). For a miner the catalog does not price: until 0.1.29 every such miner was
 * planned at the 14B figure, so a 4B one showed twice the vouchers it can earn and got a window, and a payment, twice
 * what its turns need, and a 32B one a window too short for its turns.
 */
const GN_PER_TOKEN = [
  [/qwen3-coder-30b/i, 7n], [/qwen3\.8-27b/i, 52n], [/qwen3-32b/i, 66n], [/qwen3-14b/i, 30n], [/qwen3-8b/i, 17n], [/qwen3-4b/i, 9n], [/qwen3-1\.7b/i, 4n],
  [/qwen4-35b/i, 7n], [/deepseek-v4\.1/i, 33n],
];

/** G_n per token for `model` by its name (see GN_PER_TOKEN), or null for a model the table does not know. */
export function modelGnPerToken(model) {
  for (const [pattern, value] of GN_PER_TOKEN) if (pattern.test(String(model))) return value;
  return null;
}

/** Attention G_n per million context steps for `model` (see ATTENTION_PER_MILLION). */
export function attentionPerMillion(model, gnPerToken) {
  for (const [pattern, value] of ATTENTION_PER_MILLION) if (pattern.test(String(model))) return value;
  return (BigInt(gnPerToken) * 1000000n) / 20000n;
}

/**
 * One turn's G_n as the miner meters it (flop_meter: 2·P_active per token, plus attention over the context):
 * gnPerToken × (prompt + completion) + attention × (prompt²/2 + completion × prompt + completion²/2).
 */
export function turnGnEstimate({ gnPerToken, attention, promptTokens, completionTokens }) {
  const p = BigInt(promptTokens);
  const c = BigInt(completionTokens);
  const steps = (p * (p + 1n)) / 2n + c * p + (c * (c + 1n)) / 2n;
  return BigInt(gnPerToken) * (p + c) + ceilDivBig(BigInt(attention) * steps, 1000000n);
}

/**
 * The messages of the next turn: the table turn and its answer, then as many of the latest question–answer pairs
 * as fit in `budgetTokens` (the oldest go first), then the new question. `tokensOf(text)` estimates a text's tokens.
 */
export function turnMessages({ table, pairs, question, budgetTokens, tokensOf }) {
  const head = [{ role: "user", content: table.question }];
  if (typeof table.answer === "string") head.push({ role: "assistant", content: table.answer });
  const tail = { role: "user", content: question };
  let used = head.reduce((n, m) => n + tokensOf(m.content), 0) + tokensOf(question);
  const kept = [];
  for (let i = pairs.length - 1; i >= 0; i--) {
    const cost = tokensOf(pairs[i].question) + tokensOf(pairs[i].answer);
    if (used + cost > budgetTokens) break;
    used += cost;
    kept.unshift(pairs[i]);
  }
  const middle = kept.flatMap((p) => [{ role: "user", content: p.question }, { role: "assistant", content: p.answer }]);
  return { messages: [...head, ...middle, tail], tokens: used, dropped: pairs.length - kept.length };
}

/** A model's reply as conversation history: reasoning, leaked role lines and noise removed (see tidyReply), the text kept as written. */
export function historyText(text) {
  return tidyReply(withoutReasoning(text).replace(/^\s*(?:<\|im_start\|>)?assistant\s*(?::|\r?\n)\s*/i, ""));
}

/** The model identity a miner's signed info proof names (model_identity), as the SDK takes it; null if incomplete. */
export function identityFromWire(wire, hexToBytes) {
  if (!wire || typeof wire !== "object") return null;
  const hash = (v) => (typeof v === "string" && /^(?:0x)?[0-9a-fA-F]{64}$/.test(v) ? hexToBytes(v.startsWith("0x") ? v : `0x${v}`) : null);
  const strings = [wire.requested_slug, wire.registry_model, wire.registry_version, wire.backend_model_name];
  const modelHash = hash(wire.model_hash);
  const decodePolicyHash = hash(wire.decode_policy_hash);
  const measuredRoot = hash(wire.measured_root);
  if (!modelHash || !decodePolicyHash || !measuredRoot || !strings.every((s) => typeof s === "string") || strings.slice(0, 3).includes("")
    || !Number.isInteger(wire.precision) || wire.precision < 0 || wire.precision > 255) return null;
  return {
    requestedSlug: wire.requested_slug, registryModel: wire.registry_model, registryVersion: wire.registry_version,
    modelHash, precision: wire.precision, decodePolicyHash, measuredRoot, backendModelName: wire.backend_model_name,
  };
}

const MESSAGES = {
  id: {
    usage: `Kriptolia FLOP Agent {version}: membeli inference terverifikasi di FLOP Testnet dari wallet kamu sendiri.
Penggunaan: node kfa.mjs <perintah> [opsi]

Perintah:
  miners   Periksa dan urutkan miner (tidak membelanjakan apa pun, tidak perlu wallet)
  status   Saldo, jurnal, dan channel yang tertunda
  claim    Minta grant agent ke faucet (grant awal lebih dulu; lalu dua kali yang kamu bayarkan sejak grant terakhir, minimal 10 FLOP; harus ada sesi yang settle di antaranya)
  spend    Buka sesi berbayar dengan miner terbaik; channel yang macet di-refund sendiri
  recover  Periksa channel tertunda; refund yang sudah kedaluwarsa
  skip     Daftar miner yang tidak pernah dipilih alat ini (misalnya miner kamu sendiri): --add <alamat> menambah, --remove <alamat> menghapus; tanpa opsi menampilkan daftarnya

Opsi:
  --keystore <file>        flop-wallet-*.json dari DID Studio (wajib kecuali miners)
  --rpc <wss://...>         endpoint jaringan untuk terhubung (resmi bila dikosongkan; cadangan: wss://flop-testnet-rpc.publicnode.com)
  --budget <FLOP>           spend: maksimal yang dibayarkan ke miner dalam run ini (default 0.2)
  --per-session <FLOP>      spend: pembayaran per sesi (default 0.05)
  --max-per-session <FLOP>  maksimal per sesi; miner yang meminta lebih dilewati (default 0.5, minimal --per-session)
  --sessions <n>            spend: maksimal sesi (default 10)
  --model <slug>            hanya miner yang melayani model ini (misalnya qwen/qwen3-8b)
  --input-tokens <n>        spend: perkiraan panjang tabel data yang dikirim di tiap sesi (token); sebagian besar compute, jadi sebagian besar voucher, berasal dari sini (default 16000, maksimal 30000; 0 = tanpa tabel)
  --prompt "<teks>"         spend: prompt kamu sendiri (tidak ada tabel yang dikirim)
  --max-tokens <n>          spend: panjang balasan (default 1024; 256 dengan --turns)
  --turns <n>               spend: sesi multi-turn: satu channel, tabel lalu n pertanyaan dan jawaban, lalu channel ditutup dan dibayar (2–40; kami sarankan 12, atau 5 saat jaringan sangat sibuk). Compute jauh lebih banyak, jadi voucher lebih banyak, untuk pembayaran yang sama; satu sesi membayar maksimal --max-per-session dan memakan waktu maksimal sekitar 2 jam
  --parallel <n>            spend: dengan --turns: maksimal n sesi berdampingan, masing-masing di miner-nya sendiri (default 1, maksimal 5; kami sarankan 3). Compute lebih banyak dalam waktu yang sama; pembayaran dan fee per sesi tetap sama
  --long-window             spend: dengan --turns: window channel boleh sampai dua kali lebih panjang (maksimal 7200 blok, sekitar 3 jam; 3600 tanpanya). Turn lebih banyak untuk fee buka yang sama, jadi voucher per FLOP lebih banyak; sesi lebih lama dan bisa membayar lebih (--max-per-session harus menutupinya)
  --claim                   spend: minta ke faucet saat saldo menipis
  --allow-unproven          juga coba miner tanpa data FLOPScan atau tanpa sesi berbayar dalam 2 jam terakhir
  --skip-miner <alamat>    miners, spend: miner ini tidak pernah dipilih dalam run ini (beberapa alamat dengan koma). Untuk daftar permanen: skip --add <alamat>
  --all                     tampilkan setiap miner yang dilewati
  --retry-minutes <menit>     claim: selama faucet sibuk atau kosong, terus mencoba selama menit ini (maksimal 720)
  --new                     claim: membuang permintaan tersimpan dan menandatangani yang baru (bila permintaan berstatus "queued" berjam-jam dan tidak dibayar)
  --no-wait                 spend: jangan menunggu refund channel macet (jalankan recover nanti)
  --ignore-fees             spend: tetap belanja meski fee jaringan tinggi (tanpanya --yes tidak mulai)
  --ignore-busy             spend: tetap mulai meski jaringan sangat sibuk (sebagian besar sesi berakhir refund; secara default tidak mulai dengan --yes)
  --max-fee-multiplier <x>  spend: batas multiplier fee SDK (default 50; maksimal 100), bila kamu menerima fee tinggi
  --tip <FLOP>              spend, recover: tip yang ditambahkan ke pembukaan channel (default 0.1; 0 mematikannya, maksimal 1). Selama blok penuh transaksi tanpa tip tidak masuk; di atas ~0.05 tip tidak menambah prioritas. Refund mendapat maksimal 0.1
  --send                    recover: kirim (tanpanya hanya menampilkan)
  --wait                    recover: tunggu sampai bisa di-refund, lalu kirim
  --yes                     mulai tanpa bertanya
  --lang en                 output bahasa Inggris
  --lang tr                 output bahasa Turki
Fee transaksi bukan bagian dari budget dan berubah mengikuti beban jaringan; spend menampilkan fee buka channel dan refund sebelum mulai.
Alat ini memberi tahu bila ada versi baru (bertanya ke GitHub tiap 6 jam; KFA_NO_UPDATE_CHECK=1 mematikannya).
Prompt password menyembunyikan yang kamu ketik (atau pakai variabel lingkungan FLOP_KEY_PASSWORD).`,
    connecting: "Terhubung: {rpc}",
    wallet: "Wallet: {address}",
    balance: "Saldo: {free} FLOP (tersedia)",
    loadingMiners: "Memeriksa {count} miner (FLOPScan, endpoint, kapasitas chain); ini bisa memakan 1–2 menit...",
    loadingMinersLong: "Memeriksa {count} miner (endpoint, kapasitas chain, FLOPScan); ini bisa memakan 2–6 menit...",
    loadingMinersAgain: "Memeriksa lagi {count} miner terbaik dari pemeriksaan terakhir; ini memakan sekitar setengah menit...",
    githubFound: "Membaca {count} endpoint miner dari GitHub.",
    directoryFound: "Menambahkan {count} endpoint miner baru dari direktori komunitas (model besar).",
    skipActive: "Miner yang dilewati atas permintaanmu: {count} ({hit} di antaranya termasuk kandidat). Mereka tidak ditanya dan tidak dibayar.",
    badMinerAddress: "{name} menerima alamat miner: 48 karakter penuh, diawali 5 (diterima: {value}).",
    skipEmpty: "Daftar skip kamu kosong. Untuk menambah miner: node kfa.mjs skip --add <alamat miner>",
    skipHeader: "Daftar skip kamu ({count} miner). Alat ini tidak pernah memilih mereka (miners dan spend):",
    skipRow: "  {address}  (ditambahkan: {date})",
    skipAdded: "Ditambahkan: {address}",
    skipAlready: "Sudah ada di daftar: {address}",
    skipRemoved: "Dihapus dari daftar: {address}",
    skipNotListed: "Tidak ada di daftar: {address}",
    skipFile: "Daftar disimpan di komputer ini: {file}",
    skipOneAtATime: "skip: --add dan --remove tidak bisa dipakai dalam satu perintah; jalankan satu per satu.",
    skipUnreadable: "Daftar skip tidak bisa dibaca: {file}. Alat ini tidak memilih miner tanpanya, atau bisa memilih miner yang ingin kamu lewati. Hapus file-nya dan tambahkan miner lagi: node kfa.mjs skip --add <alamat miner>",
    githubFail: "GitHub tidak bisa dibaca ({error}); memakai daftar bawaan.",
    rankHeader: "Miner yang bisa dipakai (terbaik lebih dulu):",
    rankRow: "{i}. {host}  {model}  dibayar(2j) {paid}  di-refund {refunded}  terakhir dibayar {last}  antrean {inflight}  membayar {escrow} FLOP  skor {score}{note}",
    rankPlan: "  {turns} turn ~{min} menit, voucher ≈ {voucher}",
    cachedNote: " (cache FLOPScan)",
    flopscanDown: "FLOPScan tidak menjawab; memakai cache 30 menit terakhirnya, dan miner tanpa data tidak dibayar.",
    finalityWait: "Jaringan terlambat memfinalisasi blok (tertinggal {lag} blok); menunggu sebelum membuka channel...",
    finalityStuck: "Jaringan belum memfinalisasi blok selama {min} menit; tidak ada channel baru yang dibuka, demi keamanan. Coba lagi nanti.",
    minutesAgo: "{n} menit lalu",
    skippedHeader: "Dilewati:",
    skippedRow: "  {host}: {reason}",
    skippedSummary: "{n} miner dilewati: {parts}. Untuk melihat masing-masing, tambahkan --all ke perintah.",
    group_cap: "di atas batas per sesi",
    group_budget: "melebihi budget atau saldo",
    group_record: "tidak ada pembayaran atau banyak refund dalam 2 jam terakhir",
    group_busy: "penuh atau tidak tersedia",
    group_not_ready: "tidak siap",
    group_unreachable: "tidak terjangkau",
    group_no_data: "tidak ada data FLOPScan",
    group_model: "model lain",
    group_other: "lainnya",
    noMiner: "Tidak ada miner yang cocok untuk dibayar saat ini.",
    noMinerRetry: "Tidak ada miner yang cocok; memeriksa lagi dalam {sec} detik...",
    plan: "Rencana: maksimal {budget} FLOP ke miner, {per}–{max} FLOP per sesi (yang diminta miner), maksimal {sessions} sesi (fee terpisah). Mulai? (y/n) ",
    aborted: "Dibatalkan.",
    feeAbove: "Multiplier fee jaringan saat ini {now}. Kami tidak menyarankan belanja di atas 50x: tiap sesi sekarang membayar ~{open} FLOP untuk membuka channel-nya, dan ~{refund} FLOP lagi untuk refund bila gagal (di luar pembayaran; fee tidak menghasilkan voucher dan tidak dihitung untuk grant faucet).",
    feeAboveAsk: "Tetap lanjut? (y/n) ",
    feeAboveYes: "Dengan --yes alat ini tidak belanja di atas 50x. Untuk tetap belanja, tambahkan --max-fee-multiplier {max} ke perintah.",
    sessionStart: "[{n}] {host} · {model} · membayar {escrow} FLOP\n     Prompt: {prompt}",
    heartbeat: "     … {min} menit; channel: {state} (blok {block})",
    sessionOk: "[{n}] Selesai ✓ pembayaran settle ({paid} FLOP ke miner; compute diproses {gn} G_n, voucher ≈ {voucher}). Channel {channel}",
    sessionPosted: "[{n}] Balasan terverifikasi; pembayaran dalam masa tantangan (blok {until}). Lalu: recover --wait",
    reply: "     Balasan: {reply}",
    sessionFail: "[{n}] Sesi gagal: {error}",
    planLong: "Rencana: sesi multi-turn (sekitar {turns} turn masing-masing, maksimal {hours} jam), maksimal {max} FLOP per sesi, maksimal {budget} FLOP ke miner secara total, maksimal {sessions} sesi (fee terpisah). Mulai? (y/n) ",
    longStart: "[{n}] {host} · {model} · multi-turn: {turns} turn direncanakan · window {blocks} blok (maksimal ~{min} menit, perkiraan ~{run} menit) · membayar {escrow} FLOP · target ~{gn} G_n (voucher ≈ {voucher})",
    longTask: "     Tugas: {task}",
    longOpening: "     Membuka channel; mengirim pertanyaan pertama yang singkat...",
    bigOrderPlan: "     Formula order besar: target {gn} gN dalam maksimal {turns} ronde, ronde pertama kecil lalu ronde panjang; deposit dipilih 0,5-1 FLOP.",
    openFeeAboveBigOrder: "Fee buka channel {fee} FLOP di atas batas formula order besar 1,5 FLOP; sesi tidak dibuka. Tunggu fee jaringan turun.",
    offerNonceStop: "Offer yang sama sudah dipakai agent lain (OfferNonceUsed) dan fee buka terbakar. Run dihentikan total supaya kesalahan yang sama tidak terulang; periksa saldo sebelum menjalankan lagi.",
    longOpened: "     Channel terbuka ({channel}). Miner menjawab: {reply}",
    longWait: "     Menunggu ~{min} menit untuk turn {k}: channel membuka jatah compute-nya seiring waktu (blok {block} / {until}). Biarkan jendela ini terbuka.",
    longSend: "     Mengirim turn {k} (~{tokens} token)...",
    longTurn: "     Turn {k} ✓ {gn} G_n · total {total} G_n · voucher ≈ {voucher} · {sec} detik",
    longAnswer: "        Balasan: {reply}",
    longEndWindow: "     Window channel hampir berakhir; tidak ada turn baru.",
    longEndAllowance: "     Jatah compute channel habis; tidak ada turn baru.",
    longAway: "     Miner tidak menjawab saat ini ({detail}). Turn tidak diproses dan channel tetap terbuka: menunggu sampai ~{min} menit, lalu turn yang sama dikirim lagi.",
    longAwayBack: "     Miner menjawab lagi; lanjut.",
    longAwayClose: "     Miner tidak menjawab saat ini; menunggu sampai ~{min} menit agar channel bisa ditutup dan dibayar.",
    longEndAway: "     Miner tidak kembali; tidak ada turn baru. Channel ditutup untuk pekerjaan yang sudah dilakukan bila miner masih menerimanya.",
    longEndRetiring: "     Miner tidak menerima turn baru di channel ini (sedang menghentikannya); menutup channel untuk pekerjaan yang sudah dilakukan.",
    longEndDropped: "     Miner mengambil kembali kapasitas yang ditahannya untuk channel ini; channel tidak bisa lagi membayar, tidak ada turn baru.",
    longDropped: "[{n}] Miner mengambil kembali kapasitas channel: {turns} turn yang diproses ({gn} G_n) tidak akan dibayar, dan tidak menghasilkan voucher. {paid} FLOP yang terkunci di-refund saat window berakhir (~{min} menit): recover --send atau spend berikutnya melakukannya.",
    longEndNoCapacity: "     Kapasitas miner di chain tidak kembali; tidak ada turn baru.",
    longCapacityWait: "     Chain tidak menunjukkan kapasitas untuk miner saat ini (mungkin sedang diukur lagi), dan channel tidak bisa membayar tanpanya. Menunggu sampai ~{min} menit...",
    longCapacityBack: "     Kapasitas miner kembali; lanjut.",
    longEndTurns: "     Turn yang direncanakan selesai; channel ditutup begitu bisa membayar semuanya.",
    longEndStop: "     Berhenti diminta; tidak ada turn baru.",
    longEndSlow: "     Miner melambat (turn terakhir {sec} detik); menutup channel sekarang agar pekerjaan yang sudah dilakukan dibayar. Miner yang sibuk bisa memotong turn pada batas waktunya sendiri, dan turn yang terpotong membawa seluruh pembayaran sesi bersamanya.",
    longEndClosed: "     Channel tidak lagi terbuka; tidak ada turn baru.",
    longSettleWait: "     Menunggu ~{min} menit sebelum menutup: channel membayar compute yang diproses hanya seiring waktunya tiba (blok {block} / {until}). Biarkan jendela ini terbuka.",
    longClosing: "     Menutup channel; settlement miner bisa memakan beberapa menit...",
    longOk: "[{n}] Selesai ✓ sesi multi-turn ditutup: {turns} turn, compute diproses {gn} G_n, voucher ≈ {voucher}; {paid} FLOP ke miner. Channel {channel}",
    longOrphaned: "[{n}] Penutupan channel tidak bisa dikonfirmasi ({note}). {turns} turn, {gn} G_n diproses; bila miner men-settle-nya itu terhitung, kalau tidak jumlah yang terkunci di-refund saat window berakhir (~{min} menit): recover --send atau spend berikutnya melakukannya.",
    longTurnFail: "     Turn {k} gagal: {error}",
    longUnserved: "[{n}] Miner tidak melayani channel; pembayaran terkunci di dalamnya dan di-refund saat window berakhir (~{min} menit): recover --send atau spend berikutnya melakukannya.",
    longBelowMinimum: "[{n}] Miner tidak melayani pembayaran ini: dia meminta minimal {min} FLOP per channel (channel ini memegang {paid} FLOP; miner menaikkan minimumnya mengikuti fee jaringan). Pembayaran terkunci di channel dan bisa di-refund saat window berakhir (~{left} menit).",
    minLearnedServer: "     Minimum yang sama disimpan untuk {n} miner lain dari operator yang sama.",
    longOpenFail: "     Channel terbuka tetapi miner tidak melayaninya: {error}",
    longShrink: "     Miner menolak turn; memperpendek riwayat dan mencoba sekali lagi.",
    longEase: "     Miner melambat (turn terakhir {sec} detik); turn berikutnya lanjut dengan tabel lebih kecil agar aman dari batas waktunya.",
    longStopping: "Berhenti: channel ditutup begitu turn yang berjalan berakhir (sampai ~10 menit, sampai bisa membayar pekerjaan yang sudah dilakukan). Tekan Ctrl+C lagi untuk keluar seketika (lalu recover me-refund channel).",
    longFrozen: "Pembukaan channel sebelumnya belum final; tidak ada channel baru yang dibuka. Coba lagi dalam beberapa menit.",
    longNoOpen: "     Tidak ada channel yang dibuka ({error}); tidak ada yang dibayar, mencoba miner berikutnya.",
    longOldRecord: "     Tidak ada channel yang dibuka: catatan transaksi sebelumnya tidak bisa diselesaikan, karena node yang terhubung tidak lagi menyimpan blok masa itu. Tidak ada yang dibayar. Jalankan sekali lewat node yang menyimpan blok lama: tambahkan --rpc {rpc} di akhir perintah.",
    oldRecordSettled: "     Catatan pembukaan channel yang ditinggalkan run sebelumnya sudah diselesaikan: transaksi itu tidak pernah masuk blok, dan tidak ada yang dibayar.",
    longOpenUnconfirmed: "     Transaksi buka terkirim, tetapi jaringan terlambat memfinalisasi blok, jadi hasilnya tidak terkonfirmasi tepat waktu ({error}); miner tidak ditanya apa pun.",
    longSpendLate: "     Transaksi channel belum terfinalisasi dalam 120 detik (jaringan sibuk). Tidak menyerah: chain dipantau sampai masa hidup transaksi berakhir (~{sec} detik maksimal)…",
    longSpendLateUnread: "     Transaksi channel belum terfinalisasi dalam 120 detik (jaringan sibuk). Tidak menyerah: chain dipantau sampai masa hidup transaksi berakhir…",
    longSpendLanded: "     Transaksi terfinalisasi; sesi lanjut.",
    longUnconfirmed: "[{n}] Pembukaan channel tidak bisa dikonfirmasi; bukan salah miner, jaringan lambat. Bila channel terbuka, pembayaran tetap terkunci dan di-refund saat window berakhir (~{min} menit): recover --send atau spend berikutnya melakukannya.",
    unsignedSpend: "     Tidak ada channel yang dibuka: pandangan endpoint RPC tentang chain tertinggal saat ini, jadi SDK FLOP tidak menandatangani ({error}). Tidak ada yang terkirim dan tidak ada fee yang dibayar; mencoba lagi dalam {sec} detik.",
    unsignedStop: "Pandangan endpoint RPC tentang chain tertinggal {n} kali berturut-turut; tidak ada yang dibayar. Jalankan lagi dalam beberapa menit; bila terus terjadi, tambahkan --rpc {rpc} di akhir perintah untuk memakai endpoint lain.",
    longOpenFailedTx: "     Channel tidak bisa dibuka ({error}); tidak ada yang di-escrow, tetapi fee transaksi buka dibayar. Mencoba miner berikutnya.",
    longOpenDead: "     Channel tidak bisa dibuka: transaksinya tidak masuk blok tepat waktu, jaringan macet ({error}). Tidak ada yang dibayar; mencoba miner berikutnya.",
    longOpenSettling: "     Chain tidak menunjukkan channel. Menunggu sampai masa hidup transaksi buka berakhir (~{sec} detik); lalu hasil pastinya ditampilkan.",
    longOpenLost: "     Selesai: transaksi buka tidak masuk blok (jaringan macet), jadi tidak ada channel yang terbuka. Tidak ada yang dibayar; mencoba miner berikutnya.",
    longOpenedLate: "[{n}] Channel terbuka, tetapi konfirmasinya datang terlalu terlambat untuk memulai sesi; bukan salah miner, jaringan lambat. Pembayaran terkunci di channel dan di-refund saat window berakhir (~{min} menit): recover --send atau spend berikutnya melakukannya.",
    longNeedsTable: "--turns bekerja dengan tabel data; tidak bisa digabung dengan --prompt atau --input-tokens 0.",
    badTurns: "--turns menerima bilangan bulat dari 2 sampai {max} (diterima: {value}).",
    badParallel: "--parallel menerima bilangan bulat dari 1 sampai {max} (diterima: {value}).",
    parallelNeedsTurns: "--parallel hanya bekerja dengan sesi multi-turn: tambahkan juga --turns 12 ke perintah.",
    badLongWindow: "--long-window tidak menerima nilai: tulis saja --long-window (diterima: {value}).",
    longWindowNeedsTurns: "--long-window hanya bekerja dengan sesi multi-turn: tambahkan juga --turns 12 ke perintah.",
    longWindowOn: "Long window aktif: channel sesi boleh tetap terbuka sampai {blocks} blok (sekitar {hours} jam). Turn lebih banyak muat; sesi bisa membayar lebih, tetap maksimal --max-per-session.",
    planParallel: "Maksimal {n} sesi berjalan berdampingan, masing-masing di miner-nya sendiri. [1], [2]... di awal baris adalah nomor sesi.",
    parallelFinishing: "Tidak ada sesi baru yang akan dibuka; {n} sesi yang berjalan diselesaikan dan dibayar. Biarkan jendela ini terbuka.",
    longStoppingMany: "Berhenti: masing-masing dari {n} sesi yang berjalan ditutup begitu turn-nya berakhir (sampai ~10 menit, sampai bisa membayar pekerjaan yang sudah dilakukan). Tekan Ctrl+C lagi untuk keluar seketika (lalu recover me-refund channel).",
    sdkRecovery: "     Pemulihan SDK: {code} ({outcome})",
    openUnknown: "     Jaringan tidak memfinalisasi pembukaan channel tepat waktu; channel mungkin tetap terbuka. Alat ini memantaunya dan me-refund-nya saat kedaluwarsa.",
    minLearned: "     Miner ini meminta minimal {min} FLOP per sesi; alat ini mengingatnya selama 24 jam.",
    paymentPending: "     Miner membalas, tetapi pembayarannya di chain tidak bisa dikonfirmasi. Memantau channel: bila miner men-settle-nya itu terhitung, kalau tidak di-refund saat kedaluwarsa.",
    paymentLanded: "     Miner men-settle pembayaran di chain ✓ ({paid} FLOP ke miner). Dihitung selesai.",
    computeLanded: "     Compute diproses: {gn} G_n, voucher ≈ {voucher} (dari catatan FLOPScan).",
    cheapestHint: "Tidak ada miner yang cocok di bawah batas per sesi ({cap} FLOP). Yang termurah adalah {host}: {need} FLOP. Untuk mencobanya: --max-per-session {need}",
    channelSaved: "     Channel dicatat di jurnal: {channel}",
    channelAdopted: "Jurnal sesi SDK FLOP memiliki channel yang tidak diketahui jurnal alat ini: {channel} ({amount} FLOP). Ditambahkan ke channel tertunda; di-refund seperti yang lain begitu kedaluwarsa.",
    waitRefund: "     Menunggu refund: blok {block} / {until} (~{min} menit). Biarkan ini terbuka; bila kamu menutupnya, jalankan recover nanti.",
    waitChain: "     Channel belum ada di chain; memantau selama beberapa menit...",
    channelClosed: "     Channel ditutup; tidak ada yang tersisa terkunci.",
    paymentUnclear: "     Channel ditutup, tidak ada yang tersisa terkunci; FLOPScan belum menunjukkan apakah miner dibayar. Bila muncul nanti, alat ini menghitung sesi pada status, claim, atau spend berikutnya.",
    paymentLandedLater: "Pembayaran sesi sebelumnya muncul di FLOPScan ✓ (channel {channel}, {paid} FLOP ke miner); dihitung selesai.",
    longReply: "Catatan: --max-tokens {n} meminta balasan yang sangat panjang. SDK menunggu sampai ~4 menit (255 detik) untuk balasan miner; pada miner lambat sesi bisa timeout. 4096 atau kurang lebih aman.",
    refunded: "     Di-refund: {amount} FLOP (tx {tx})",
    finalized: "     Pembayaran terfinalisasi: {paid} FLOP ke miner (tx {tx})",
    refundLater: "     Refund nanti: node kfa.mjs recover --keystore <file> --wait",
    rpcError: "     Error jaringan: {error} (mencoba lagi)",
    lowBalance: "Saldo terlalu rendah: {free} FLOP; satu sesi membutuhkan ~{need} FLOP. Untuk faucet: --claim",
    budgetDone: "Budget tercapai: {spent} / {budget} FLOP.",
    claiming: "Meminta grant agent ke faucet...",
    faucetBusy: "     Faucet sibuk (tidak ada yang dibayar); mencoba lagi dengan nomor claim baru dalam {sec} detik ({attempt}/{max})...",
    faucetRetry: "     Faucet tidak bisa menjawab; mengirim permintaan yang sama lagi dalam {sec} detik ({attempt}/{max})...",
    faucetBusyFinal: "Faucet sibuk saat ini ({detail}); tidak ada yang dibayar. Jalankan claim lagi dalam beberapa jam, atau tambahkan --retry-minutes 180 ke perintah untuk terus mencoba lebih lama.",
    faucetBusyFinalPatient: "Tidak ada ruang di faucet sesudah {n} percobaan ({detail}); tidak ada yang dibayar. Coba lagi dalam beberapa jam.",
    claimingPatient: "Meminta grant agent ke faucet; selama sibuk, mencoba lagi selama {min} menit (Ctrl+C berhenti)...",
    claimPatientProgress: "     … percobaan {n}: faucet sibuk ({detail}); sekitar {left} menit lagi...",
    queueFull: "antrean penuh",
    capacityFull: "kapasitas penuh",
    faucetFullRetry: "     Faucet mencapai kapasitas dan claim tidak masuk (tidak ada yang dibayar); mengirim permintaan yang sama lagi dalam {sec} detik ({attempt}/{max})...",
    claimQueuedRetry: "     Claim ada di antrean faucet dan grant belum terkirim; bertanya lagi dengan permintaan yang sama dalam {sec} detik ({attempt}/{max}; tidak pernah dibayar dua kali)...",
    claimQueuedPatient: "     … percobaan {n}: claim ada di antrean faucet dan grant belum terkirim; bertanya lagi dengan permintaan yang sama (sekitar {left} menit lagi)...",
    claimTaken: "     Faucet menerima claim ke antreannya; hasilnya ditanyakan dengan receipt dan muncul begitu dibayar atau dibuang (tidak pernah dibayar dua kali)...",
    claimQueued: "Claim ada di antrean faucet; grant dikirim ke wallet ini saat gilirannya tiba. Jalankan claim lagi dalam beberapa menit: alat ini bertanya dengan permintaan yang sama dan menampilkan hasilnya (tidak pernah dibayar dua kali).",
    claimUnpaid: "     Faucet tidak bisa mengirim grant, tidak ada yang dibayar ({detail}); bertanya lagi dengan nomor claim baru...",
    claimDropped: "     Faucet membuang claim yang mengantre tanpa membayarnya; bertanya lagi dengan nomor claim baru...",
    claimHeld: "     Claim ada di antrean faucet, tetapi jawaban terakhirnya berbeda: {detail}. Grant mungkin tetap tiba; memantau saldo dan bertanya lagi dengan permintaan yang sama dalam {min} menit (sekitar {left} menit lagi)...",
    claimLastAnswer: "     Jawaban terakhir faucet: {detail}",
    claimDead: "     Selama {min} menit faucet menjawab status permintaan ini dengan HTTP 502 dan tidak pernah sekalipun mengatakan mengantre atau dibayar. Dalam panduan FLOP, 502 pada endpoint itu berarti \"grant tidak bisa dikirim, tandatangani permintaan baru\". Permintaan lama dibuang, yang baru sedang ditandatangani...",
    claimUnansweredPatient: "     Bila jawaban ini berlanjut, sesudah {limit} menit alat ini menghitung permintaan sebagai dibuang tanpa dibayar dan menandatangani yang baru sendiri.",
    claimUnanswered: "Catatan: selama {min} menit faucet menjawab status permintaan ini dengan HTTP 502; permintaan mungkin sudah dibuang tanpa dibayar. Bila ini berlanjut, alat ini membuang permintaan lama dan menandatangani yang baru sendiri (paling awal pada menit {limit}; jalankan claim lagi saja). Untuk melewati penantian, tambahkan --new ke perintah.",
    claimNewForced: "     Permintaan tersimpan dibuang (--new); yang baru sedang ditandatangani. Bila yang lama dibayar, grant-nya sudah ada di wallet kamu; membuang permintaan tidak mengambilnya kembali.",
    transferFailedRetry: "     Faucet tidak bisa mengirim grant (tidak ada yang dibayar); mencoba lagi dengan nomor claim baru dalam {sec} detik ({attempt}/{max})...",
    transferFailed: "Faucet tidak bisa mengirim grant; tidak ada yang dibayar. Jalankan claim lagi dalam beberapa menit.",
    signingHeld: "Faucet tidak mengirim grant ke siapa pun saat ini; tidak ada yang dibayar. Jalankan claim lagi nanti, atau tambahkan --retry-minutes 180: alat ini terus mencoba sampai faucet membayar lagi.",
    signingHeldRetry: "     Faucet tidak mengirim grant ke siapa pun saat ini (penahanan sementara; tidak ada yang dibayar); mengirim permintaan yang sama lagi dalam {sec} detik (sekitar {left} menit lagi)...",
    nonceRaised: "     Faucet meminta nomor claim yang lebih tinggi; mencoba lagi dengan yang baru...",
    rateLimitedPause: "     Faucet meminta kami melambat (HTTP 429); menunggu {min} menit, lalu mengirim permintaan yang sama lagi...",
    faucetUnreachableRetry: "     Tidak bisa menjangkau faucet ({detail}); mencoba lagi dalam {sec} detik...",
    faucetUnknownRetry: "     Jawaban faucet tidak jelas ({detail}); mengirim permintaan yang sama lagi dalam {sec} detik (tidak pernah dibayar dua kali)...",
    claimUnreachable: "Tidak bisa menjangkau faucet ({detail}); claim tidak terkirim dan tidak ada yang dibayar. Periksa koneksi internet kamu dan jalankan claim lagi.",
    keepAwake: "     Mac tidak akan tidur sampai ini selesai; biarkan tutupnya terbuka.",
    keepAwakeLong: "Mac tidak akan tidur sampai sesi multi-turn berakhir; biarkan tutupnya terbuka.",
    spendNotFinal: "Catatan: {n} pembayaran sesi belum final (masa tantangan masih terbuka). Grant 10 FLOP dari faucet membutuhkan pembayaran yang settle; saat masa berakhir, claim atau spend berikutnya memfinalisasinya sendiri (untuk menunggu sekarang: recover --wait).",
    needFinalSpend: "Tidak ada grant: faucet melihat kurang dari 0.425 FLOP pembayaran yang settle ke miner independen sejak grant terakhir kamu. Selesaikan sesi dengan spend lebih dulu (recover --wait untuk yang setengah jadi), lalu jalankan claim lagi dalam beberapa menit.",
    walletCap: "Wallet ini sudah mencapai batas grant faucet 24 jam. Claim berikutnya: {at} (jam komputer kamu).",
    faucetDailyCap: "Batas harian bersama faucet habis; tidak ada yang dibayar. Jalankan claim lagi sesudah {at} (jam komputer kamu); alat ini mengirim permintaan yang sama.",
    faucetBlocked: "Cloudflare di depan faucet memblokir koneksi ini ({detail}); claim tidak mencapai faucet. Mencoba lagi tidak membantu: coba sekali beberapa jam lagi; bila berlanjut, FLOP harus memperbaikinya (flop-labs/network #2203).",
    locale: "id-ID",
    rpcUnreachable: "Tidak bisa terhubung ke jaringan FLOP ({rpc}): sangat lambat atau tidak menjawab saat ini. Coba lagi dalam beberapa menit.",
    rpcWait: "     Koneksi ke jaringan FLOP terputus; menunggu kembali (sampai {min} menit)...",
    connectRetry: "     Tidak bisa terhubung; mencoba lagi dalam {sec} detik (sampai ~{min} menit)...",
    rpcTryBackup: "     {from} tidak menjawab; mencoba endpoint cadangan: {to}",
    rpcBackup: "     Terhubung lewat endpoint RPC cadangan: {rpc} (terbukti FLOP Testnet; transaksi ditandatangani di komputer ini, endpoint hanya meneruskannya)",
    rpcWrongChain: "     {rpc} melayani chain lain; tidak dipakai dalam run ini.",
    rpcNoise: "     (Koneksi ke jaringan FLOP terputus; alat ini terhubung lagi sendiri)",
    rpcBusy: "     (Titik koneksi publik FLOP sangat sibuk saat ini; alat ini menunggu sebentar dan bertanya lagi)",
    strayError: "     (Error tak terduga terjadi di latar belakang; alat ini lanjut: {error})",
    faucetEmptyRetry: "     Faucet kehabisan dana (operator FLOP mengisinya lagi); mengirim permintaan yang sama lagi dalam {min} menit, tidak pernah dibayar dua kali (sekitar {left} menit lagi)...",
    faucetEmpty: "Faucet kehabisan dana saat ini; membayar lagi begitu operator FLOP mengisinya (ini bukan batas harian). Permintaan yang sama disimpan. Untuk terus mencoba selama menunggu: claim --retry-minutes 720 (tidak pernah dibayar dua kali).",
    ipCapWait: "     Koneksi (IP) ini mencapai batas 3 grant per 24 jam; slot pertama bebas sekitar {at}. Menunggu sampai saat itu, lalu mengirim permintaan yang sama...",
    ipCap: "Koneksi (IP) ini mencapai batas 3 grant per 24 jam (setiap wallet pada koneksi terhitung). Slot pertama bebas sekitar {at}; jalankan claim saat itu, atau tunggu dengan --retry-minutes. Permintaan yang sama disimpan.",
    ipCapWaitRetry: "     Koneksi (IP) ini mencapai batas 3 grant per 24 jam; mengirim permintaan yang sama lagi dalam {min} menit...",
    ipCapLater: "Koneksi (IP) ini mencapai batas 3 grant per 24 jam (setiap wallet pada koneksi terhitung). Jalankan claim lagi dalam beberapa jam, atau tunggu dengan --retry-minutes. Permintaan yang sama disimpan.",
    minerCooledDown: "     {host} tidak mengakui channel; dilewati selama 6 jam.",
    minerCooledDownSlow: "     {host} mengakui terlambat atau tidak siap; dilewati selama 6 jam.",
    minerCooledDownUnserved: "     {host} tidak melayani channel yang dibuka untuknya; dilewati selama 6 jam.",
    minerCooledDownCut: "     {host} memotong turn; dilewati selama 6 jam.",
    minerCooledDownAway: "     {host} berhenti menjawab; dilewati selama 6 jam.",
    minerCooledDownDropped: "     {host} mengambil kembali kapasitas channel terbuka; dilewati selama 6 jam.",
    minerCooledDownSlowTurn: "     {host} sangat lambat; dilewati selama 6 jam agar sesi berikutnya pergi ke miner lain.",
    minersCooling: "Melewati {n} miner yang meninggalkan channel tanpa diakui dalam 6 jam terakhir, atau berbagi server dengan salah satunya.",
    promptData: "{question} (+ tabel data ~{tokens} token)",
    capacityGone: "     {host} penuh sebelum pembukaan (tidak ada kapasitas bebas tersisa di chain); pindah ke miner berikutnya, tidak ada yang dibayar.",
    errorDetail: "     Detail ({stage}): {detail}",
    badInputTokens: "--input-tokens maksimal {max} (diberikan: {value}).",
    reason_overbooked: "kelebihan pesanan (dalam sejam terakhir {detail} channel terbuka tanpa kapasitas)",
    reason_swamped: "kewalahan ({detail} channel terakhirnya masih terbuka)",
    reason_stalled: "tampak berhenti bekerja (terakhir dibayar {detail} menit lalu, channel-nya menunggu)",
    reason_turned_away: "menolak channel terakhir yang dibuka dengan pembayaran sekitar ini ({detail})",
    reason_fleet_away: "miner operator yang sama menolak channel terakhir yang dibuka dengan pembayaran sekitar ini ({detail})",
    operatorCooledDown: "     {n} miner lain di server yang sama juga dilewati selama 6 jam.",
    walletBusy: "Perintah kfa lain sedang berjalan dengan wallet ini ({command}, PID {pid}). Bila keduanya menulis jurnal sekaligus, catatan bisa hilang; jalankan ini lagi begitu berakhir (atau tekan Ctrl+C di jendela itu lebih dulu).",
    walletBusyStatus: "Catatan: perintah lain sedang berjalan dengan wallet ini saat ini ({command}, PID {pid}); ini hanya membaca.",
    claimLanded: "Grant mencapai wallet ini: +{amount} FLOP (claim mengantre; terlihat di saldo tanpa menunggu jawaban faucet).",
    claimAlreadyPaid: "Grant permintaan ini tiba lebih awal (saldo tidak berubah); mengirim permintaan baru untuk belanja terakhir...",
    rpcLost: "Tidak ada koneksi ke jaringan FLOP untuk waktu yang lama ({rpc}). Jalankan perintah lagi begitu kembali; untuk channel setengah jadi jalankan recover --wait lebih dulu.",
    badFeeCeiling: "--max-fee-multiplier membutuhkan angka dari 1 sampai {max}, misalnya 100 (diberikan: \"{value}\").",
    feeCapHint: "Untuk tetap belanja, tambahkan --max-fee-multiplier {max} ke perintah; fee sekarang ~{session} FLOP per sesi (di luar pembayaran).",
    feeCapHintPlain: "Untuk tetap belanja, tambahkan --max-fee-multiplier {max} ke perintah (fee tinggi; di luar pembayaran).",
    faucetLimitedFor: "Faucet membatasi koneksi ini sebentar (HTTP 429, terlalu banyak permintaan). Jalankan claim sekali dalam {min} menit; alat ini mengirim permintaan yang sama.",
    faucetLimited: "Faucet membatasi koneksi ini sebentar (HTTP 429, terlalu banyak permintaan). Tunggu 15–30 menit, lalu jalankan claim sekali; alat ini mengirim permintaan yang sama.",
    claimOk: "Faucet menerima: {amount} FLOP (tx {tx})",
    claimFail: "Faucet menolak: {error}",
    claimUnknown: "Hasil faucet tidak diketahui ({detail}). Permintaan yang sama (nonce {nonce}) dikirim lagi pada claim berikutnya; jalankan claim lagi dalam beberapa jam.",
    tooManyFails: "{n} sesi gagal berturut-turut; jaringan atau miner mungkin sangat sibuk saat ini. Berhenti agar fee tidak terbuang; coba lagi dalam 30–60 menit.",
    tooManyFree: "{n} channel berturut-turut tidak bisa dibuka; tidak ada yang memakan pembayaran atau fee. Blok penuh dan tip kamu terlalu rendah untuk masuk: tambahkan --tip {more} ke perintah dan coba lagi.",
    tooManyFreeTipped: "{n} channel berturut-turut tidak bisa dibuka; tidak ada yang memakan pembayaran atau fee. Jaringan sangat sibuk saat ini; tip kamu cukup, dan yang lebih tinggi tidak memajukan pembukaan. Coba lagi dalam 30–60 menit; bila terus terjadi, tambahkan --rpc {rpc} ke perintah untuk memakai endpoint lain.",
    tooManyUnsent: "{n} channel berturut-turut tidak bisa dibuka; tidak ada yang terkirim ke jaringan, jadi tidak ada pembayaran atau fee yang keluar dari wallet. Node yang terhubung atau miner mungkin masalahnya: coba lagi dalam beberapa menit; bila terus terjadi, tambahkan --rpc {rpc} di akhir perintah untuk memakai endpoint lain.",
    congested: "Jaringan sangat sibuk saat ini: hanya {pct}% channel yang dibuka ke miner dalam 2 jam terakhir yang dibayar ({paid} dibayar, {bad} gagal; FLOPScan). Pada saat seperti itu sebagian besar sesi berakhir refund dan fee jaringan hilang; kami sarankan mencoba lagi dalam 30–60 menit.",
    congestedAsk: "Tetap lanjut? (y/n)",
    congestedYes: "Dengan --yes tidak mulai selama jaringan sesibuk ini (untuk tetap mencoba, tambahkan --ignore-busy).",
    summary: "Ringkasan: {ok} sesi selesai, {fail} gagal. Terbelanja: {spent} FLOP. Fee jaringan: ~{fees} FLOP. Saldo: {before} → {after} FLOP.",
    summaryLocked: "{amount} FLOP terkunci di {n} channel yang belum selesai: bisa di-refund begitu window berakhir (recover --send atau spend berikutnya; selama fee refund di atas jumlahnya, menunggu fee turun).",
    summaryReturned: "Sementara itu {amount} FLOP kembali dari channel sebelumnya (di saldo, tidak dihitung dalam fee).",
    summaryUnasked: "Sementara itu ~{amount} FLOP tiba di wallet (kemungkinan besar grant faucet yang masih mengantre; tidak dihitung dalam fee).",
    summaryCompute: "Compute diproses: {gn} G_n, voucher ≈ {voucher}. Voucher mengikuti compute yang diproses, bukan jumlah yang dibayar (sejak upgrade jaringan 16 Desember); grant faucet adalah dua kali pembayaran.",
    recoverNone: "Tidak ada channel tertunda.",
    recoverRow: "{channel} ({status}): {action}",
    recoverDryRun: "     Siap dikirim. Untuk mengirim: --send",
    interrupted: "Berhenti. Channel terbuka apa pun dicatat di jurnal: node kfa.mjs recover --keystore <file> --wait",
    journal: "Jurnal: {settled} sesi selesai (total {spent} FLOP), {open} channel tertunda.",
    pendingRow: "  {channel} · {status} · {host} · {at}",
    faucetPending: "Faucet: ada permintaan dengan hasil tidak diketahui (nonce {nonce}); claim mengulanginya.",
    needKeystore: "--keystore wajib: file flop-wallet-*.json dari DID Studio.",
    errorPrefix: "error: ",
    runtimeIncompatible: "FLOP meng-upgrade jaringan dan versi alat ini ({version}) tidak bisa bekerja dengannya. Perbarui alatnya (langkah 9 panduan): https://github.com/kriptolia/flop-agent/blob/main/GUIDE.md#9-updating",
    updateAvailable: "Versi baru keluar: {latest} (kamu punya {current}). Untuk memperbarui, lihat langkah 9 panduan: https://github.com/kriptolia/flop-agent/blob/main/GUIDE.md#9-updating",
    feeNow: "Fee jaringan saat ini: ~{open} FLOP untuk membuka channel (tiap sesi), ~{refund} FLOP lagi untuk refund bila sesi gagal (di luar pembayaran).",
    feeHigh: "Fee jaringan sangat tinggi saat ini: fee satu sesi melebihi seperempat pembayarannya. Lebih baik belanja begitu fee turun.",
    feeHighYes: "Dengan --yes, tidak ada belanja yang dimulai selama fee setinggi ini. Untuk tetap belanja, tambahkan --ignore-fees ke perintah.",
    feeRose: "Fee jaringan naik (~{session} FLOP per sesi); belanja berhenti. Jalankan lagi begitu fee turun (atau tambahkan --ignore-fees).",
    feeCap: "Multiplier fee jaringan saat ini {now}; SDK FLOP tidak membuka sesi baru di atas {max}. Tidak ada sesi yang dibuka dan tidak ada yang dibayar. Jalankan lagi begitu fee turun.",
    badOption: "Opsi tidak dikenal: {names}. Periksa ejaannya; nama opsi diawali dua tanda hubung (misalnya --max-per-session 3). Semua opsi: node kfa.mjs --help",
    badExtra: "Perintah memiliki kata yang tidak dipahami alat ini: {words}. Setiap nama opsi diawali dua tanda hubung dan menerima satu nilai (misalnya --budget 5); letakkan teks --prompt dalam tanda kutip.",
    badAmount: "Tulis jumlah FLOP untuk {name}, misalnya 3 atau 0.9 (diterima \"{value}\").",
    badTip: "--tip menerima jumlah FLOP dari 0 sampai {max}, misalnya 0.3 (diterima \"{value}\").",
    tipNote: "Tip: {tip} FLOP ditambahkan ke pembukaan channel (di luar fee jaringan). Selama blok penuh transaksi tanpa tip tidak masuk; tip di atas ~{enough} FLOP tidak memajukannya. Untuk mengubahnya tambahkan misalnya --tip 0.2 ke perintah, untuk mematikannya --tip 0.",
    tipOff: "Tip mati (--tip 0): selama blok penuh, transaksi mungkin tidak masuk blok.",
    badInt: "Tulis bilangan bulat positif untuk {name}, misalnya 5 (diterima \"{value}\").",
    passwordPrompt: "Password wallet (DID) (tersembunyi): ",
    badPassword: "Tidak bisa membuka wallet: password salah atau file rusak.",
    walletMissing: "File wallet tidak ditemukan: {path}. Ganti flop-wallet-XXXX.json dalam perintah dengan nama file kamu sendiri. Termudah: seret file ke jendela terminal; itu menulis path lengkapnya untukmu.",
    walletNotKeystore: "Ini bukan file wallet FLOP: {path}. Pakai file flop-wallet-….json dari \"Download wallet file\" pada langkah 2 DID Studio (bukan cadangan technocore-identity-….json).",
    action_wait: "menunggu (blok {until})",
    action_wait_chain: "belum ada di chain, menunggu",
    action_timeout: "bisa di-refund (timeout)",
    action_expireForceOpen: "bisa di-refund (expireForceOpen)",
    action_finalize: "pembayaran bisa difinalisasi (finalize)",
    action_done: "ditutup",
    action_unknown: "keadaan tidak diketahui, periksa manual",
    action_uneconomic: "fee refund terlalu tinggi untuk isi channel; dikirim begitu fee turun",
    refundUneconomic: "     Fee refund sekarang (~{fee} FLOP) terlalu tinggi untuk isi channel ({amount} FLOP); tidak ada refund yang terkirim. Uang menunggu di channel; recover --send mengambilnya kembali begitu fee turun.",
    refundUnconfirmed: "     Refund terkirim, tetapi jaringan terlambat memfinalisasi blok dan hasilnya tidak terlihat (channel {channel}); perintah berikutnya melihat lagi.",
    refundsUneconomic: "     {n} channel sebelumnya memegang total {amount} FLOP: fee refund sekarang (~{fee} FLOP) terlalu tinggi untuk isi masing-masing, jadi tidak ada refund yang terkirim. Uang tetap di channel; recover --send mengambilnya kembali begitu fee turun.",
    state_Open: "terbuka",
    state_PendingAck: "menunggu pengakuan miner",
    state_Settling: "pembayaran settle",
    state_Closed: "ditutup",
    state_none: "tidak ada di chain",
    state_unknown: "menyiapkan",
    reason_inactive: "tidak aktif",
    reason_blacklisted: "daftar hitam",
    reason_no_calibration: "tidak ada kalibrasi",
    reason_unavailable: "tidak tersedia",
    reason_no_flopscan: "tidak ada data FLOPScan",
    reason_mostly_refunded: "sesi dibayar/gagal dalam 2 jam terakhir {detail}",
    reason_no_proof: "tidak ada proof",
    reason_timeout: "tidak ada jawaban (timeout)",
    reason_unreachable: "tidak terjangkau",
    reason_proof_http: "endpoint menjawab HTTP {detail}",
    reason_proof_too_large: "jawaban endpoint terlalu besar",
    reason_bad_proof: "jawaban endpoint tidak terbaca",
    reason_wrong_network: "jaringan lain",
    reason_endpoint_of_another_account: "endpoint milik akun lain",
    reason_not_ready: "tidak siap",
    reason_no_model: "tidak melaporkan model",
    reason_other_model: "melayani model lain ({detail})",
    reason_no_cap: "tidak ada kapasitas",
    reason_fully_reserved: "kapasitas terpesan penuh",
    reason_too_many_reservations: "terlalu banyak reservasi terbuka",
    reason_no_capacity: "kapasitas tidak cukup",
    reason_escrow_above_cap: "membutuhkan minimal {detail} FLOP (di atas batas per sesi)",
    reason_slow_rate: "laju channel lambat: bahkan dua turn tidak muat dalam sesi terpanjang",
    reason_below_big_order: "rencana order di bawah 9.900.000 gN (formula order besar: order kecil tidak dibuka)",
    reason_no_rate: "tidak ada laju kapasitas untuk dibaca",
    reason_no_identity: "proof-nya tidak memiliki identitas model atau kunci sesi",
    reason_over_budget: "di atas sisa budget ({detail} FLOP)",
    reason_low_balance: "saldo terlalu rendah ({detail} FLOP)",
    reason_no_recent_paid: "tidak ada sesi berbayar dalam 2 jam terakhir",
  },
  tr: {
    usage: `Kriptolia FLOP Agent {version}: FLOP Testnet'te kendi cüzdanınla doğrulanmış inference satın alır.
Kullanım: node kfa.mjs <komut> [seçenekler]

Komutlar:
  miners   Miner'ları kontrol edip sıralar (para harcamaz, cüzdan gerekmez)
  status   Bakiye, kayıt defteri ve bekleyen kanallar
  claim    Faucet'ten agent hibesi ister (ilk seferde başlangıç hibesi; sonra son hibeden beri ödediğinin 2 katı, en az 10 FLOP; arada ödemesi kesinleşmiş bir oturum gerekir)
  spend    En uygun miner'la ödemeli oturumlar açar; takılan kanalı kendisi iade eder
  recover  Bekleyen kanalları kontrol eder; süresi dolanı iade eder
  skip     Aracın hiç seçmeyeceği miner'ların listesi (ör. kendi madencin): --add <adres> ekler, --remove <adres> çıkarır; seçeneksiz yazınca listeyi gösterir

Seçenekler:
  --keystore <dosya>        DID Studio'dan indirilen flop-wallet-*.json (miners dışında gerekli)
  --rpc <wss://...>         bağlanılacak ağ ucu (yazmazsan resmî uç; yedek: wss://flop-testnet-rpc.publicnode.com)
  --budget <FLOP>           spend: miner'lara ödenecek toplam üst sınır (varsayılan 0.2)
  --per-session <FLOP>      spend: oturum başına ödeme (varsayılan 0.05)
  --max-per-session <FLOP>  oturum başına en çok; miner'ın istediği tutar bunu aşarsa atlanır (varsayılan 0.5; en az --per-session kadar)
  --sessions <n>            spend: en çok oturum (varsayılan 10)
  --model <slug>            yalnız bu modeli sunan miner'lar (ör. qwen/qwen3-8b)
  --input-tokens <n>        spend: her oturumda gönderilen veri tablosunun yaklaşık uzunluğu (token); hesaplamanın, yani voucher'ın çoğu buradan gelir (varsayılan 16000, en çok 30000; 0 = tablo yok)
  --prompt "<metin>"        spend: kendi sorun (tablo gönderilmez)
  --max-tokens <n>          spend: yanıt uzunluğu (varsayılan 1024; --turns ile 256)
  --turns <n>               spend: çok turlu oturum: tek kanalda tablo ve ardından n soru-cevap, sonra kanal kapatılıp ödetilir (2–40; 12 öneriyoruz, ağ çok yoğunken 5). Aynı ödemeyle çok daha fazla hesaplama, yani voucher; oturum ödemesi --max-per-session ile sınırlı, bir oturum en çok ~2 saat sürer
  --parallel <n>            spend: --turns ile: aynı anda en çok n oturum, her biri ayrı bir miner'da (varsayılan 1, en çok 5; 3 öneriyoruz). Aynı sürede daha çok hesaplama; ödeme ve ücret oturum başına aynı kalır
  --long-window             spend: --turns ile: kanal penceresi iki katına kadar uzar (en çok 7200 blok, ~3 saat; yazmazsan 3600). Aynı açılış ücretine daha çok tur sığar, yani FLOP başına daha çok voucher; oturum daha uzun sürer ve ödemesi büyüyebilir (--max-per-session yetmeli)
  --claim                   spend: bakiye azalınca faucet'ten iste
  --allow-unproven          FLOPScan verisi olmayan ya da son 2 saatte ödeme almamış miner'ları da dene
  --skip-miner <adres>      miners, spend: bu miner bu çalıştırmada hiç seçilmez (virgülle birkaç adres yazılabilir). Kalıcı liste için: skip --add <adres>
  --all                     elenen miner'ları tek tek göster
  --retry-minutes <dk>      claim: faucet meşgul ya da boşken bu kadar dakika boyunca tekrar dener (en çok 720)
  --new                     claim: kayıtlı eski talebi bırakır, yeni bir talep imzalar (talep saatlerdir "sırada" kalıp ödenmiyorsa)
  --no-wait                 spend: takılan kanalın iadesini bekleme (sonra recover)
  --ignore-fees             spend: ağ ücretleri yüksekken de harca (normalde --yes ile başlamaz)
  --ignore-busy             spend: ağ çok yoğunken de başla (oturumların çoğu iadeyle biterken; normalde --yes ile başlamaz)
  --max-fee-multiplier <x>  spend: SDK'nın ücret çarpanı sınırı (varsayılan 50, en çok 100); yüksek ücreti kabul ediyorsan yükselt
  --tip <FLOP>              spend, recover: kanal açma işlemine eklenen bahşiş (varsayılan 0.1; 0 kapatır, en çok 1). Bloklar doluyken bahşişsiz işlem bloğa giremiyor; ~0.05'in üstü önceliği artırmaz. İadeye en çok 0.1 eklenir
  --send                    recover: iadeyi gönder (yoksa yalnız gösterir)
  --wait                    recover: süre dolana kadar bekleyip iadeyi gönder
  --yes                     onay sormadan başla
  --lang en                 İngilizce çıktı
İşlem ücretleri bütçeye dahil değildir ve ağın yoğunluğuna göre değişir; spend başlamadan kanal açma ve iade ücretini gösterir.
Yeni sürüm çıkınca araç haber verir (GitHub'a 6 saatte bir bakar; kapatmak için KFA_NO_UPDATE_CHECK=1).
Parola sorulduğunda yazarken görünmez (ya da FLOP_KEY_PASSWORD ortam değişkeni).`,
    connecting: "Ağa bağlanılıyor: {rpc}",
    wallet: "Cüzdan: {address}",
    balance: "Bakiye: {free} FLOP (kullanılabilir)",
    loadingMiners: "{count} miner kontrol ediliyor (FLOPScan, uç nokta, zincir kapasitesi); 1–2 dakika sürebilir...",
    loadingMinersLong: "{count} miner kontrol ediliyor (uç nokta, zincir kapasitesi, FLOPScan); 2–6 dakika sürebilir...",
    loadingMinersAgain: "Son taramanın en iyi {count} miner'ı yeniden kontrol ediliyor; yarım dakika kadar sürer...",
    githubFound: "GitHub'dan {count} miner adresi okundu.",
    directoryFound: "Topluluk miner rehberinden {count} yeni miner adresi eklendi (büyük modeller).",
    skipActive: "İsteğinle atlanan miner: {count} adres ({hit} tanesi aday listesindeydi). Bunlara istek gönderilmez, ödeme yapılmaz.",
    badMinerAddress: "{name} için geçerli bir miner adresi yaz: 5 ile başlayan 48 karakterlik adres, eksiksiz (yazılan: {value}).",
    skipEmpty: "Atlama listen boş. Eklemek için: node kfa.mjs skip --add <miner adresi>",
    skipHeader: "Atlama listen ({count} miner). Araç bunları hiç seçmez (miners ve spend):",
    skipRow: "  {address}  (eklendi: {date})",
    skipAdded: "Eklendi: {address}",
    skipAlready: "Zaten listede: {address}",
    skipRemoved: "Listeden çıkarıldı: {address}",
    skipNotListed: "Listede yok: {address}",
    skipFile: "Liste bu bilgisayarda tutulur: {file}",
    skipOneAtATime: "skip: --add ve --remove aynı komutta kullanılamaz; ayrı ayrı çalıştır.",
    skipUnreadable: "Atlama listesi okunamadı: {file}. Araç bu listeyi okuyamadan miner seçmez, yoksa atlamasını istediğin miner'ı seçebilirdi. Dosyayı sil ve miner'ları yeniden ekle: node kfa.mjs skip --add <miner adresi>",
    githubFail: "GitHub okunamadı ({error}); paketteki liste kullanılıyor.",
    rankHeader: "Uygun miner'lar (en iyi önce):",
    rankRow: "{i}. {host}  {model}  PAID(2sa) {paid}  iade {refunded}  son ödeme {last}  kuyruk {inflight}  ödeme {escrow} FLOP  puan {score}{note}",
    rankPlan: "  {turns} tur ~{min} dk, voucher ≈ {voucher}",
    cachedNote: " (FLOPScan önbelleği)",
    flopscanDown: "FLOPScan şu an yanıt vermiyor; son 30 dakikanın önbelleği kullanılıyor, verisi olmayan miner'a ödeme yapılmıyor.",
    finalityWait: "Ağ blokları geç kesinleştiriyor (fark {lag} blok); kanal açmadan önce bekleniyor...",
    finalityStuck: "Ağ {min} dakikadır blokları kesinleştirmiyor; güvenlik için yeni kanal açılmadı. Biraz sonra tekrar deneyin.",
    minutesAgo: "{n} dk önce",
    skippedHeader: "Elenenler:",
    skippedRow: "  {host}: {reason}",
    skippedSummary: "Elenen {n} miner: {parts}. Tek tek görmek için komutun sonuna --all ekle.",
    group_cap: "oturum sınırının üstünde",
    group_budget: "bütçe ya da bakiye yetmiyor",
    group_record: "son 2 saatte ödeme yok ya da çok iade",
    group_busy: "dolu ya da müsait değil",
    group_not_ready: "hazır değil",
    group_unreachable: "ulaşılamıyor",
    group_no_data: "FLOPScan verisi yok",
    group_model: "başka model",
    group_other: "diğer",
    noMiner: "Şu an ödeme yapılabilecek uygun miner yok.",
    noMinerRetry: "Uygun miner yok; {sec} sn sonra tekrar bakılacak...",
    plan: "Plan: miner'lara en çok {budget} FLOP, oturum başı {per}–{max} FLOP (miner'ın istediği kadar), en çok {sessions} oturum (ücretler ayrı). Başlansın mı? (e/h) ",
    aborted: "İptal edildi.",
    feeAbove: "Ağ ücreti çarpanı şu an {now}. 50 katın üstünde harcamayı tavsiye etmiyoruz: şu an her oturumda kanal açma ~{open} FLOP, oturum olmazsa iade ~{refund} FLOP daha ücret ödenir (ödemeye ek; ücret voucher'a da faucet hibesine de sayılmaz).",
    feeAboveAsk: "Yine de devam edilsin mi? (e/h) ",
    feeAboveYes: "--yes ile çalışırken araç 50 katın üstünde harcamaz. Yine de harcamak için komutun sonuna --max-fee-multiplier {max} ekle.",
    sessionStart: "[{n}] {host} · {model} · ödeme {escrow} FLOP\n     Soru: {prompt}",
    heartbeat: "     … {min} dk; kanal: {state} (blok {block})",
    sessionOk: "[{n}] Tamam ✓ ödeme kesinleşti (miner'a {paid} FLOP; işlenen hesaplama {gn} G_n, voucher ≈ {voucher}). Kanal {channel}",
    sessionPosted: "[{n}] Yanıt doğrulandı; ödeme itiraz süresinde (blok {until}). Sonra: recover --wait",
    reply: "     Yanıt: {reply}",
    sessionFail: "[{n}] Oturum olmadı: {error}",
    planLong: "Plan: çok turlu oturumlar (her biri yaklaşık {turns} tur, en çok {hours} saat), oturum başı en çok {max} FLOP, miner'lara toplam en çok {budget} FLOP, en çok {sessions} oturum (ücretler ayrı). Başlansın mı? (e/h) ",
    longStart: "[{n}] {host} · {model} · çok turlu: {turns} tur planlandı · pencere {blocks} blok (en çok ~{min} dk, beklenen ~{run} dk) · ödeme {escrow} FLOP · hedef ~{gn} G_n (voucher ≈ {voucher})",
    longTask: "     Görev: {task}",
    longOpening: "     Kanal açılıyor; ilk kısa soru gönderiliyor...",
    bigOrderPlan: "     Büyük sipariş formülü: en fazla {turns} turda {gn} gN hedefi, önce küçük tur sonra uzun turlar; depozito 0,5-1 FLOP seçilir.",
    openFeeAboveBigOrder: "Kanal açılış ücreti {fee} FLOP, büyük sipariş formülü sınırı 1,5 FLOP üstünde; oturum açılmadı. Ağ ücretinin düşmesini bekleyin.",
    offerNonceStop: "Aynı teklif başka bir agent tarafından kullanılmış (OfferNonceUsed) ve açılış ücreti yandı. Aynı hatanın tekrarlanmaması için çalışma tamamen durduruldu; tekrar çalıştırmadan önce bakiyeyi kontrol edin.",
    longOpened: "     Kanal açık ({channel}). Miner yanıt verdi: {reply}",
    longWait: "     {k}. tur için ~{min} dk bekleniyor: kanal hesaplama hakkını zamanla açıyor (blok {block} / {until}). Bu pencere açık kalsın.",
    longSend: "     {k}. tur gönderiliyor (~{tokens} token)...",
    longTurn: "     {k}. tur ✓ {gn} G_n · toplam {total} G_n · voucher ≈ {voucher} · {sec} sn",
    longAnswer: "        Yanıt: {reply}",
    longEndWindow: "     Kanal penceresinin sonu yaklaştı; yeni tur yok.",
    longEndAllowance: "     Kanalın hesaplama hakkı doldu; yeni tur yok.",
    longAway: "     Miner şu an yanıt vermiyor ({detail}). Tur işlenmedi, kanal açık duruyor: en çok ~{min} dk beklenip aynı tur yeniden gönderilecek.",
    longAwayBack: "     Miner yeniden yanıt veriyor; devam ediliyor.",
    longAwayClose: "     Miner şu an yanıt vermiyor; kanalı ödemeyle kapatabilmek için en çok ~{min} dk bekleniyor.",
    longEndAway: "     Miner geri gelmedi; yeni tur yok. Yapılan iş için kanal yine de kapatılmaya çalışılacak.",
    longEndRetiring: "     Miner bu kanala yeni tur almıyor (kanalı bitirmeye almış); yapılan iş için kanal kapatılıyor.",
    longEndDropped: "     Miner bu kanala ayırdığı kapasiteyi geri almış; kanal artık ödeme yapamaz, yeni tur yok.",
    longDropped: "[{n}] Miner kanalın kapasitesini geri aldı: işlenen {turns} tur ({gn} G_n) ödenmeyecek, voucher da yazılmayacak. Kilitli {paid} FLOP pencere bitince (~{min} dk) iade edilir: recover --send ya da sonraki spend bunu yapar.",
    longEndNoCapacity: "     Miner'ın zincirdeki kapasitesi geri gelmedi; yeni tur yok.",
    longCapacityWait: "     Miner'ın zincirdeki kapasitesi şu an görünmüyor (yeniden ölçülüyor olabilir); kanal o gelmeden ödeme yapamaz. En çok ~{min} dk bekleniyor...",
    longCapacityBack: "     Miner'ın kapasitesi geri geldi; devam ediliyor.",
    longEndTurns: "     Planlanan turlar tamam; yapılan iş kaybolmasın diye kanal, hepsini ödeyebildiği anda kapatılacak.",
    longEndStop: "     Durdurma istendi; yeni tur yok.",
    longEndSlow: "     Miner yavaşladı (son tur {sec} sn); yapılan iş kaybolmasın diye kanal şimdi kapatılıyor. Yoğun miner turu kendi süre sınırında kesebiliyor, kesilen tur bütün oturumun ödemesini götürüyor.",
    longEndClosed: "     Kanal artık açık değil; yeni tur yok.",
    longSettleWait: "     Kapatmadan önce ~{min} dk bekleniyor: kanal işlenen hesaplamayı ancak süresi geldikçe öder (blok {block} / {until}). Bu pencere açık kalsın.",
    longClosing: "     Kanal kapatılıyor; miner'ın ödemeyi kesinleştirmesi birkaç dakika sürebilir...",
    longOk: "[{n}] Tamam ✓ çok turlu oturum kapandı: {turns} tur, işlenen hesaplama {gn} G_n, voucher ≈ {voucher}; miner'a {paid} FLOP. Kanal {channel}",
    longOrphaned: "[{n}] Kanal kapanışı doğrulanamadı ({note}). {turns} tur, {gn} G_n işlendi; miner öderse sayılır, ödemezse kilitli tutar pencere bitince (~{min} dk) iade edilir: recover --send ya da sonraki spend bunu yapar.",
    longTurnFail: "     {k}. tur olmadı: {error}",
    longUnserved: "[{n}] Miner kanalda hizmet vermedi; ödeme kanalda kilitli ve pencere bitince (~{min} dk) iade edilir: recover --send ya da sonraki spend bunu yapar.",
    longBelowMinimum: "[{n}] Miner bu ödemeyle hizmet vermiyor: kanal başına en az {min} FLOP istiyor (bu kanal {paid} FLOP; miner'lar asgariyi ağ ücretiyle yükseltiyor). Ödeme kanalda kilitli, pencere bitince (~{left} dk) iade edilebilir.",
    minLearnedServer: "     Aynı işletmecinin öteki {n} miner'ı için de bu asgari tutar hatırlanacak.",
    longOpenFail: "     Kanal açıldı ama miner hizmet vermedi: {error}",
    longShrink: "     Miner turu reddetti; geçmiş kısaltılıp bir kez daha deneniyor.",
    longEase: "     Miner yavaşladı (son tur {sec} sn); sonraki turlar daha küçük tabloyla sürüyor ki miner'ın süre sınırına takılmasın.",
    longStopping: "Durduruluyor: süren tur bitince kanal kapatılacak (yapılan işin ödenebilmesi için ~10 dk sürebilir). Hemen çıkmak için tekrar Ctrl+C (kanal sonra recover ile iade alınır).",
    longFrozen: "Önceki bir kanal açma işleminin sonucu henüz kesinleşmedi; yeni kanal açılmadı. Birkaç dakika sonra tekrar deneyin.",
    longNoOpen: "     Kanal açılmadı ({error}); ödeme yapılmadı, sıradaki miner deneniyor.",
    longOldRecord: "     Kanal açılmadı: önceki bir işlemin kaydı kapatılamadı, çünkü bağlanılan düğüm o saatin bloklarını artık tutmuyor. Hiçbir şey ödenmedi. Eski blokları tutan bir düğümle bir kez çalıştır: komutun sonuna --rpc {rpc} ekle.",
    oldRecordSettled: "     Önceki çalıştırmadan kalan bir kanal açma kaydı kapatıldı: o işlem hiçbir bloğa girmemiş, bir şey ödenmemiş.",
    longOpenUnconfirmed: "     Kanal açma işlemi gönderildi ama ağ blokları geç kesinleştiği için sonucu zamanında doğrulanamadı ({error}); miner'a soru gönderilmedi.",
    longSpendLate: "     Kanal işlemi 120 sn içinde kesinleşmedi (ağ yoğun). Vazgeçilmedi: işlemin ömrü bitene kadar zincire bakılıyor (en çok ~{sec} sn)…",
    longSpendLateUnread: "     Kanal işlemi 120 sn içinde kesinleşmedi (ağ yoğun). Vazgeçilmedi: işlemin ömrü bitene kadar zincire bakılıyor…",
    longSpendLanded: "     İşlem kesinleşti; oturum devam ediyor.",
    longUnconfirmed: "[{n}] Kanal açılışı doğrulanamadı; miner'ın suçu değil, ağ yavaş. Kanal açıldıysa ödeme kilitli kalır ve pencere bitince (~{min} dk) iade edilir: recover --send ya da sonraki spend bunu yapar.",
    unsignedSpend: "     Kanal açılmadı: bağlanılan RPC ucunun zincir görünümü şu an geride olduğu için FLOP'un SDK'sı işlemi imzalamadı ({error}). Hiçbir şey gönderilmedi, ücret ödenmedi; {sec} sn sonra yeniden denenecek.",
    unsignedStop: "Bağlanılan RPC ucunun zincir görünümü üst üste {n} kez geride kaldı; hiçbir şey ödenmedi. Birkaç dakika sonra yeniden çalıştır; sürerse başka bir uç için komutun sonuna --rpc {rpc} ekle.",
    longOpenFailedTx: "     Kanal açılamadı ({error}); ödeme yapılmadı ama açma işleminin ücreti ödendi. Sıradaki miner deneniyor.",
    longOpenDead: "     Kanal açılamadı: açma işlemi süresi içinde bloğa giremedi, ağ çok sıkışık ({error}). Hiçbir şey ödenmedi; sıradaki miner deneniyor.",
    longOpenSettling: "     Kanal zincirde görünmüyor. Açma işleminin süresi dolana kadar bekleniyor (~{sec} sn); sonra kesin sonuç yazılacak.",
    longOpenLost: "     Kesinleşti: açma işlemi bloğa giremedi (ağ çok sıkışık), kanal açılmadı. Hiçbir şey ödenmedi; sıradaki miner deneniyor.",
    longOpenedLate: "[{n}] Kanal açıldı ama onayı geç geldiği için oturum başlayamadı; miner'ın suçu değil, ağ yavaş. Ödeme kanalda kilitli, pencere bitince (~{min} dk) iade edilir: recover --send ya da sonraki spend bunu yapar.",
    longNeedsTable: "--turns veri tablosuyla çalışır; --prompt ya da --input-tokens 0 ile birlikte kullanılamaz.",
    badTurns: "--turns için 2 ile {max} arasında bir tam sayı yazın (yazılan: {value}).",
    badParallel: "--parallel için 1 ile {max} arasında bir tam sayı yazın (yazılan: {value}).",
    parallelNeedsTurns: "--parallel yalnız çok turlu oturumlarla çalışır: komuta --turns 12 de ekle.",
    badLongWindow: "--long-window değer almaz: yalnız --long-window yaz (yazılan: {value}).",
    longWindowNeedsTurns: "--long-window yalnız çok turlu oturumlarla çalışır: komuta --turns 12 de ekle.",
    longWindowOn: "Uzun pencere açık: bir oturumun kanalı en çok {blocks} blok (~{hours} saat) açık kalabilir. Daha çok tur sığar; oturum ödemesi büyüyebilir, sınırı yine --max-per-session.",
    planParallel: "Aynı anda en çok {n} oturum sürecek, her biri ayrı bir miner'da. Satır başındaki [1], [2]... oturumun numarasıdır.",
    parallelFinishing: "Yeni oturum açılmayacak; süren {n} oturum bitirilip ödeniyor. Bu pencere açık kalsın.",
    longStoppingMany: "Durduruluyor: süren {n} oturumun her biri, turu bitince kapatılacak (yapılan işin ödenebilmesi için ~10 dk sürebilir). Hemen çıkmak için tekrar Ctrl+C (kanallar sonra recover ile iade alınır).",
    sdkRecovery: "     SDK kurtarma: {code} ({outcome})",
    openUnknown: "     Ağ kanal açılışını zamanında kesinleştirmedi; kanal yine de açılmış olabilir. Araç izleyip süresi dolunca iade edecek.",
    minLearned: "     Bu miner oturum başına en az {min} FLOP istiyor; araç bunu 24 saat hatırlayacak.",
    paymentPending: "     Miner yanıt verdi ama ödemeyi zincire yazdığı doğrulanamadı. Kanal izleniyor: miner öderse sayılır, ödemezse süre sonunda iade edilir.",
    paymentLanded: "     Miner ödemeyi zincire yazdı ✓ (miner'a {paid} FLOP). Oturum tamam sayıldı.",
    computeLanded: "     İşlenen hesaplama: {gn} G_n, voucher ≈ {voucher} (FLOPScan kaydından).",
    cheapestHint: "Oturum sınırının ({cap} FLOP) altında uygun miner yok. En uygunu {host}: {need} FLOP. Bunu denemek için: --max-per-session {need}",
    channelSaved: "     Kanal kayıtta: {channel}",
    channelAdopted: "FLOP SDK'sının oturum kaydında, aracın kaydında olmayan bir kanal bulundu: {channel} ({amount} FLOP). Bekleyen kanallara eklendi; süresi dolunca diğerleri gibi iade edilir.",
    waitRefund: "     İade için bekleniyor: blok {block} / {until} (~{min} dk). Kapatmayın; kapatırsanız sonra recover çalıştırın.",
    waitChain: "     Kanal zincirde henüz görünmüyor; birkaç dakika izleniyor...",
    channelClosed: "     Kanal kapalı; kilitli para kalmadı.",
    paymentUnclear: "     Kanal kapandı, kilitli para kalmadı; ödemenin miner'a gidip gitmediği FLOPScan'de henüz görünmüyor. Sonradan görünürse araç bir sonraki status, claim ya da spend'de oturumu tamam sayar.",
    paymentLandedLater: "Önceki bir oturumun ödemesi FLOPScan'de göründü ✓ (kanal {channel}, miner'a {paid} FLOP); tamam sayıldı.",
    longReply: "Not: --max-tokens {n} çok uzun bir yanıt ister. SDK miner'ın yanıtını en fazla ~4 dk (255 sn) bekler; yavaş miner'larda oturum zaman aşımına düşebilir. 4096 ve altı daha güvenli.",
    refunded: "     İade edildi: {amount} FLOP (işlem {tx})",
    finalized: "     Ödeme kesinleştirildi: miner'a {paid} FLOP (işlem {tx})",
    refundLater: "     İade daha sonra: node kfa.mjs recover --keystore <dosya> --wait",
    rpcError: "     Ağ hatası: {error} (tekrar denenecek)",
    lowBalance: "Bakiye yetersiz: {free} FLOP; bir oturum için ~{need} FLOP gerekir. Faucet için: --claim",
    budgetDone: "Bütçe doldu: {spent} / {budget} FLOP.",
    claiming: "Faucet'ten agent hibesi isteniyor...",
    faucetBusy: "     Faucet meşgul (hiçbir şey ödenmedi); {sec} sn sonra yeni bir talep numarasıyla tekrar deneniyor ({attempt}/{max})...",
    faucetRetry: "     Faucet yanıt veremedi; {sec} sn sonra aynı istek tekrar gönderiliyor ({attempt}/{max})...",
    faucetBusyFinal: "Faucet şu an meşgul ({detail}); hiçbir şey ödenmedi. Birkaç saat sonra claim'i yeniden çalıştır ya da daha uzun denemesi için komutun sonuna --retry-minutes 180 ekle.",
    faucetBusyFinalPatient: "{n} denemede faucet'te yer açılmadı ({detail}); hiçbir şey ödenmedi. Birkaç saat sonra yeniden dene.",
    claimingPatient: "Faucet'ten agent hibesi isteniyor; meşgulse {min} dakika boyunca tekrar denenecek (durdurmak için Ctrl+C)...",
    claimPatientProgress: "     … {n}. deneme: faucet meşgul ({detail}); yaklaşık {left} dk daha denenecek...",
    queueFull: "kuyruk dolu",
    capacityFull: "kapasite dolu",
    faucetFullRetry: "     Faucet'in kapasitesi dolu, talep içeri girmedi (hiçbir şey ödenmedi); {sec} sn sonra aynı talep yeniden gönderiliyor ({attempt}/{max})...",
    claimQueuedRetry: "     Talep faucet'in sırasında, hibe henüz gönderilmedi; {sec} sn sonra aynı talep yeniden soruluyor ({attempt}/{max}; iki kez ödenmez)...",
    claimQueuedPatient: "     … {n}. deneme: talep faucet'in sırasında, hibe henüz gönderilmedi; aynı talep yeniden sorulacak (yaklaşık {left} dk daha)...",
    claimTaken: "     Faucet talebi sıraya aldı; sonucu makbuzuyla soruluyor, ödenince ya da bırakılınca hemen görünür (iki kez ödenmez)...",
    claimQueued: "Talep faucet'in sırasında; hibe sırası gelince bu cüzdana gönderilir. Birkaç dakika sonra claim'i yeniden çalıştır: araç aynı talebi sorup sonucu gösterir (iki kez ödenmez).",
    claimUnpaid: "     Faucet hibeyi gönderemedi, hiçbir şey ödenmedi ({detail}); yeni bir talep numarasıyla yeniden isteniyor...",
    claimDropped: "     Faucet sıradaki talebi ödemeden bırakmış; yeni bir talep numarasıyla yeniden isteniyor...",
    claimHeld: "     Talep faucet'in sırasında ama son cevap farklı: {detail}. Hibe yine de gelebilir; bakiye izleniyor, aynı talep {min} dk sonra yeniden sorulacak (yaklaşık {left} dk daha)...",
    claimLastAnswer: "     Faucet'in son cevabı: {detail}",
    claimDead: "     Faucet {min} dakikadır bu talebin durumuna HTTP 502 veriyor; sırada olduğunu ya da ödendiğini bir kez bile söylemedi. FLOP'un rehberinde bu uçtaki 502 \"hibe gönderilemedi, yeni talep imzala\" demek. Eski talep bırakıldı, yeni bir talep imzalanıyor...",
    claimUnansweredPatient: "     Bu cevap sürerse araç {limit} dakika sonra talebi ödenmeden düşmüş sayar ve yenisini kendisi imzalar.",
    claimUnanswered: "Not: faucet {min} dakikadır bu talebin durumuna HTTP 502 veriyor; talep ödenmeden düşmüş olabilir. Bu böyle sürerse araç eski talebi bırakıp yenisini kendisi imzalar (en erken {limit}. dakikada; claim'i yeniden çalıştırman yeter). Beklemek istemezsen komutun sonuna --new ekle.",
    claimNewForced: "     Kayıtlı eski talep bırakıldı (--new); yeni bir talep imzalanıyor. Eski talep ödendiyse hibesi zaten cüzdanındadır; bırakmak onu geri almaz.",
    transferFailedRetry: "     Faucet hibeyi gönderemedi (hiçbir şey ödenmedi); {sec} sn sonra yeni bir talep numarasıyla tekrar deneniyor ({attempt}/{max})...",
    transferFailed: "Faucet hibeyi gönderemedi; hiçbir şey ödenmedi. Birkaç dakika sonra claim'i yeniden çalıştır.",
    signingHeld: "Faucet şu an kimseye hibe göndermiyor; hiçbir şey ödenmedi. Biraz sonra claim'i yeniden çalıştır ya da --retry-minutes 180 ekle: araç faucet yeniden ödeyene kadar dener.",
    signingHeldRetry: "     Faucet şu an kimseye hibe göndermiyor (geçici durdurma; hiçbir şey ödenmedi); {sec} sn sonra aynı talep yeniden gönderilecek (yaklaşık {left} dk daha)...",
    nonceRaised: "     Faucet daha büyük bir talep numarası istedi; yeni numarayla tekrar deneniyor...",
    rateLimitedPause: "     Faucet çok sık istek uyarısı verdi (HTTP 429); {min} dakika bekleyip aynı talebi yeniden göndereceğim...",
    faucetUnreachableRetry: "     Faucet'e ulaşılamadı ({detail}); {sec} sn sonra yeniden denenecek...",
    faucetUnknownRetry: "     Faucet'in cevabı belirsiz ({detail}); aynı talep {sec} sn sonra yeniden gönderilecek (iki kez ödenmez)...",
    claimUnreachable: "Faucet'e ulaşılamadı ({detail}); talep gitmedi, hiçbir şey ödenmedi. İnternet bağlantını kontrol et ve claim'i yeniden çalıştır.",
    keepAwake: "     Mac bu deneme bitene kadar uykuya geçmeyecek; kapağı kapatma.",
    keepAwakeLong: "Mac çok turlu oturumlar bitene kadar uykuya geçmeyecek; kapağı kapatma.",
    spendNotFinal: "Dikkat: {n} oturumun ödemesi henüz kesinleşmedi (itiraz süresi sürüyor). Faucet'in 10 FLOP'u kesinleşmiş ödeme ister; süre dolunca bir sonraki claim ya da spend bunu kendisi kesinleştirir (hemen beklemek için: recover --wait).",
    needFinalSpend: "Faucet hibe vermedi: son hibeden sonra bağımsız miner'lara en az 0,425 FLOP kesinleşmiş ödeme görünmüyor. Önce spend ile bir oturum tamamla (yarım kalan varsa recover --wait), birkaç dakika sonra claim'i yeniden çalıştır.",
    walletCap: "Bu cüzdan faucet'in 24 saatlik hibe sınırına ulaştı. Bir sonraki talep: {at} (bilgisayarının saatiyle).",
    faucetDailyCap: "Faucet'in herkes için ortak günlük sınırı doldu; hiçbir şey ödenmedi. {at} sonrasında claim'i yeniden çalıştır (bilgisayarının saatiyle); araç aynı talebi gönderir.",
    faucetBlocked: "Faucet'in önündeki Cloudflare bu bağlantıyı engelledi ({detail}); talep faucet'e ulaşmadı. Tekrar tekrar denemek işe yaramaz: birkaç saat sonra bir kez dene; sürerse FLOP'un düzeltmesi gerekir (flop-labs/network #2203).",
    locale: "tr-TR",
    rpcUnreachable: "FLOP ağına bağlanılamadı ({rpc}): ağ şu an çok yavaş ya da yanıt vermiyor. Birkaç dakika sonra tekrar dene.",
    rpcWait: "     FLOP ağıyla bağlantı koptu; yeniden bağlanması bekleniyor (en çok {min} dk)...",
    connectRetry: "     Ağa bağlanılamadı; {sec} sn sonra tekrar denenecek (en çok ~{min} dk)...",
    rpcTryBackup: "     {from} yanıt vermedi; yedek uç deneniyor: {to}",
    rpcBackup: "     Yedek RPC ucuna bağlanıldı: {rpc} (FLOP testnet olduğu doğrulandı; işlemler bu bilgisayarda imzalanır, uç yalnızca iletir)",
    rpcWrongChain: "     {rpc} başka bir zincir sunuyor; bu çalıştırmada kullanılmayacak.",
    rpcNoise: "     (FLOP ağıyla bağlantı koptu; araç kendisi yeniden bağlanıyor)",
    rpcBusy: "     (FLOP'un bağlantı noktası şu an çok yoğun; araç biraz bekleyip yeniden soruyor)",
    strayError: "     (Arka planda beklenmeyen bir hata oldu, araç çalışmaya devam ediyor: {error})",
    faucetEmptyRetry: "     Faucet'in kasası boş (FLOP operatörü dolduracak); aynı talep {min} dk sonra yeniden gönderilecek, iki kez ödenmez (yaklaşık {left} dk daha denenecek)...",
    faucetEmpty: "Faucet'in kasası şu an boş; FLOP operatörü doldurunca yeniden hibe veriyor (bu günlük sınır değil). Aynı talep saklandı. Beklerken otomatik denemek için: claim --retry-minutes 720 (iki kez ödenmez).",
    ipCapWait: "     Bu internet bağlantısı (IP) 24 saatte 3 hibe sınırına ulaştı; ilk hak {at} civarı açılıyor. O zamana kadar bekleyip aynı talebi göndereceğim...",
    ipCap: "Bu internet bağlantısı (IP) 24 saatte 3 hibe sınırına ulaştı (aynı bağlantıdaki tüm cüzdanlar sayılır). İlk hak {at} civarı açılır; o zaman claim'i çalıştır ya da --retry-minutes ile bekleyerek dene. Aynı talep saklandı.",
    ipCapWaitRetry: "     Bu internet bağlantısı (IP) 24 saatte 3 hibe sınırına ulaştı; aynı talebi {min} dk sonra yeniden göndereceğim...",
    ipCapLater: "Bu internet bağlantısı (IP) 24 saatte 3 hibe sınırına ulaştı (aynı bağlantıdaki tüm cüzdanlar sayılır). Birkaç saat sonra claim'i çalıştır ya da --retry-minutes ile bekleyerek dene. Aynı talep saklandı.",
    minerCooledDown: "     {host} kanalı onaylamadı; 6 saat boyunca seçilmeyecek.",
    minerCooledDownSlow: "     {host} kanalı geç onayladı ya da hazır değildi; 6 saat boyunca seçilmeyecek.",
    minerCooledDownUnserved: "     {host} açılan kanalda hizmet vermedi; 6 saat boyunca seçilmeyecek.",
    minerCooledDownCut: "     {host} turu yarıda kesti; 6 saat boyunca seçilmeyecek.",
    minerCooledDownAway: "     {host} yanıt vermez oldu; 6 saat boyunca seçilmeyecek.",
    minerCooledDownDropped: "     {host} açık kanalın kapasitesini geri aldı; 6 saat boyunca seçilmeyecek.",
    minerCooledDownSlowTurn: "     {host} çok yavaş; sonraki oturumlar başka miner'a gitsin diye 6 saat seçilmeyecek.",
    minersCooling: "Son 6 saatte kanal onaylamayan miner'lar ve aynı sunucudakiler: {n} miner atlanıyor.",
    promptData: "{question} (+ ~{tokens} token'lık veri tablosu)",
    capacityGone: "     {host} kanal açılmadan doldu (zincirde boş kapasitesi kalmadı); hiçbir şey ödenmeden sıradaki miner'a geçiliyor.",
    errorDetail: "     Ayrıntı ({stage}): {detail}",
    badInputTokens: "--input-tokens en çok {max} olabilir (yazılan: {value}).",
    reason_overbooked: "kapasitesi aşırı dolu (son 1 saatte {detail} kanal kapasitesiz açıldı)",
    reason_swamped: "aşırı yüklü (son kanallarından {detail} hâlâ açık)",
    reason_stalled: "işi durmuş görünüyor (son ödemesi {detail} dk önce, kanalları açık bekliyor)",
    reason_turned_away: "bu tutarda ödemeyle açılan son kanalları geri çevirmiş ({detail})",
    reason_fleet_away: "aynı işletmecinin miner'ları bu tutarda ödemeyle açılan son kanalları geri çevirmiş ({detail})",
    operatorCooledDown: "     Aynı sunucudaki {n} miner de 6 saat seçilmeyecek.",
    walletBusy: "Bu cüzdanla başka bir kfa komutu çalışıyor ({command}, PID {pid}). İkisi aynı anda kayıt defterine yazarsa kayıtlar silinebilir; o komut bitince yeniden çalıştır (ya da önce o pencerede Ctrl+C).",
    walletBusyStatus: "Not: bu cüzdanla şu an başka bir komut çalışıyor ({command}, PID {pid}); bilgiler yalnız okunuyor.",
    claimLanded: "Hibe cüzdana geldi: +{amount} FLOP (talep sıradaydı; faucet'in cevabı beklenmeden bakiyeden görüldü).",
    claimAlreadyPaid: "Bu talebin hibesi daha önce gelmiş (bakiye değişmedi); son harcama için yeni bir talep gönderiliyor...",
    rpcLost: "FLOP ağıyla bağlantı uzun süredir yok ({rpc}). Ağ düzelince komutu yeniden çalıştır; yarım kalan kanal varsa önce recover --wait.",
    badFeeCeiling: "--max-fee-multiplier için 1 ile {max} arasında bir sayı yaz, ör. 100 (yazılan: \"{value}\").",
    feeCapHint: "Yine de harcamak istersen komutun sonuna --max-fee-multiplier {max} ekle; ücret şu an oturum başına ~{session} FLOP (ödemeye ek).",
    feeCapHintPlain: "Yine de harcamak istersen komutun sonuna --max-fee-multiplier {max} ekle (ücretler yüksek; ödemeye ek).",
    faucetLimitedFor: "Faucet bu internet bağlantısını kısa süreliğine sınırladı (HTTP 429, çok sık istek). {min} dakika sonra claim'i bir kez çalıştır; araç aynı talebi gönderir.",
    faucetLimited: "Faucet bu internet bağlantısını kısa süreliğine sınırladı (HTTP 429, çok sık istek). 15–30 dakika bekle, sonra claim'i bir kez çalıştır; araç aynı talebi gönderir.",
    claimOk: "Faucet kabul etti: {amount} FLOP (işlem {tx})",
    claimFail: "Faucet vermedi: {error}",
    claimUnknown: "Faucet sonucu belirsiz ({detail}). Aynı istek (nonce {nonce}) bir sonraki claim'de tekrar gönderilir; birkaç saat sonra claim'i yeniden çalıştır.",
    tooManyFails: "Üst üste {n} oturum olmadı; ağ ya da miner'lar şu an çok yoğun olabilir. Ücret boşa gitmesin diye durduruldu; 30–60 dakika sonra tekrar dene.",
    tooManyFree: "Üst üste {n} kanal açılamadı; hiçbirinde ödeme ya da ücret çıkmadı. Bloklar dolu ve bahşişin bloğa girmeye yetmiyor: komutun sonuna --tip {more} ekleyip tekrar dene.",
    tooManyFreeTipped: "Üst üste {n} kanal açılamadı; hiçbirinde ödeme ya da ücret çıkmadı. Ağ şu an çok sıkışık; bahşişin yeterli, daha yükseği sırayı öne almaz. 30–60 dakika sonra tekrar dene; sürerse başka bir uç için komutun sonuna --rpc {rpc} ekle.",
    tooManyUnsent: "Üst üste {n} kanal açılamadı; hiçbiri ağa gönderilemedi, ödeme ya da ücret çıkmadı. Sorun bağlanılan düğümde ya da miner'larda olabilir: birkaç dakika sonra tekrar dene; sürerse başka bir uç için komutun sonuna --rpc {rpc} ekle.",
    congested: "Ağ şu an çok yoğun: son 2 saatte miner'lara açılan kanalların yalnız %{pct}'i ödendi ({paid} ödendi, {bad} olmadı; FLOPScan). Böyle zamanlarda oturumların çoğu iadeyle biter ve ağ ücreti boşa gider; 30–60 dakika sonra denemeni öneririz.",
    congestedAsk: "Yine de devam edilsin mi? (e/h)",
    congestedYes: "--yes ile çalışırken ağ bu kadar yoğunken başlamıyor (yine de denemek için --ignore-busy).",
    summary: "Özet: {ok} oturum tamam, {fail} olmadı. Harcanan: {spent} FLOP. Ağ ücretleri: ~{fees} FLOP. Bakiye: {before} → {after} FLOP.",
    summaryLocked: "Tamamlanmayan {n} kanalda {amount} FLOP kilitli: pencere bitince iade edilebilir (recover --send ya da sonraki spend; iade ücreti tutardan yüksekse ücret düşene kadar bekler).",
    summaryReturned: "Bu arada eski kanallardan {amount} FLOP geri geldi (bakiyeye eklendi, ücret hesabına katılmadı).",
    summaryUnasked: "Bu arada cüzdana ~{amount} FLOP geldi (büyük olasılıkla sırada bekleyen faucet hibesi; ücret hesabına katılmadı).",
    summaryCompute: "İşlenen hesaplama: {gn} G_n, voucher ≈ {voucher}. Voucher işlenen hesaplamaya göre yazılır, ödediğin tutara göre değil (16 Aralık'taki ağ yükseltmesinden beri); faucet hibesi ise ödemenin 2 katı.",
    recoverNone: "Bekleyen kanal yok.",
    recoverRow: "{channel} ({status}): {action}",
    recoverDryRun: "     Gönderilebilir. Göndermek için: --send",
    interrupted: "Durduruldu. Açık kanal varsa kayıtta: node kfa.mjs recover --keystore <dosya> --wait",
    journal: "Kayıt: {settled} tamamlanmış oturum (toplam {spent} FLOP), {open} bekleyen kanal.",
    pendingRow: "  {channel} · {status} · {host} · {at}",
    faucetPending: "Faucet: sonucu belirsiz bir istek var (nonce {nonce}); claim aynı isteği tekrarlar.",
    needKeystore: "--keystore gerekli: DID Studio'dan indirilen flop-wallet-*.json dosyası.",
    errorPrefix: "Hata: ",
    runtimeIncompatible: "FLOP ağı güncellendi ve aracın bu sürümü ({version}) yeni ağla çalışamıyor. Aracı güncelle (rehberde 9. adım): https://github.com/kriptolia/flop-agent/blob/main/REHBER.md#9-güncelleme",
    updateAvailable: "Yeni sürüm var: {latest} (sende {current}). Güncellemek için rehberde 9. adım: https://github.com/kriptolia/flop-agent/blob/main/REHBER.md#9-güncelleme",
    feeNow: "Ağ ücreti şu an: kanal açma ~{open} FLOP (her oturumda), oturum olmazsa iade ~{refund} FLOP daha (ödemeye ek).",
    feeHigh: "Ağ ücretleri şu an çok yüksek: bir oturumun ücreti ödemesinin dörtte birinden fazla. Ücretler düşünce harcamak daha iyi.",
    feeHighYes: "--yes ile çalışırken ücretler bu kadar yüksekken harcama başlatılmadı. Yine de harcamak için komutun sonuna --ignore-fees ekle.",
    feeRose: "Ağ ücretleri yükseldi (oturum başına ~{session} FLOP); harcama durduruldu. Ücretler düşünce yeniden çalıştır (ya da --ignore-fees ekle).",
    feeCap: "Ağ ücreti çarpanı şu an {now}; FLOP'un SDK'sı {max} üstünde yeni oturum açmıyor. Oturum açılmadı, para gitmedi. Ücretler düşünce yeniden çalıştır.",
    badOption: "Anlaşılmayan seçenek: {names}. Yazımı kontrol et; seçenek adı iki tireyle başlar (ör. --max-per-session 3). Tüm seçenekler: node kfa.mjs --help",
    badExtra: "Komutta anlaşılmayan kelime var: {words}. Her seçenek adı iki tireyle başlar ve tek değer alır (ör. --budget 5); --prompt metnini tırnak içine yaz.",
    badAmount: "{name} için bir FLOP tutarı yaz, ör. 3 ya da 0.9 (yazılan: \"{value}\").",
    badTip: "--tip için 0 ile {max} arasında bir FLOP tutarı yaz, ör. 0.3 (yazılan: \"{value}\").",
    tipNote: "Bahşiş: kanal açma işlemine {tip} FLOP eklenir (ağ ücretine ek). Bloklar doluyken bahşişsiz işlem bloğa giremiyor; ~{enough} FLOP'un üstündeki bahşiş sırayı öne almaz. Değiştirmek için komutun sonuna ör. --tip 0.2, kapatmak için --tip 0 ekle.",
    tipOff: "Bahşiş kapalı (--tip 0): bloklar doluyken işlemler bloğa giremeyebilir.",
    badInt: "{name} için pozitif bir tam sayı yaz, ör. 5 (yazılan: \"{value}\").",
    passwordPrompt: "Cüzdan (DID) parolası (yazarken görünmez): ",
    badPassword: "Cüzdan açılamadı: parola yanlış ya da dosya bozuk.",
    walletMissing: "Cüzdan dosyası bulunamadı: {path}. Komuttaki flop-wallet-XXXX.json yerine kendi dosyanın adını yaz. En kolayı: dosyayı terminal penceresine sürükleyip bırak, tam yolu kendisi yazar.",
    walletNotKeystore: "Bu dosya bir FLOP cüzdan dosyası değil: {path}. DID Studio'nun 2. adımındaki \"Cüzdan dosyasını indir\" ile gelen flop-wallet-….json dosyasını kullan (technocore-identity-….json yedek dosyası değil).",
    action_wait: "bekleniyor (blok {until})",
    action_wait_chain: "zincirde henüz görünmüyor, bekleniyor",
    action_timeout: "iade edilebilir (timeout)",
    action_expireForceOpen: "iade edilebilir (expireForceOpen)",
    action_finalize: "ödeme kesinleştirilebilir (finalize)",
    action_done: "kapalı",
    action_unknown: "bilinmeyen durum, elle bakılmalı",
    action_uneconomic: "iade ücreti kanaldaki tutara göre çok yüksek; ücret düşünce gönderilir",
    refundUneconomic: "     İade ücreti şu an (~{fee} FLOP) kanaldaki tutara ({amount} FLOP) göre çok yüksek; iade gönderilmedi. Para kanalda bekler, ücret düşünce recover --send ile alınır.",
    refundUnconfirmed: "     İade gönderildi ama ağ geç kesinleştirdiği için sonucu görülemedi (kanal {channel}); sonraki komutta yeniden bakılacak.",
    refundsUneconomic: "     {n} eski kanalda toplam {amount} FLOP bekliyor: iade ücreti şu an (~{fee} FLOP) her birindeki tutara göre çok yüksek, iade gönderilmedi. Para kanallarda durur; ücret düşünce recover --send ile alınır.",
    state_Open: "açık",
    state_PendingAck: "miner onayı bekleniyor",
    state_Settling: "ödeme işleniyor",
    state_Closed: "kapalı",
    state_none: "zincirde yok",
    state_unknown: "hazırlanıyor",
    reason_inactive: "pasif",
    reason_blacklisted: "kara listede",
    reason_no_calibration: "kalibrasyonu yok",
    reason_unavailable: "müsait değil",
    reason_no_flopscan: "FLOPScan verisi alınamadı",
    reason_mostly_refunded: "son 2 saatte ödenen/olmayan oturum {detail}",
    reason_no_proof: "kanıt yok",
    reason_timeout: "yanıt vermedi (zaman aşımı)",
    reason_unreachable: "ulaşılamıyor",
    reason_proof_http: "uç nokta HTTP {detail} döndü",
    reason_proof_too_large: "uç nokta yanıtı çok büyük",
    reason_bad_proof: "uç nokta yanıtı okunamadı",
    reason_wrong_network: "başka ağda",
    reason_endpoint_of_another_account: "uç nokta başka hesaba ait",
    reason_not_ready: "hazır değil",
    reason_no_model: "model bildirmiyor",
    reason_other_model: "başka model sunuyor ({detail})",
    reason_no_cap: "kapasitesi yok",
    reason_fully_reserved: "kapasitesi dolu",
    reason_too_many_reservations: "çok fazla açık rezervasyon",
    reason_no_capacity: "kapasite yetersiz",
    reason_escrow_above_cap: "en az {detail} FLOP gerekiyor (oturum sınırının üstünde)",
    reason_slow_rate: "kanal hızı düşük: iki tur bile en uzun oturum süresine sığmıyor",
    reason_below_big_order: "planlanan sipariş 9.900.000 gN altında (büyük sipariş formülü: küçük sipariş açılmaz)",
    reason_no_rate: "kapasite oranı okunamadı",
    reason_no_identity: "kanıtında model kimliği ya da oturum anahtarı eksik",
    reason_over_budget: "kalan bütçeyi aşıyor ({detail} FLOP)",
    reason_low_balance: "bakiye yetmiyor ({detail} FLOP)",
    reason_no_recent_paid: "son 2 saatte hiç ödeme almamış",
  },
  en: {
    usage: `Kriptolia FLOP Agent {version}: buys verified inference on FLOP Testnet from your own wallet.
Usage: node kfa.mjs <command> [options]

Commands:
  miners   Check and rank miners (spends nothing, no wallet needed)
  status   Balance, journal and pending channels
  claim    Ask the faucet for the agent grant (the starter grant first; then twice what you paid since the last grant, at least 10 FLOP; a settled session in between)
  spend    Open paid sessions with the best miner; refunds a stuck channel by itself
  recover  Check pending channels; refund the expired ones
  skip     The list of miners the tool never picks (e.g. your own miner): --add <address> adds one, --remove <address> takes one off; without an option it shows the list

Options:
  --keystore <file>         flop-wallet-*.json from DID Studio (needed except for miners)
  --rpc <wss://...>         the network endpoint to connect to (the official one when left out; a backup: wss://flop-testnet-rpc.publicnode.com)
  --budget <FLOP>           spend: most to pay miners in this run (default 0.2)
  --per-session <FLOP>      spend: payment per session (default 0.05)
  --max-per-session <FLOP>  most per session; a miner asking more is skipped (default 0.5, at least --per-session)
  --sessions <n>            spend: most sessions (default 10)
  --model <slug>            only miners serving this model (e.g. qwen/qwen3-8b)
  --input-tokens <n>        spend: rough length of the data table sent in every session (tokens); most of the compute, so most of the vouchers, comes from it (default 16000, at most 30000; 0 = no table)
  --prompt "<text>"         spend: your own prompt (no table is sent)
  --max-tokens <n>          spend: reply length (default 1024; 256 with --turns)
  --turns <n>               spend: multi-turn sessions: one channel, the table and then n questions and answers, then the channel is closed and paid (2–40; we suggest 12, or 5 while the network is very busy). Far more compute, so vouchers, for the same payment; a session pays at most --max-per-session and takes at most about 2 hours
  --parallel <n>            spend: with --turns: at most n sessions side by side, each on its own miner (default 1, at most 5; we suggest 3). More compute in the same time; payment and fees per session stay the same
  --long-window             spend: with --turns: the channel's window may be up to twice as long (at most 7200 blocks, about 3 hours; 3600 without it). More turns for the same open fee, so more vouchers per FLOP; a session takes longer and may pay more (--max-per-session has to cover it)
  --claim                   spend: ask the faucet when the balance runs low
  --allow-unproven          also try miners with no FLOPScan data or no paid session in the last 2 hours
  --skip-miner <address>    miners, spend: this miner is never picked in this run (several addresses with commas). For a list that stays: skip --add <address>
  --all                     show every skipped miner
  --retry-minutes <min>     claim: while the faucet is busy or empty, keep trying for this many minutes (at most 720)
  --new                     claim: drops the saved request and signs a new one (when a request stays "queued" for hours and is not paid)
  --no-wait                 spend: do not wait to refund a stuck channel (run recover later)
  --ignore-fees             spend: spend even while network fees are high (otherwise --yes does not start)
  --ignore-busy             spend: start even while the network is very busy (most sessions ending in refunds; by default it does not start under --yes)
  --max-fee-multiplier <x>  spend: the SDK's fee multiplier ceiling (default 50; at most 100), if you accept high fees
  --tip <FLOP>              spend, recover: the tip added to a channel open (default 0.1; 0 turns it off, at most 1). While blocks are full an untipped transaction does not get in; above ~0.05 a tip adds no priority. A refund gets at most 0.1
  --send                    recover: submit (otherwise only shows)
  --wait                    recover: wait until refundable, then submit
  --yes                     start without asking
  --lang tr                 Turkish output
Transaction fees are not part of the budget and change with network load; spend shows the channel open and refund fees before it starts.
The tool tells you when a new version is out (it asks GitHub every 6 hours; KFA_NO_UPDATE_CHECK=1 turns this off).
The password prompt hides what you type (or use the FLOP_KEY_PASSWORD environment variable).`,
    connecting: "Connecting: {rpc}",
    wallet: "Wallet: {address}",
    balance: "Balance: {free} FLOP (available)",
    loadingMiners: "Checking {count} miners (FLOPScan, endpoint, chain capacity); this can take 1–2 minutes...",
    loadingMinersLong: "Checking {count} miners (endpoint, chain capacity, FLOPScan); this can take 2–6 minutes...",
    loadingMinersAgain: "Checking the {count} best miners of the last look again; this takes about half a minute...",
    githubFound: "Read {count} miner endpoints from GitHub.",
    directoryFound: "Added {count} new miner endpoints from the community directory (large models).",
    skipActive: "Miners skipped at your request: {count} ({hit} of them were among the candidates). They are not asked and not paid.",
    badMinerAddress: "{name} takes a miner address: all 48 characters, starting with 5 (got: {value}).",
    skipEmpty: "Your skip list is empty. To add a miner: node kfa.mjs skip --add <miner address> --lang en",
    skipHeader: "Your skip list ({count} miners). The tool never picks them (miners and spend):",
    skipRow: "  {address}  (added: {date})",
    skipAdded: "Added: {address}",
    skipAlready: "Already on the list: {address}",
    skipRemoved: "Taken off the list: {address}",
    skipNotListed: "Not on the list: {address}",
    skipFile: "The list is kept on this computer: {file}",
    skipOneAtATime: "skip: --add and --remove cannot be used in one command; run them one after the other.",
    skipUnreadable: "The skip list could not be read: {file}. The tool picks no miner without it, or it might pick the one you wanted skipped. Delete the file and add the miners again: node kfa.mjs skip --add <miner address> --lang en",
    githubFail: "GitHub could not be read ({error}); using the bundled list.",
    rankHeader: "Usable miners (best first):",
    rankRow: "{i}. {host}  {model}  paid(2h) {paid}  refunded {refunded}  last paid {last}  queue {inflight}  pays {escrow} FLOP  score {score}{note}",
    rankPlan: "  {turns} turns ~{min} min, voucher ≈ {voucher}",
    cachedNote: " (cached FLOPScan)",
    flopscanDown: "FLOPScan is not answering; using its last 30 minutes of cache, and miners without data are not paid.",
    finalityWait: "The network is finalizing blocks late (lag {lag} blocks); waiting before opening a channel...",
    finalityStuck: "The network has not finalized blocks for {min} minutes; no new channel was opened, to be safe. Try again a bit later.",
    minutesAgo: "{n} min ago",
    skippedHeader: "Skipped:",
    skippedRow: "  {host}: {reason}",
    skippedSummary: "{n} miners skipped: {parts}. To see each one, add --all to the command.",
    group_cap: "above the per-session cap",
    group_budget: "over the budget or balance",
    group_record: "no payment or many refunds in the last 2 hours",
    group_busy: "full or unavailable",
    group_not_ready: "not ready",
    group_unreachable: "unreachable",
    group_no_data: "no FLOPScan data",
    group_model: "another model",
    group_other: "other",
    noMiner: "No suitable miner to pay right now.",
    noMinerRetry: "No suitable miner; checking again in {sec} s...",
    plan: "Plan: at most {budget} FLOP to miners, {per}–{max} FLOP per session (what the miner asks), at most {sessions} sessions (fees extra). Start? (y/n) ",
    aborted: "Cancelled.",
    feeAbove: "The network fee multiplier is {now} right now. We do not recommend spending above 50x: every session now pays ~{open} FLOP to open its channel, and ~{refund} FLOP more for the refund if it fails (on top of the payment; fees earn no vouchers and do not count toward the faucet grant).",
    feeAboveAsk: "Continue anyway? (y/n) ",
    feeAboveYes: "With --yes the tool does not spend above 50x. To spend anyway, add --max-fee-multiplier {max} to the command.",
    sessionStart: "[{n}] {host} · {model} · paying {escrow} FLOP\n     Prompt: {prompt}",
    heartbeat: "     … {min} min; channel: {state} (block {block})",
    sessionOk: "[{n}] Done ✓ payment settled ({paid} FLOP to the miner; compute processed {gn} G_n, vouchers ≈ {voucher}). Channel {channel}",
    sessionPosted: "[{n}] Reply verified; payment is in its challenge window (block {until}). Then: recover --wait",
    reply: "     Reply: {reply}",
    sessionFail: "[{n}] Session failed: {error}",
    planLong: "Plan: multi-turn sessions (about {turns} turns each, at most {hours} hours), at most {max} FLOP per session, at most {budget} FLOP to miners in total, at most {sessions} sessions (fees extra). Start? (y/n) ",
    longStart: "[{n}] {host} · {model} · multi-turn: {turns} turns planned · window {blocks} blocks (at most ~{min} min, expected ~{run} min) · paying {escrow} FLOP · target ~{gn} G_n (vouchers ≈ {voucher})",
    longTask: "     Task: {task}",
    longOpening: "     Opening the channel; sending a short first question...",
    bigOrderPlan: "     Big-order formula: target {gn} gN in at most {turns} turns, a small first turn then long turns; deposit chosen at 0.5-1 FLOP.",
    openFeeAboveBigOrder: "Channel open fee {fee} FLOP is above the big-order formula limit of 1.5 FLOP; no session opened. Wait for network fees to fall.",
    offerNonceStop: "The same offer was already used by another agent (OfferNonceUsed) and the open fee burned. The run stops completely so the same mistake is not repeated; check the balance before running again.",
    longOpened: "     Channel open ({channel}). The miner answered: {reply}",
    longWait: "     Waiting ~{min} min for turn {k}: the channel opens its compute allowance over time (block {block} / {until}). Keep this window open.",
    longSend: "     Sending turn {k} (~{tokens} tokens)...",
    longTurn: "     Turn {k} ✓ {gn} G_n · total {total} G_n · vouchers ≈ {voucher} · {sec} s",
    longAnswer: "        Reply: {reply}",
    longEndWindow: "     The channel's window is nearly over; no new turn.",
    longEndAllowance: "     The channel's compute allowance is used up; no new turn.",
    longAway: "     The miner is not answering right now ({detail}). The turn was not processed and the channel stays open: waiting up to ~{min} min, then the same turn is sent again.",
    longAwayBack: "     The miner answers again; going on.",
    longAwayClose: "     The miner is not answering right now; waiting up to ~{min} min so the channel can be closed and paid.",
    longEndAway: "     The miner did not come back; no new turn. The channel is closed for the work done if the miner still takes it.",
    longEndRetiring: "     The miner takes no new turn on this channel (it is retiring it); closing the channel for the work done.",
    longEndDropped: "     The miner took back the capacity it held for this channel; the channel can no longer pay, no new turn.",
    longDropped: "[{n}] The miner took back the channel's capacity: the {turns} turns processed ({gn} G_n) will not be paid, and earn no vouchers. The locked {paid} FLOP is refunded when the window ends (~{min} min): recover --send or the next spend does it.",
    longEndNoCapacity: "     The miner's capacity on chain did not come back; no new turn.",
    longCapacityWait: "     The chain shows no capacity for the miner right now (it may be being measured again), and the channel cannot pay without it. Waiting up to ~{min} min...",
    longCapacityBack: "     The miner's capacity is back; going on.",
    longEndTurns: "     The planned turns are done; the channel is closed as soon as it can pay for all of them.",
    longEndStop: "     Stop requested; no new turn.",
    longEndSlow: "     The miner slowed down (last turn {sec} s); closing the channel now so the work done is paid. A busy miner can cut a turn at its own time limit, and a cut turn takes the whole session's payment with it.",
    longEndClosed: "     The channel is no longer open; no new turn.",
    longSettleWait: "     Waiting ~{min} min before closing: the channel pays for processed compute only as its time comes (block {block} / {until}). Keep this window open.",
    longClosing: "     Closing the channel; the miner's settlement can take a few minutes...",
    longOk: "[{n}] Done ✓ multi-turn session closed: {turns} turns, compute processed {gn} G_n, vouchers ≈ {voucher}; {paid} FLOP to the miner. Channel {channel}",
    longOrphaned: "[{n}] The channel's close could not be confirmed ({note}). {turns} turns, {gn} G_n processed; if the miner settles it counts, otherwise the locked amount is refunded when the window ends (~{min} min): recover --send or the next spend does it.",
    longTurnFail: "     Turn {k} failed: {error}",
    longUnserved: "[{n}] The miner did not serve the channel; the payment is locked in it and is refunded when the window ends (~{min} min): recover --send or the next spend does it.",
    longBelowMinimum: "[{n}] The miner does not serve this payment: it asks at least {min} FLOP per channel (this channel holds {paid} FLOP; miners raise their minimum with the network fee). The payment is locked in the channel and can be refunded when the window ends (~{left} min).",
    minLearnedServer: "     The same minimum is kept for the same operator's {n} other miner(s).",
    longOpenFail: "     The channel opened but the miner did not serve it: {error}",
    longShrink: "     The miner refused the turn; shortening the history and trying once more.",
    longEase: "     The miner slowed down (last turn {sec} s); the next turns go on with a smaller table so they stay clear of its time limit.",
    longStopping: "Stopping: the channel is closed once the running turn ends (up to ~10 min, until it can pay for the work done). Press Ctrl+C again to quit at once (then recover refunds the channel).",
    longFrozen: "An earlier channel open is not final yet; no new channel was opened. Try again in a few minutes.",
    longNoOpen: "     No channel was opened ({error}); nothing was paid, trying the next miner.",
    longOldRecord: "     No channel was opened: the record of an earlier transaction could not be settled, because the connected node no longer keeps the blocks of that time. Nothing was paid. Run once through a node that keeps old blocks: add --rpc {rpc} to the end of the command.",
    oldRecordSettled: "     The record of a channel open left by an earlier run was settled: that transaction never got into a block, and nothing was paid.",
    longOpenUnconfirmed: "     The open transaction was sent, but the network finalizes blocks late, so its outcome was not confirmed in time ({error}); the miner was asked nothing.",
    longSpendLate: "     The channel transaction was not finalized within 120 s (the network is busy). Not given up: the chain is watched until the transaction's lifetime ends (~{sec} s at most)…",
    longSpendLateUnread: "     The channel transaction was not finalized within 120 s (the network is busy). Not given up: the chain is watched until the transaction's lifetime ends…",
    longSpendLanded: "     The transaction was finalized; the session goes on.",
    longUnconfirmed: "[{n}] The channel open could not be confirmed; not the miner's fault, the network is slow. If the channel opened, the payment stays locked and is refunded when the window ends (~{min} min): recover --send or the next spend does it.",
    unsignedSpend: "     No channel was opened: the RPC endpoint's view of the chain is behind right now, so FLOP's SDK did not sign ({error}). Nothing was sent and no fee was paid; trying again in {sec} s.",
    unsignedStop: "The RPC endpoint's view of the chain was behind {n} times in a row; nothing was paid. Run again in a few minutes; if it keeps happening, add --rpc {rpc} to the end of the command to use another endpoint.",
    longOpenFailedTx: "     The channel could not open ({error}); nothing was escrowed, but the open transaction's fee was paid. Trying the next miner.",
    longOpenDead: "     The channel could not open: its transaction did not get into a block in time, the network is congested ({error}). Nothing was paid; trying the next miner.",
    longOpenSettling: "     The chain does not show the channel. Waiting until the open transaction's lifetime is over (~{sec} s); then the definite result is shown.",
    longOpenLost: "     Settled: the open transaction did not get into a block (the network is congested), so no channel opened. Nothing was paid; trying the next miner.",
    longOpenedLate: "[{n}] The channel opened, but its confirmation came too late for the session to start; not the miner's fault, the network is slow. The payment is locked in the channel and is refunded when the window ends (~{min} min): recover --send or the next spend does it.",
    longNeedsTable: "--turns works with the data table; it cannot be combined with --prompt or --input-tokens 0.",
    badTurns: "--turns takes a whole number from 2 to {max} (got: {value}).",
    badParallel: "--parallel takes a whole number from 1 to {max} (got: {value}).",
    parallelNeedsTurns: "--parallel works with multi-turn sessions only: add --turns 12 to the command too.",
    badLongWindow: "--long-window takes no value: write just --long-window (got: {value}).",
    longWindowNeedsTurns: "--long-window works with multi-turn sessions only: add --turns 12 to the command too.",
    longWindowOn: "Long window on: a session's channel may stay open for up to {blocks} blocks (about {hours} hours). More turns fit; a session may pay more, still at most --max-per-session.",
    planParallel: "At most {n} sessions run side by side, each on its own miner. The [1], [2]... at the start of a line is the session's number.",
    parallelFinishing: "No new session will open; the {n} running session(s) are finished and paid. Keep this window open.",
    longStoppingMany: "Stopping: each of the {n} running sessions is closed once its turn ends (up to ~10 min, until it can pay for the work done). Press Ctrl+C again to quit at once (then recover refunds the channels).",
    sdkRecovery: "     SDK recovery: {code} ({outcome})",
    openUnknown: "     The network did not finalize the channel open in time; the channel may still have opened. The tool watches it and refunds it when it expires.",
    minLearned: "     This miner asks at least {min} FLOP per session; the tool remembers that for 24 hours.",
    paymentPending: "     The miner replied, but its payment on chain could not be confirmed. Watching the channel: if the miner settles it counts, otherwise it is refunded when it expires.",
    paymentLanded: "     The miner settled the payment on chain ✓ ({paid} FLOP to the miner). Counted as done.",
    computeLanded: "     Compute processed: {gn} G_n, vouchers ≈ {voucher} (from FLOPScan's record).",
    cheapestHint: "No suitable miner under the per-session cap ({cap} FLOP). The cheapest is {host}: {need} FLOP. To try it: --max-per-session {need}",
    channelSaved: "     Channel journaled: {channel}",
    channelAdopted: "The FLOP SDK's session journal has a channel this tool's journal did not know: {channel} ({amount} FLOP). Added to the pending channels; it is refunded like the others once it expires.",
    waitRefund: "     Waiting to refund: block {block} / {until} (~{min} min). Keep this open; if you close it, run recover later.",
    waitChain: "     The channel is not on chain yet; watching for a few minutes...",
    channelClosed: "     Channel closed; nothing left locked.",
    paymentUnclear: "     Channel closed, nothing left locked; FLOPScan does not show yet whether the miner was paid. If it shows up later, the tool counts the session at the next status, claim or spend.",
    paymentLandedLater: "An earlier session's payment showed up on FLOPScan ✓ (channel {channel}, {paid} FLOP to the miner); counted as done.",
    longReply: "Note: --max-tokens {n} asks for a very long reply. The SDK waits up to ~4 min (255 s) for the miner's reply; on slow miners the session can time out. 4096 or less is safer.",
    refunded: "     Refunded: {amount} FLOP (tx {tx})",
    finalized: "     Payment finalized: {paid} FLOP to the miner (tx {tx})",
    refundLater: "     Refund later: node kfa.mjs recover --keystore <file> --wait",
    rpcError: "     Network error: {error} (retrying)",
    lowBalance: "Balance too low: {free} FLOP; one session needs ~{need} FLOP. For the faucet: --claim",
    budgetDone: "Budget reached: {spent} / {budget} FLOP.",
    claiming: "Asking the faucet for the agent grant...",
    faucetBusy: "     The faucet is busy (nothing was paid); trying again with a new claim number in {sec} s ({attempt}/{max})...",
    faucetRetry: "     The faucet could not answer; sending the same request again in {sec} s ({attempt}/{max})...",
    faucetBusyFinal: "The faucet is busy right now ({detail}); nothing was paid. Run claim again in a few hours, or add --retry-minutes 180 to the command to keep trying longer.",
    faucetBusyFinalPatient: "No room at the faucet after {n} tries ({detail}); nothing was paid. Try again in a few hours.",
    claimingPatient: "Asking the faucet for the agent grant; while it is busy, trying again for {min} minutes (Ctrl+C stops)...",
    claimPatientProgress: "     … try {n}: the faucet is busy ({detail}); about {left} more minutes...",
    queueFull: "queue full",
    capacityFull: "capacity full",
    faucetFullRetry: "     The faucet is at capacity and the claim did not get in (nothing was paid); sending the same request again in {sec} s ({attempt}/{max})...",
    claimQueuedRetry: "     The claim is in the faucet's queue and the grant is not sent yet; asking again with the same request in {sec} s ({attempt}/{max}; it is never paid twice)...",
    claimQueuedPatient: "     … try {n}: the claim is in the faucet's queue and the grant is not sent yet; asking again with the same request (about {left} more minutes)...",
    claimTaken: "     The faucet took the claim into its queue; its result is asked for with the receipt and shows as soon as it is paid or dropped (it is never paid twice)...",
    claimQueued: "The claim is in the faucet's queue; the grant is sent to this wallet when its turn comes. Run claim again in a few minutes: the tool asks with the same request and shows the result (it is never paid twice).",
    claimUnpaid: "     The faucet could not send the grant, nothing was paid ({detail}); asking again with a new claim number...",
    claimDropped: "     The faucet dropped the queued claim without paying it; asking again with a new claim number...",
    claimHeld: "     The claim is in the faucet's queue, but its last answer is different: {detail}. The grant may still arrive; watching the balance and asking again with the same request in {min} min (about {left} more minutes)...",
    claimLastAnswer: "     The faucet's last answer: {detail}",
    claimDead: "     For {min} minutes the faucet has answered this request's status with HTTP 502 and has not once said it is queued or paid. In FLOP's guide a 502 on that endpoint means \"the grant could not be sent, sign a new request\". The old request was dropped, a new one is being signed...",
    claimUnansweredPatient: "     If this answer goes on, after {limit} minutes the tool counts the request as dropped unpaid and signs a new one by itself.",
    claimUnanswered: "Note: for {min} minutes the faucet has answered this request's status with HTTP 502; the request may have been dropped unpaid. If this goes on, the tool drops the old request and signs a new one by itself (at minute {limit} at the earliest; just run claim again). To skip the wait, add --new to the command.",
    claimNewForced: "     The saved request was dropped (--new); a new one is being signed. If the old one was paid, its grant is already in your wallet; dropping the request does not take it back.",
    transferFailedRetry: "     The faucet could not send the grant (nothing was paid); trying again with a new claim number in {sec} s ({attempt}/{max})...",
    transferFailed: "The faucet could not send the grant; nothing was paid. Run claim again in a few minutes.",
    signingHeld: "The faucet is not sending grants to anyone right now; nothing was paid. Run claim again a little later, or add --retry-minutes 180: the tool keeps trying until the faucet pays again.",
    signingHeldRetry: "     The faucet is not sending grants to anyone right now (a temporary hold; nothing was paid); sending the same request again in {sec} s (about {left} more minutes)...",
    nonceRaised: "     The faucet asked for a higher claim number; trying again with a new one...",
    rateLimitedPause: "     The faucet asked us to slow down (HTTP 429); waiting {min} minutes, then sending the same request again...",
    faucetUnreachableRetry: "     Could not reach the faucet ({detail}); trying again in {sec} s...",
    faucetUnknownRetry: "     The faucet's answer is unclear ({detail}); sending the same request again in {sec} s (it is never paid twice)...",
    claimUnreachable: "Could not reach the faucet ({detail}); the claim was not sent and nothing was paid. Check your internet connection and run claim again.",
    keepAwake: "     The Mac will not sleep until this finishes; keep the lid open.",
    keepAwakeLong: "The Mac will not sleep until the multi-turn sessions are over; keep the lid open.",
    spendNotFinal: "Note: {n} session payment(s) are not final yet (the challenge window is still open). The faucet's 10 FLOP needs a settled payment; when the window ends, the next claim or spend finalizes it by itself (to wait now: recover --wait).",
    needFinalSpend: "No grant: the faucet sees less than 0.425 FLOP of settled payments to independent miners since your last grant. Finish a session with spend first (recover --wait for a half-done one), then run claim again in a few minutes.",
    walletCap: "This wallet has reached the faucet's 24-hour grant limit. Next claim: {at} (your computer's clock).",
    faucetDailyCap: "The faucet's shared daily limit is used up; nothing was paid. Run claim again after {at} (your computer's clock); the tool sends the same request.",
    faucetBlocked: "Cloudflare in front of the faucet blocked this connection ({detail}); the claim did not reach the faucet. Retrying does not help: try once a few hours later; if it persists, FLOP has to fix it (flop-labs/network #2203).",
    locale: "en-GB",
    rpcUnreachable: "Could not connect to the FLOP network ({rpc}): it is very slow or not answering right now. Try again in a few minutes.",
    rpcWait: "     The connection to the FLOP network dropped; waiting for it to come back (up to {min} min)...",
    connectRetry: "     Could not connect; trying again in {sec} s (for up to ~{min} min)...",
    rpcTryBackup: "     {from} did not answer; trying a backup endpoint: {to}",
    rpcBackup: "     Connected through a backup RPC endpoint: {rpc} (checked to be the FLOP Testnet; transactions are signed on this computer, the endpoint only relays them)",
    rpcWrongChain: "     {rpc} serves another chain; it is not used in this run.",
    rpcNoise: "     (The connection to the FLOP network dropped; the tool reconnects by itself)",
    rpcBusy: "     (FLOP's public connection point is very busy right now; the tool waits a little and asks again)",
    strayError: "     (An unexpected error happened in the background; the tool goes on: {error})",
    faucetEmptyRetry: "     The faucet is out of funds (FLOP's operator refills it); sending the same request again in {min} min, it is never paid twice (about {left} more minutes)...",
    faucetEmpty: "The faucet is out of funds right now; it pays again once FLOP's operator refills it (this is not the daily limit). The same request is kept. To keep trying while you wait: claim --retry-minutes 720 (it is never paid twice).",
    ipCapWait: "     This connection (IP) reached its limit of 3 grants per 24 hours; the first slot frees up around {at}. Waiting until then, then sending the same request...",
    ipCap: "This connection (IP) reached its limit of 3 grants per 24 hours (every wallet on the connection counts). The first slot frees up around {at}; run claim then, or wait with --retry-minutes. The same request is kept.",
    ipCapWaitRetry: "     This connection (IP) reached its limit of 3 grants per 24 hours; sending the same request again in {min} min...",
    ipCapLater: "This connection (IP) reached its limit of 3 grants per 24 hours (every wallet on the connection counts). Run claim again in a few hours, or wait with --retry-minutes. The same request is kept.",
    minerCooledDown: "     {host} did not acknowledge the channel; it is skipped for 6 hours.",
    minerCooledDownSlow: "     {host} acknowledged late or was not ready; it is skipped for 6 hours.",
    minerCooledDownUnserved: "     {host} did not serve the channel opened for it; it is skipped for 6 hours.",
    minerCooledDownCut: "     {host} cut a turn off; it is skipped for 6 hours.",
    minerCooledDownAway: "     {host} stopped answering; it is skipped for 6 hours.",
    minerCooledDownDropped: "     {host} took back an open channel's capacity; it is skipped for 6 hours.",
    minerCooledDownSlowTurn: "     {host} is very slow; it is skipped for 6 hours so the next sessions go to another miner.",
    minersCooling: "Skipping {n} miner(s) that left a channel unacknowledged in the last 6 hours, or share a server with one.",
    promptData: "{question} (+ a data table of ~{tokens} tokens)",
    capacityGone: "     {host} filled up before the open (no free capacity left on chain); moving to the next miner, nothing paid.",
    errorDetail: "     Detail ({stage}): {detail}",
    badInputTokens: "--input-tokens can be at most {max} (given: {value}).",
    reason_overbooked: "overbooked (in the last hour {detail} channels opened with no capacity)",
    reason_swamped: "swamped ({detail} of its latest channels still open)",
    reason_stalled: "seems to have stopped working (last paid {detail} min ago, its channels wait)",
    reason_turned_away: "turned away the latest channels opened with about this payment ({detail})",
    reason_fleet_away: "the same operator's miners turned away the latest channels opened with about this payment ({detail})",
    operatorCooledDown: "     The {n} other miner(s) on the same server are skipped for 6 hours too.",
    walletBusy: "Another kfa command is running with this wallet ({command}, PID {pid}). If both write the journal at once, records can be lost; run this again once it ends (or press Ctrl+C in that window first).",
    walletBusyStatus: "Note: another command is running with this wallet right now ({command}, PID {pid}); this only reads.",
    claimLanded: "The grant reached this wallet: +{amount} FLOP (the claim was queued; seen in the balance without waiting for the faucet's answer).",
    claimAlreadyPaid: "This request's grant arrived earlier (the balance did not change); sending a new request for the latest spending...",
    rpcLost: "No connection to the FLOP network for a long time ({rpc}). Run the command again once it is back; for a half-done channel run recover --wait first.",
    badFeeCeiling: "--max-fee-multiplier needs a number from 1 to {max}, e.g. 100 (given: \"{value}\").",
    feeCapHint: "To spend anyway, add --max-fee-multiplier {max} to the command; fees are now ~{session} FLOP per session (on top of the payment).",
    feeCapHintPlain: "To spend anyway, add --max-fee-multiplier {max} to the command (fees are high; on top of the payment).",
    faucetLimitedFor: "The faucet briefly rate-limited this connection (HTTP 429, too many requests). Run claim once in {min} minutes; the tool sends the same request.",
    faucetLimited: "The faucet briefly rate-limited this connection (HTTP 429, too many requests). Wait 15–30 minutes, then run claim once; the tool sends the same request.",
    claimOk: "Faucet accepted: {amount} FLOP (tx {tx})",
    claimFail: "Faucet refused: {error}",
    claimUnknown: "Faucet outcome unknown ({detail}). The same request (nonce {nonce}) is sent again on the next claim; run claim again in a few hours.",
    tooManyFails: "{n} failed sessions in a row; the network or the miners may be very busy right now. Stopped so fees are not wasted; try again in 30–60 minutes.",
    tooManyFree: "{n} channels in a row could not open; none of them cost a payment or a fee. Blocks are full and your tip is too low to get into one: add --tip {more} to the command and try again.",
    tooManyFreeTipped: "{n} channels in a row could not open; none of them cost a payment or a fee. The network is very busy right now; your tip is enough, and a higher one does not move an open further ahead. Try again in 30–60 minutes; if it keeps happening, add --rpc {rpc} to the command to use another endpoint.",
    tooManyUnsent: "{n} channels in a row could not open; none of them was sent to the network, so no payment or fee left the wallet. The connected node or the miners may be the problem: try again in a few minutes; if it keeps happening, add --rpc {rpc} to the end of the command to use another endpoint.",
    congested: "The network is very busy right now: only {pct}% of the channels opened to miners in the last 2 hours were paid ({paid} paid, {bad} failed; FLOPScan). At such times most sessions end in a refund and the network fees are lost; we suggest trying again in 30–60 minutes.",
    congestedAsk: "Continue anyway? (y/n)",
    congestedYes: "With --yes it does not start while the network is this busy (to try anyway, add --ignore-busy).",
    summary: "Summary: {ok} sessions done, {fail} failed. Spent: {spent} FLOP. Network fees: ~{fees} FLOP. Balance: {before} → {after} FLOP.",
    summaryLocked: "{amount} FLOP is locked in {n} unfinished channel(s): refundable once the window ends (recover --send or the next spend; while the refund fee is above the amount, it waits for fees to fall).",
    summaryReturned: "Meanwhile {amount} FLOP came back from earlier channels (in the balance, left out of the fees).",
    summaryUnasked: "Meanwhile ~{amount} FLOP arrived in the wallet (most likely a faucet grant that was still queued; left out of the fees).",
    summaryCompute: "Compute processed: {gn} G_n, vouchers ≈ {voucher}. Vouchers follow the compute processed, not the amount paid (since the network upgrade of 16 December); the faucet grant is twice the payment.",
    recoverNone: "No pending channel.",
    recoverRow: "{channel} ({status}): {action}",
    recoverDryRun: "     Ready to submit. To submit: --send",
    interrupted: "Stopped. Any open channel is journaled: node kfa.mjs recover --keystore <file> --wait",
    journal: "Journal: {settled} sessions done (total {spent} FLOP), {open} pending channels.",
    pendingRow: "  {channel} · {status} · {host} · {at}",
    faucetPending: "Faucet: a request with an unknown outcome exists (nonce {nonce}); claim repeats it.",
    needKeystore: "--keystore is required: the flop-wallet-*.json file from DID Studio.",
    errorPrefix: "error: ",
    runtimeIncompatible: "FLOP upgraded the network and this version of the tool ({version}) cannot work with it. Update the tool (step 9 of the guide): https://github.com/kriptolia/flop-agent/blob/main/GUIDE.md#9-updating",
    updateAvailable: "A new version is out: {latest} (you have {current}). To update, see step 9 of the guide: https://github.com/kriptolia/flop-agent/blob/main/GUIDE.md#9-updating",
    feeNow: "Network fees right now: ~{open} FLOP to open a channel (every session), ~{refund} FLOP more for the refund if a session fails (on top of the payment).",
    feeHigh: "Network fees are very high right now: one session's fees exceed a quarter of its payment. It is better to spend once fees fall.",
    feeHighYes: "With --yes, no spending was started while fees are this high. To spend anyway, add --ignore-fees to the command.",
    feeRose: "Network fees rose (~{session} FLOP per session); spending stopped. Run again once fees fall (or add --ignore-fees).",
    feeCap: "The network fee multiplier is {now} right now; FLOP's SDK opens no new session above {max}. No session was opened and nothing was paid. Run again once fees fall.",
    badOption: "Unknown option: {names}. Check the spelling; option names start with two dashes (e.g. --max-per-session 3). All options: node kfa.mjs --help --lang en",
    badExtra: "The command has words the tool does not understand: {words}. Each option name starts with two dashes and takes one value (e.g. --budget 5); put the --prompt text in quotes.",
    badAmount: "Write a FLOP amount for {name}, e.g. 3 or 0.9 (got \"{value}\").",
    badTip: "--tip takes a FLOP amount from 0 to {max}, e.g. 0.3 (got \"{value}\").",
    tipNote: "Tip: {tip} FLOP is added to a channel open (on top of the network fee). While blocks are full an untipped transaction does not get into one; a tip above ~{enough} FLOP does not move it further ahead. To change it add e.g. --tip 0.2 to the command, to turn it off --tip 0.",
    tipOff: "The tip is off (--tip 0): while blocks are full, transactions may not get into a block.",
    badInt: "Write a positive whole number for {name}, e.g. 5 (got \"{value}\").",
    passwordPrompt: "Wallet (DID) password (hidden): ",
    badPassword: "Could not open the wallet: wrong password or a damaged file.",
    walletMissing: "Wallet file not found: {path}. Replace flop-wallet-XXXX.json in the command with your own file name. Easiest: drag the file into the terminal window; it writes the full path for you.",
    walletNotKeystore: "This is not a FLOP wallet file: {path}. Use the flop-wallet-….json file from \"Download wallet file\" in step 2 of DID Studio (not the technocore-identity-….json backup).",
    action_wait: "waiting (block {until})",
    action_wait_chain: "not on chain yet, waiting",
    action_timeout: "refundable (timeout)",
    action_expireForceOpen: "refundable (expireForceOpen)",
    action_finalize: "payment can be finalized (finalize)",
    action_done: "closed",
    action_unknown: "unknown state, check by hand",
    action_uneconomic: "the refund fee is too high for what the channel holds; sent once fees fall",
    refundUneconomic: "     The refund fee now (~{fee} FLOP) is too high for what the channel holds ({amount} FLOP); no refund was sent. The money waits in the channel; recover --send takes it back once fees fall.",
    refundUnconfirmed: "     The refund was sent, but the network finalizes blocks late and its outcome was not seen (channel {channel}); the next command looks again.",
    refundsUneconomic: "     {n} earlier channels hold {amount} FLOP in total: the refund fee now (~{fee} FLOP) is too high for what each of them holds, so no refund was sent. The money stays in the channels; recover --send takes it back once fees fall.",
    state_Open: "open",
    state_PendingAck: "waiting for the miner's acknowledgement",
    state_Settling: "payment settling",
    state_Closed: "closed",
    state_none: "not on chain",
    state_unknown: "preparing",
    reason_inactive: "inactive",
    reason_blacklisted: "blacklisted",
    reason_no_calibration: "no calibration",
    reason_unavailable: "unavailable",
    reason_no_flopscan: "no FLOPScan data",
    reason_mostly_refunded: "paid/failed sessions in the last 2 hours {detail}",
    reason_no_proof: "no proof",
    reason_timeout: "no answer (timeout)",
    reason_unreachable: "unreachable",
    reason_proof_http: "endpoint answered HTTP {detail}",
    reason_proof_too_large: "endpoint answer too large",
    reason_bad_proof: "endpoint answer unreadable",
    reason_wrong_network: "another network",
    reason_endpoint_of_another_account: "endpoint belongs to another account",
    reason_not_ready: "not ready",
    reason_no_model: "reports no model",
    reason_other_model: "serves another model ({detail})",
    reason_no_cap: "no capacity",
    reason_fully_reserved: "capacity fully reserved",
    reason_too_many_reservations: "too many open reservations",
    reason_no_capacity: "not enough capacity",
    reason_escrow_above_cap: "needs at least {detail} FLOP (above the per-session cap)",
    reason_slow_rate: "slow channel rate: not even two turns fit in the longest session",
    reason_below_big_order: "planned order under 9,900,000 gN (big-order formula: small orders are not opened)",
    reason_no_rate: "no capacity rate to read",
    reason_no_identity: "its proof lacks the model identity or session key",
    reason_over_budget: "above the remaining budget ({detail} FLOP)",
    reason_low_balance: "balance too low ({detail} FLOP)",
    reason_no_recent_paid: "no paid session in the last 2 hours",
  },
};

export function makeT(lang) {
  const table = MESSAGES[lang] ?? MESSAGES.id;
  return (key, vars = {}) => String(table[key] ?? MESSAGES.en[key] ?? key)
    .replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? `{${k}}` : String(vars[k])));
}

/** "proof_http:503" -> the reason sentence with its detail; unknown codes stay as they are. */
export function reasonText(t, reason) {
  const i = reason.indexOf(":");
  const code = i === -1 ? reason : reason.slice(0, i);
  const detail = i === -1 ? "" : reason.slice(i + 1);
  const text = t(`reason_${code}`, { detail });
  return text === `reason_${code}` ? reason : text;
}

const REASON_GROUPS = {
  escrow_above_cap: "cap",
  over_budget: "budget", low_balance: "budget",
  no_recent_paid: "record", mostly_refunded: "record", stalled: "record", turned_away: "record", fleet_away: "record", overbooked: "busy", swamped: "busy",
  fully_reserved: "busy", too_many_reservations: "busy", no_capacity: "busy", no_cap: "busy", unavailable: "busy",
  slow_rate: "busy", no_rate: "busy", no_identity: "not_ready", below_big_order: "busy",
  not_ready: "not_ready",
  timeout: "unreachable", unreachable: "unreachable", proof_http: "unreachable", proof_too_large: "unreachable", bad_proof: "unreachable",
  no_flopscan: "no_data",
  other_model: "model", no_model: "model",
};
const GROUP_ORDER = ["cap", "budget", "record", "busy", "not_ready", "unreachable", "no_data", "model", "other"];

/**
 * A faucet claim nonce: the nanosecond clock, as DID Studio signs it, and above `floor` (the address's
 * previous nonce). The faucet wants each claim's nonce above the previous one, so a millisecond nonce
 * after a DID Studio claim is refused as already used.
 */
export function nextClaimNonce(nowMs, floor = 0n) {
  const ns = BigInt(Math.floor(nowMs)) * 1000000n;
  return (ns > floor ? ns : floor + 1n).toString();
}

/**
 * The count of bare 502s about a claim's receipt after one more answer to its status read: { since, reads }, or
 * undefined when there is none. A bare 502 (no reason in its body: a gateway's page, an empty answer) adds to the
 * count. "Pending" (202), "paid" (200), a 502 that names its reason and "receipt unknown" (404) are answers of their
 * own and end it. Anything else (busy, rate limited, blocked at the edge, another 5xx) says nothing about the claim
 * and leaves the count as it is.
 */
export function receiptAnswerCount(count, status, body, nowMs) {
  let said = null;
  try {
    said = JSON.parse(body);
  } catch { /* a gateway's page */ }
  if (status === 502 && typeof said?.reason !== "string") {
    const valid = count !== null && typeof count === "object" && Number.isFinite(count.since) && Number.isSafeInteger(count.reads) && count.reads > 0;
    return valid ? { since: count.since, reads: count.reads + 1 } : { since: nowMs, reads: 1 };
  }
  return [200, 202, 404, 502].includes(status) ? undefined : count;
}

/**
 * For how many minutes a claim's receipt has been answered by bare 502s, once that is past doubt: at least `reads` such
 * answers over at least `ms`. Otherwise null. The faucet answers so about a claim it took and then dropped unpaid
 * (24–25 December), and the SDK reports that as "still pending" for as long as it is asked.
 */
export function deadReceiptMinutes(count, nowMs, { ms, reads }) {
  if (count === null || typeof count !== "object") return null;
  if (Number.isFinite(count.since) === false || Number.isSafeInteger(count.reads) === false || count.reads < reads) return null;
  const waited = nowMs - count.since;
  return waited >= ms ? Math.round(waited / 60e3) : null;
}

/**
 * fetch() for a claim run, with three things the SDK's faucet client leaves to its caller:
 * - /chain is read once per `ttlMs`: network and genesis cannot change within a run, and every request counts toward the
 *   faucet's edge rate limit;
 * - a single request without an answer is given up after `answerMs`, however long the claim itself may take;
 * - the receipt of a claim the faucet took is kept (`receipts`: get(nonce), set(nonce, receipt), forget(receipt)). The
 *   claim itself has to get past "capacity full" every time it is sent, its receipt does not, and the receipt shows at
 *   once that the faucet paid or dropped the claim. So a claim with a receipt is not sent again: the SDK gets the
 *   receipt back and goes on asking for the result. Every other time the claim does go out, in case the faucet lost it.
 *   The SDK reports any other answer about a receipt as "still pending"; `receipts.told(status, body)` gets it as it is,
 *   and `receipts.heard(status, body)`, when there is one, gets every answer about a receipt, the good ones too.
 */
export function claimFetch(inner, receipts, { ttlMs = 30 * 60e3, answerMs = 60e3, now = () => Date.now() } = {}) {
  let chain = null;
  let asked = null; // the receipt the last claim was answered with from here
  const json = (body, status, headers = {}) => new Response(body, { status, headers: { "content-type": "application/json", ...headers } });
  /** One request with its whole (short) answer, within `answerMs` and the caller's own signal. */
  const send = async (input, init) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(new DOMException("no answer in time", "TimeoutError")), answerMs);
    const passOn = () => stop.abort(init.signal.reason);
    if (init?.signal?.aborted) passOn();
    init?.signal?.addEventListener("abort", passOn, { once: true });
    try {
      const res = await inner(input, { ...init, signal: stop.signal });
      const body = await res.text();
      const headers = new Headers(res.headers);
      headers.delete("content-encoding");
      headers.delete("content-length");
      return { status: res.status, body, answer: new Response(body === "" ? null : body, { status: res.status, headers }) };
    } finally {
      clearTimeout(timer);
      init?.signal?.removeEventListener("abort", passOn);
    }
  };
  return async (input, init) => {
    let url = null;
    try {
      url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : String(input?.url ?? ""));
    } catch { /* not a URL: pass it through */ }
    if (url === null || url.hostname.startsWith("faucet.") === false) return inner(input, init);
    const method = String(init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
    if (method === "GET" && url.pathname === "/chain") {
      if (chain !== null && chain.origin === url.origin && now() - chain.at < ttlMs) return json(chain.body, 200);
      const { status, body, answer } = await send(input, init);
      if (status === 200) chain = { origin: url.origin, at: now(), body };
      return answer;
    }
    if (method === "POST" && url.pathname.endsWith("/agent-claims")) {
      let claim = null;
      try {
        claim = JSON.parse(init.body);
      } catch { /* not a claim of ours */ }
      const receipt = claim?.async === true ? receipts.get(claim.nonce) : null;
      if (receipt && asked !== receipt) {
        asked = receipt;
        return json(JSON.stringify({ success: false, status: "pending", receipt }), 202, { "retry-after": "1" });
      }
      asked = null;
      const { status, body, answer } = await send(input, init);
      const taken = status === 202 ? /"receipt"\s*:\s*"(0x[0-9a-f]{32})"/.exec(body)?.[1] : undefined;
      if (claim !== null && taken !== undefined && taken !== receipt) receipts.set(claim.nonce, taken);
      return answer;
    }
    const { status, body, answer } = await send(input, init);
    if (url.pathname.endsWith("/agent-claims/status")) {
      receipts.heard?.(status, body);
      if (status >= 400) {
        receipts.told(status, body);
        // "receipt_unknown": only the claim itself can tell now.
        if (status === 404) receipts.forget(String(new Headers(init?.headers).get("authorization")).replace(/^Bearer /i, ""));
      }
    }
    return answer;
  };
}

/** The floor in the faucet's 409 answer ("sign a nonce greater than N"), or null. */
export function nonceFloorFrom(text) {
  const m = /greater than (\d{1,19})\b/i.exec(String(text ?? ""));
  return m === null ? null : BigInt(m[1]);
}

/** Skipped miners counted by kind of reason, most common first: [[group, count], ...]. */
export function summarizeSkipped(skipped) {
  const counts = new Map();
  for (const c of skipped) {
    const group = REASON_GROUPS[String(c.reason).split(":")[0]] ?? "other";
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || GROUP_ORDER.indexOf(a[0]) - GROUP_ORDER.indexOf(b[0]));
}

/**
 * Bare open (tanpa offer miner) hanya boleh ke miner berriwayat bersih: tidak sedang cooldown
 * (termasuk cooldown fleet karena menolak deposit), dan channel terakhirnya tidak ada yang
 * ditolak/ditinggalkan. Miner lain hanya boleh dibuka di atas offer bertanda tangannya sendiri.
 * `ends` adalah riwayat channel miner itu, terbaru dulu: { end: "paid"|"dropped"|... }.
 */
export function bareOpenAllowed({ cooling = false, ends = [] } = {}) {
  if (cooling) return false;
  const recent = ends.slice(0, 3);
  return recent.every((x) => x.end === "paid");
}
