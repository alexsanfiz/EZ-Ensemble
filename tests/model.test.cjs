const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const html = fs.readFileSync(
  require("node:path").join(__dirname, "../Index.html"),
  "utf8",
);
const context = vm.createContext({});
vm.runInContext(
  html.match(/<script id="model">([\s\S]*?)<\/script>/)[1] +
    "\nthis.model=EZModel;",
  context,
);
const M = context.model;
const d = M.seed();
let chart = M.generate(d, "orchestra");
assert.equal(
  chart.length,
  M.roster(d, "orchestra").filter((s) => s.status === "Accepted").length,
);
assert.equal(new Set(chart.map((s) => s.id)).size, chart.length);
assert.equal(
  chart.find((s) => s.section === "Flute" && s.seat === 1).id,
  "BCA-001",
  "highest freshman is not principal in a large section",
);
assert.equal(chart.find((s) => s.id === "BCA-002").seat, 2);
assert(!chart.some((s) => s.id === "BCA-020"), "pending applicants excluded");
const unchanged = JSON.stringify(M.generate(d, "choir"));
d.rosters.band["BCA-001"] = "Accepted";
d.parts.band["BCA-001"] = "Piccolo";
assert(
  M.generate(d, "band").some(
    (s) => s.id === "BCA-001" && s.section === "Piccolo",
  ),
);
assert.equal(
  JSON.stringify(M.generate(d, "choir")),
  unchanged,
  "other ensembles unchanged",
);
d.charts.orchestra = chart;
d.published.orchestra = { seats: structuredClone(chart) };
const moved = M.move(chart, "BCA-001", "BCA-003");
assert.equal(moved.find((s) => s.id === "BCA-001").seat, 4);
assert.equal(
  moved.find((s) => s.id === "BCA-002").seat,
  1,
  "intervening students shift in order",
);
assert.throws(
  () => M.move(chart, "BCA-001", "BCA-005"),
  /own instrument section/,
);
assert.equal(M.move(chart, "BCA-001", "BCA-001"), chart);
d.charts.orchestra = moved;
d.rosters.orchestra["BCA-003"] = "Removed";
const reconciled = M.reconcile(d, "orchestra");
assert(!reconciled.some((s) => s.id === "BCA-003"));
assert.equal(
  reconciled.find((s) => s.id === "BCA-001").seat,
  moved.find((s) => s.id === "BCA-001").seat - 1,
  "unaffected manual order retained",
);
assert(
  d.published.orchestra.seats.some((s) => s.id === "BCA-003"),
  "published chart is separate",
);
d.rosters.orchestra["BCA-020"] = "Accepted";
d.charts.orchestra = reconciled;
assert(
  M.reconcile(d, "orchestra").some((s) => s.id === "BCA-020"),
  "accepted student added once",
);
assert(
  M.generate(d, "band").some((s) => s.id === "BCA-001"),
  "membership retained in another ensemble",
);
assert.equal(
  M.csv([["a,b", 'say "hello"', "=1+1"]]),
  '"a,b","say ""hello""","\'=1+1"',
);
for (const script of html.matchAll(/<script id="[^"]+">([\s\S]*?)<\/script>/g))
  new vm.Script(script[1]);
console.log(
  "Passed: model invariants, independent rosters, generation, drag reorder, registrations, reconciliation, publication snapshots, CSV escaping, and script syntax.",
);

const registrations = M.seed();
M.register(registrations, {
  ensemble: "orchestra",
  instrument: "Piccolo",
  note: "Second instrument",
});
assert.equal(
  registrations.applications.filter((a) => a.ensemble === "orchestra").length,
  2,
);
assert.equal(
  registrations.parts.orchestra["BCA-001"],
  "Flute",
  "pending second audition does not replace accepted part",
);
assert.throws(
  () =>
    M.register(registrations, { ensemble: "orchestra", instrument: "Piccolo" }),
  /already registered/,
);
assert.throws(
  () =>
    M.register(registrations, { ensemble: "orchestra", instrument: "Trumpet" }),
  /profile first/,
);
const piccolo = registrations.applications.find(
  (a) => a.instrument === "Piccolo",
);
M.withdraw(registrations, piccolo.id);
assert.equal(
  registrations.rosters.orchestra["BCA-001"],
  "Accepted",
  "withdrawing second instrument keeps first accepted registration",
);
M.register(registrations, { ensemble: "band", instrument: "Flute" });
M.register(registrations, { ensemble: "band", instrument: "Piccolo" });
const flute = registrations.applications.find(
  (a) => a.ensemble === "band" && a.instrument === "Flute",
);
M.withdraw(registrations, flute.id);
assert.equal(
  registrations.rosters.band["BCA-001"],
  "Pending",
  "second pending registration retained",
);
const remaining = registrations.applications.find((a) => a.ensemble === "band");
M.withdraw(registrations, remaining.id);
assert.equal(registrations.rosters.band["BCA-001"], "Removed");
assert.throws(() => M.withdraw(registrations, "a1"), /pending/);
console.log(
  "Passed: multiple instruments per ensemble, duplicate and profile validation, and independent withdrawals.",
);
