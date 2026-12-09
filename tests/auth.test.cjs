const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  crypto = require("node:crypto"),
  path = require("node:path");
const properties = new Map([
    ["MS_CLIENT_ID", "test-client"],
    ["MS_CLIENT_SECRET", "test-secret"],
    ["MS_TENANT_ID", "common"],
  ]),
  cache = new Map();
let profile;
const context = vm.createContext({
  console,
  Utilities: { getUuid: () => crypto.randomUUID() },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => properties.get(k) || null,
      setProperty: (k, v) => properties.set(k, v),
      getProperties: () => Object.fromEntries(properties),
    }),
  },
  CacheService: {
    getUserCache: () => {
      throw Error("OAuth must not use Google-user-scoped cache");
    },
    getScriptCache: () => ({
      get: (k) => cache.get(k) || null,
      put: (k, v) => cache.set(k, v),
      remove: (k) => cache.delete(k),
    }),
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ScriptApp: {
    getService: () => ({
      getUrl: () => "https://script.google.com/macros/s/test/exec",
    }),
  },
  UrlFetchApp: {
    fetch: (url) => ({
      getResponseCode: () => 200,
      getContentText: () =>
        JSON.stringify(
          url.includes("/token") ? { access_token: "test-token" } : profile,
        ),
    }),
  },
});
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "../Code.js"), "utf8"),
  context,
);
const state = (url) => new URL(url).searchParams.get("state");
assert.throws(() => context.startSignIn("admin"), /Choose/);
const first = context.startSignIn("teacher");
assert.equal(new URL(first).searchParams.get("prompt"), "login");
assert.equal(
  new URL(first).searchParams.get("redirect_uri"),
  "https://script.google.com/macros/s/test/exec",
);
profile = {
  id: "microsoft-personal-1",
  displayName: "Enric Soni",
  mail: "enricsoni14@gmail.com",
};
const key = context.finishSignIn_({ state: state(first), code: "valid" }),
  user = context.currentScorer(key);
assert.equal(user.name, "Enric Soni");
assert.equal(user.role, "teacher");
assert.equal(user.email, "enricsoni14@gmail.com");
assert.throws(
  () => context.finishSignIn_({ state: state(first), code: "replay" }),
  /expired|already used/,
);
assert.throws(
  () => context.finishSignIn_({ state: "invalid", code: "bad" }),
  /expired|already used/,
);
assert.throws(() => context.saveAccount("", { name: "Imposter" }), /expired/);
assert.throws(() => context.saveAccount(key, { name: "  " }), /display name/);
assert.equal(
  context.saveAccount(key, {
    name: "Enric",
    role: "admin",
    email: "unverified@example.com",
  }).name,
  "Enric",
);
assert.equal(context.currentScorer(key).role, "teacher");
assert.equal(context.currentScorer(key).email, "enricsoni14@gmail.com");
profile = {
  id: "unapproved",
  displayName: "Unapproved",
  mail: "unapproved@example.com",
};
assert.throws(
  () =>
    context.finishSignIn_({
      state: state(context.startSignIn("student")),
      code: "x",
    }),
  /approved demo list/,
);
const link = context.startAccountLink(key);
profile = {
  id: "verified-school-1",
  displayName: "Enric school",
  mail: "enrson27@bergen.org",
};
const linkedSession = context.finishSignIn_({
    state: state(link),
    code: "verified",
  }),
  linked = context.currentScorer(linkedSession);
assert.equal(linked.id, user.id);
assert.equal(linked.name, "Enric");
assert(linked.emails.includes("enrson27@bergen.org"));
const returnSession = context.finishSignIn_({
  state: state(context.startSignIn("student")),
  code: "verified",
});
assert.equal(
  context.currentScorer(returnSession).id,
  user.id,
  "linked identity returns to the same profile",
);
profile = {
  id: "other-owner",
  displayName: "Ian Pena",
  mail: "ianpena477@gmail.com",
};
context.finishSignIn_({
  state: state(context.startSignIn("student")),
  code: "valid",
});
assert.throws(
  () =>
    context.finishSignIn_({
      state: state(context.startAccountLink(key)),
      code: "conflict",
    }),
  /different EZ-Ensemble profile/,
);
context.logout(key);
assert.equal(context.currentScorer(key), null);
assert.throws(() => context.startAccountLink(key), /expired/);
console.log(
  "Passed: OAuth state/replay validation, allowlist, Graph identity, session restoration/logout, profile validation, verified account linking and conflict protection.",
);
