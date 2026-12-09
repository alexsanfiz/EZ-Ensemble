function signInProblem_(message) {
  const error = new Error(message);
  error.safeSignInMessage = message;
  return error;
}

function doGet(e) {
  const page = HtmlService.createTemplateFromFile("Index");
  page.sessionKey = "";
  page.signInError = "";
  if (e && e.parameter && (e.parameter.code || e.parameter.error)) {
    try {
      page.sessionKey = finishSignIn_(e.parameter);
    } catch (error) {
      page.signInError =
        error.safeSignInMessage ||
        "Apps Script could not finish sign-in. Ask the project owner to check the deployment authorization.";
    }
  }
  return page
    .evaluate()
    .setTitle("EZ-Ensemble")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

// Run once from the editor so the demo sheet belongs to the project owner.
function setupDemo_() {
  const properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty("DEMO_SHEET_ID")) {
    const spreadsheet = SpreadsheetApp.create("EZ-Ensemble Plumbing Demo");
    const sheet = spreadsheet.getSheets()[0].setName("Demo");
    sheet.getRange("A1").setValue("Hello from EZ-Ensemble!");
    properties.setProperty("DEMO_SHEET_ID", spreadsheet.getId());
  }
  console.log(
    SpreadsheetApp.openById(properties.getProperty("DEMO_SHEET_ID")).getUrl(),
  );
}

function getDemoMessage() {
  const id =
    PropertiesService.getScriptProperties().getProperty("DEMO_SHEET_ID");
  if (!id) throw new Error("Run setupDemo_ in the Apps Script editor first.");
  const sheet = SpreadsheetApp.openById(id).getSheetByName("Demo");
  if (!sheet) throw new Error("The demo spreadsheet needs a tab named Demo.");
  return sheet.getRange("A1").getDisplayValue();
}

function initializeDemo() {
  setupDemo_();
}

const demoAccounts_ = [
  "enricsoni14@gmail.com",
  "enrson27@bergen.org",
  "ianpena477@gmail.com",
  "alexsanfiz00@gmail.com",
  "ianpena001@icloud.com",
];
const columns_ = ["Instrument", "Tone", "Pitch", "Rhythm"];

function microsoftConfig_() {
  const p = PropertiesService.getScriptProperties().getProperties();
  if (!p.MS_CLIENT_ID || !p.MS_CLIENT_SECRET || !p.MS_TENANT_ID)
    throw signInProblem_(
      "Microsoft sign-in needs an Entra app registration. Set MS_CLIENT_ID, MS_CLIENT_SECRET and MS_TENANT_ID in Script Properties.",
    );
  return p;
}

// OAuth state and app sessions are bearer-keyed, not tied to a Google browser user.
function startSignIn(role) {
  if (!["student", "teacher"].includes(role))
    throw new Error("Choose Student or Teacher.");
  return authorizeMicrosoft_({ role: role });
}

function startAccountLink(sessionKey) {
  const account = requireAccount_(sessionKey);
  return authorizeMicrosoft_({ role: account.role, linkTo: account.id });
}

function authorizeMicrosoft_(context) {
  const p = microsoftConfig_();
  const state = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put(
    "oauthState:" + state,
    JSON.stringify(context),
    600,
  );
  const params = {
    client_id: p.MS_CLIENT_ID,
    response_type: "code",
    redirect_uri: ScriptApp.getService().getUrl(),
    scope: "https://graph.microsoft.com/User.Read",
    state: state,
    prompt: "login",
  };
  return (
    "https://login.microsoftonline.com/" +
    encodeURIComponent(p.MS_TENANT_ID) +
    "/oauth2/v2.0/authorize?" +
    Object.entries(params)
      .map(([k, v]) => k + "=" + encodeURIComponent(v))
      .join("&")
  );
}

