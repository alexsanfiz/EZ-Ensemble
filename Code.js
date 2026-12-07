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
      page.signInError = error.safeSignInMessage || "Apps Script could not finish sign-in. Ask the project owner to check the deployment authorization.";
    }
  }
  return page.evaluate().setTitle("EZ-Ensemble");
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
  console.log(SpreadsheetApp.openById(properties.getProperty("DEMO_SHEET_ID")).getUrl());
}

function getDemoMessage() {
  const id = PropertiesService.getScriptProperties().getProperty("DEMO_SHEET_ID");
  if (!id) throw new Error("Run setupDemo_ in the Apps Script editor first.");
  const sheet = SpreadsheetApp.openById(id).getSheetByName("Demo");
  if (!sheet) throw new Error("The demo spreadsheet needs a tab named Demo.");
  return sheet.getRange("A1").getDisplayValue();
}

function initializeDemo() {
  setupDemo_();
}

const demoAccounts_ = ['enricsoni14@gmail.com', 'enrson27@bergen.org', 'ianpena477@gmail.com', 'alexsanfiz00@gmail.com', 'ianpena001@icloud.com'];
const columns_ = ['Instrument', 'Tone', 'Pitch', 'Rhythm'];

function microsoftConfig_() {
  const p = PropertiesService.getScriptProperties().getProperties();
  if (!p.MS_CLIENT_ID || !p.MS_CLIENT_SECRET || !p.MS_TENANT_ID)
    throw signInProblem_('Microsoft sign-in needs an Entra app registration. Set MS_CLIENT_ID, MS_CLIENT_SECRET and MS_TENANT_ID in Script Properties.');
  return p;
}

function startSignIn(role) {
  if (!['student', 'teacher'].includes(role)) throw new Error('Select Student or Teacher.');
  const p = microsoftConfig_();
  const state = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getUserCache().put('oauthState:' + state, role, 600);
  const params = {client_id:p.MS_CLIENT_ID, response_type:'code', redirect_uri:ScriptApp.getService().getUrl(),
    scope:'https://graph.microsoft.com/User.Read', state:state, prompt:'login'};
  return 'https://login.microsoftonline.com/' + encodeURIComponent(p.MS_TENANT_ID) + '/oauth2/v2.0/authorize?' +
    Object.entries(params).map(([k,v]) => k + '=' + encodeURIComponent(v)).join('&');
}

function finishSignIn_(query) {
  const cache = CacheService.getUserCache();
  const key = 'oauthState:' + query.state;
  const lock = LockService.getUserLock();
  let role;
  lock.waitLock(5000);
  try {
    role = cache.get(key);
    if (!/^[a-f0-9-]{72}$/i.test(query.state || '') || !['student', 'teacher'].includes(role))
      throw signInProblem_('This sign-in link expired or was already used. Open the web app to start again.');
    cache.remove(key);
  } finally {
    lock.releaseLock();
  }
  if (!query.code) throw signInProblem_('Microsoft did not grant access. Start again and check the account and consent prompt.');
  const p = microsoftConfig_();
  const token = UrlFetchApp.fetch('https://login.microsoftonline.com/' + encodeURIComponent(p.MS_TENANT_ID) + '/oauth2/v2.0/token',
    {method:'post', muteHttpExceptions:true, payload:{client_id:p.MS_CLIENT_ID, client_secret:p.MS_CLIENT_SECRET,
      grant_type:'authorization_code', code:query.code, redirect_uri:ScriptApp.getService().getUrl()}});
  if (token.getResponseCode() !== 200) throw signInProblem_('Microsoft could not complete sign-in. Check the registered redirect URI and client secret.');
  const profileResponse = UrlFetchApp.fetch('https://graph.microsoft.com/v1.0/me?$select=displayName,userPrincipalName,mail',
    {muteHttpExceptions:true, headers:{Authorization:'Bearer ' + JSON.parse(token.getContentText()).access_token}});
  if (profileResponse.getResponseCode() !== 200) throw signInProblem_('Microsoft Graph could not read the signed-in profile. Check the delegated User.Read permission.');
  const profile = JSON.parse(profileResponse.getContentText());
  const email = [profile.userPrincipalName, profile.mail]
    .filter(value => typeof value === 'string')
    .map(value => value.toLowerCase())
    .find(value => demoAccounts_.includes(value));
  if (!email) throw signInProblem_('The email Microsoft returned is not approved in this deployment. Choose an approved Microsoft account or ask the owner to check its primary email.');
  const sessionKey = Utilities.getUuid() + Utilities.getUuid();
  cache.put('scorer:' + sessionKey, JSON.stringify({name:profile.displayName,email:email, role:role}), 3600);
  return sessionKey;
}

function currentScorer(sessionKey) {
  if (!/^[a-f0-9-]{72}$/i.test(sessionKey || '')) return null;
  return JSON.parse(CacheService.getUserCache().get('scorer:' + sessionKey) || 'null');
}

function logout(sessionKey) {
  if (currentScorer(sessionKey)) CacheService.getUserCache().remove('scorer:' + sessionKey);
}

function scoringBook_(sessionKey, requiredRole) {
  const scorer = currentScorer(sessionKey);
  if (scorer && scorer.role !== requiredRole) throw new Error('This action is unavailable for your role.');
  if (!scorer) throw new Error('Sign in with Microsoft to access scores.');
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('DEMO_SHEET_ID'));
}

function updateScores(sessionKey, scores) {
  const book = scoringBook_(sessionKey, 'teacher');
  if (!Array.isArray(scores) || scores.length !== 3 || !scores.every(Number.isFinite)) throw new Error('Enter three numerical scores.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = book.getSheetByName('Audition Scores') || book.insertSheet('Audition Scores');
    sheet.getRange('A1:D2').setValues([columns_, ['Flute', ...scores]]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
}

function retrieveScores(sessionKey) {
  const sheet = scoringBook_(sessionKey, 'teacher').getSheetByName('Audition Scores');
  return sheet ? sheet.getRange('A1:D2').getDisplayValues() : [];
}

function retrieveTotal(sessionKey) {
  const sheet = scoringBook_(sessionKey, 'student').getSheetByName('Audition Scores');
  if (!sheet) return null;
  const scores = sheet.getRange('B2:D2').getValues()[0];
  if (!scores.every(Number.isFinite)) return null;
  return scores.reduce((total, score) => total + score, 0);
}