function finishSignIn_(query) {
  const cache = CacheService.getScriptCache(),
    stateKey = "oauthState:" + query.state;
  const lock = LockService.getScriptLock();
  let context;
  lock.waitLock(10000);
  try {
    const raw =
      /^[a-f0-9-]{72}$/i.test(query.state || "") && cache.get(stateKey);
    if (!raw)
      throw signInProblem_(
        "This sign-in link expired or was already used. Start a new sign-in from EZ-Ensemble.",
      );
    context = JSON.parse(raw);
    cache.remove(stateKey);
  } finally {
    lock.releaseLock();
  }
  if (!["teacher", "student"].includes(context.role))
    throw signInProblem_("Start a new sign-in from EZ-Ensemble.");
  if (!query.code)
    throw signInProblem_(
      "Microsoft sign-in was canceled or access was not granted. Please try again.",
    );
  const p = microsoftConfig_();
  const response = UrlFetchApp.fetch(
    "https://login.microsoftonline.com/" +
      encodeURIComponent(p.MS_TENANT_ID) +
      "/oauth2/v2.0/token",
    {
      method: "post",
      muteHttpExceptions: true,
      payload: {
        client_id: p.MS_CLIENT_ID,
        client_secret: p.MS_CLIENT_SECRET,
        grant_type: "authorization_code",
        code: query.code,
        redirect_uri: ScriptApp.getService().getUrl(),
      },
    },
  );
  if (response.getResponseCode() !== 200)
    throw signInProblem_(
      "Microsoft could not complete sign-in. Ask the project owner to check the redirect URL and client secret.",
    );
  const profileResponse = UrlFetchApp.fetch(
    "https://graph.microsoft.com/v1.0/me?$select=id,displayName,userPrincipalName,mail",
    {
      muteHttpExceptions: true,
      headers: {
        Authorization:
          "Bearer " + JSON.parse(response.getContentText()).access_token,
      },
    },
  );
  if (profileResponse.getResponseCode() !== 200)
    throw signInProblem_(
      "Microsoft could not read your profile. Ask the project owner to check the User.Read permission.",
    );
  const profile = JSON.parse(profileResponse.getContentText());
  if (!profile.id)
    throw signInProblem_(
      "Microsoft did not return an account ID. Please try again.",
    );
  const addresses = [profile.mail, profile.userPrincipalName]
    .filter((v) => typeof v === "string")
    .map((v) => v.trim().toLowerCase());
  const approvedEmail = addresses.find((v) => demoAccounts_.includes(v));
  const identityKey = "msIdentity:" + profile.id;
  const props = PropertiesService.getScriptProperties();
  let account;
  lock.waitLock(10000);
  try {
    const existingId = props.getProperty(identityKey);
    if (context.linkTo) {
      account = readAccount_(context.linkTo);
      if (!account)
        throw signInProblem_(
          "Your original account is no longer available. Sign in again before linking another account.",
        );
      if (existingId && existingId !== account.id)
        throw signInProblem_(
          "That Microsoft account already belongs to a different EZ-Ensemble profile. It has not been linked.",
        );
      const email = addresses[0];
      if (!email)
        throw signInProblem_(
          "Microsoft did not return an email address for that account.",
        );
      if (!account.emails.includes(email)) account.emails.push(email);
      props.setProperty(identityKey, account.id);
      props.setProperty("ezAccount:" + account.id, JSON.stringify(account));
    } else if (existingId) {
      account = readAccount_(existingId);
      if (!account)
        throw signInProblem_(
          "Your saved profile could not be loaded. Ask the project owner for help.",
        );
    } else {
      if (!approvedEmail)
        throw signInProblem_(
          "This Microsoft account is not on the approved demo list. Use an approved account, or link it from your existing EZ-Ensemble account.",
        );
      account = {
        id: Utilities.getUuid(),
        name: profile.displayName || approvedEmail,
        email: approvedEmail,
        emails: [approvedEmail],
      };
      props.setProperty("ezAccount:" + account.id, JSON.stringify(account));
      props.setProperty(identityKey, account.id);
    }
  } finally {
    lock.releaseLock();
  }
  const sessionKey = Utilities.getUuid() + Utilities.getUuid();
  cache.put(
    "scorer:" + sessionKey,
    JSON.stringify({ accountId: account.id, role: context.role }),
    3600,
  );
  return sessionKey;
}

function readAccount_(id) {
  if (!/^[a-f0-9-]{36}$/i.test(id || "")) return null;
  return JSON.parse(
    PropertiesService.getScriptProperties().getProperty("ezAccount:" + id) ||
      "null",
  );
}

function currentScorer(sessionKey) {
  if (!/^[a-f0-9-]{72}$/i.test(sessionKey || "")) return null;
  const session = JSON.parse(
    CacheService.getScriptCache().get("scorer:" + sessionKey) || "null",
  );
  if (!session) return null;
  const account = readAccount_(session.accountId);
  return account
    ? {
        id: account.id,
        name: account.name,
        email: account.email,
        emails: account.emails,
        role: session.role,
      }
    : null;
}

function requireAccount_(sessionKey) {
  const account = currentScorer(sessionKey);
  if (!account) throw new Error("Your session expired. Please sign in again.");
  return account;
}

function saveAccount(sessionKey, changes) {
  const user = requireAccount_(sessionKey);
  const name =
    changes && typeof changes.name === "string" ? changes.name.trim() : "";
  if (!name || name.length > 80)
    throw new Error("Enter a display name of up to 80 characters.");
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const account = readAccount_(user.id);
    account.name = name;
    PropertiesService.getScriptProperties().setProperty(
      "ezAccount:" + account.id,
      JSON.stringify(account),
    );
  } finally {
    lock.releaseLock();
  }
  return currentScorer(sessionKey);
}

function logout(sessionKey) {
  if (/^[a-f0-9-]{72}$/i.test(sessionKey || ""))
    CacheService.getScriptCache().remove("scorer:" + sessionKey);
}

function scoringBook_(sessionKey, requiredRole) {
  const scorer = currentScorer(sessionKey);
  if (scorer && scorer.role !== requiredRole)
    throw new Error("This action is unavailable for your role.");
  if (!scorer) throw new Error("Sign in with Microsoft to access scores.");
  return SpreadsheetApp.openById(
    PropertiesService.getScriptProperties().getProperty("DEMO_SHEET_ID"),
  );
}

function updateScores(sessionKey, scores) {
  const book = scoringBook_(sessionKey, "teacher");
  if (
    !Array.isArray(scores) ||
    scores.length !== 3 ||
    !scores.every(Number.isFinite)
  )
    throw new Error("Enter three numerical scores.");
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet =
      book.getSheetByName("Audition Scores") ||
      book.insertSheet("Audition Scores");
    sheet.getRange("A1:D2").setValues([columns_, ["Flute", ...scores]]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function retrieveScores(sessionKey) {
  const sheet = scoringBook_(sessionKey, "teacher").getSheetByName(
    "Audition Scores",
  );
  return sheet ? sheet.getRange("A1:D2").getDisplayValues() : [];
}

function retrieveTotal(sessionKey) {
  const sheet = scoringBook_(sessionKey, "student").getSheetByName(
    "Audition Scores",
  );
  if (!sheet) return null;
  const scores = sheet.getRange("B2:D2").getValues()[0];
  if (!scores.every(Number.isFinite)) return null;
  return scores.reduce((total, score) => total + score, 0);
}
