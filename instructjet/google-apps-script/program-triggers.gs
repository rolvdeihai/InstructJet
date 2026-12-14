/**
 * InstructJet – Business Support Program triggers (replaces Vercel Cron).
 *
 * Setup (once):
 *  1. Open https://script.google.com → New project (or add this file to the
 *     existing OTP / send_email Apps Script project).
 *  2. Project Settings → Time zone: Asia/Jakarta (or yours). Trigger hours use it.
 *  3. Project Settings → Script properties → add:
 *       APP_URL              https://instructjet.com        (no trailing slash)
 *       PROGRAM_CRON_SECRET  same value as PROGRAM_CRON_SECRET in Vercel
 *  4. Select `setupProgramTriggers` in the toolbar and click Run. Approve the
 *     permissions (external requests + triggers).
 *  5. Optional: run `testDailyEmails` / `testWeeklyScrapeEvents` once and check
 *     View → Executions for the logged results.
 *
 * What it does:
 *  - runDailyProgramEmails: every day at DAILY_HOUR. Calls the daily endpoint in
 *    batches until every participant has been handled.
 *  - runWeeklyScrapeEvents / runWeeklyScrapeLongTerm: every SCRAPE_WEEKDAY at
 *    SCRAPE_HOUR and the hour after. Refresh the catalog one type (and part)
 *    per request: UrlFetchApp gives up after ~60s per request and a whole run
 *    must finish within Apps Script's 6 minutes, hence two triggers.
 *    Runs the evening before the week starts so Monday's picks are fresh.
 *
 * After changing this file, run `setupProgramTriggers` again.
 */

var DAILY_HOUR = 8;                                   // 08:00–09:00 script time zone
var SCRAPE_WEEKDAY = ScriptApp.WeekDay.SUNDAY;
var SCRAPE_HOUR = 20;
// [type, parts]: each part runs a share of that type's search queries in its own request
var SCRAPE_EVENTS = [['networking_event', 2], ['investor_event', 2]];
var SCRAPE_LONG_TERM = [['course', 2], ['community', 2], ['other', 1]];
var MAX_DAILY_BATCHES = 40;                           // 40 × 15 participants = 600 per day

function config_() {
  var props = PropertiesService.getScriptProperties();
  var appUrl = (props.getProperty('APP_URL') || '').replace(/\/$/, '');
  var secret = props.getProperty('PROGRAM_CRON_SECRET');
  if (!appUrl || !secret) throw new Error('Set APP_URL and PROGRAM_CRON_SECRET in Script properties');
  return { appUrl: appUrl, secret: secret };
}

function call_(path) {
  var cfg = config_();
  var res = UrlFetchApp.fetch(cfg.appUrl + path, {
    method: 'post',
    headers: { Authorization: 'Bearer ' + cfg.secret },
    muteHttpExceptions: true,
  });
  var code = res.getResponseCode();
  var text = res.getContentText();
  var json = null;
  try { json = JSON.parse(text); } catch (e) {}
  if (code >= 300) {
    console.error(path + ' → HTTP ' + code + ': ' + text.slice(0, 500));
    return null;
  }
  console.log(path + ' → ' + text.slice(0, 500));
  return json;
}

function runDailyProgramEmails() {
  var totals = { sent: 0, failed: 0, skipped: 0 };
  for (var i = 0; i < MAX_DAILY_BATCHES; i++) {
    var r = call_('/api/program/cron/daily?limit=15');
    if (!r) break;
    totals.sent += r.sent || 0;
    totals.failed += r.failed || 0;
    totals.skipped += r.skipped || 0;
    if (r.paused || !r.remaining) break;
  }
  console.log('Daily program emails: ' + JSON.stringify(totals));
}

function scrape_(list) {
  list.forEach(function (entry) {
    var type = entry[0];
    var parts = entry[1];
    for (var part = 1; part <= parts; part++) {
      call_('/api/program/cron/scrape?type=' + type + '&part=' + part + '&parts=' + parts);
    }
  });
}

function runWeeklyScrapeEvents() { scrape_(SCRAPE_EVENTS); }
function runWeeklyScrapeLongTerm() { scrape_(SCRAPE_LONG_TERM); }

function setupProgramTriggers() {
  var handlers = ['runDailyProgramEmails', 'runWeeklyScrape', 'runWeeklyScrapeEvents', 'runWeeklyScrapeLongTerm'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (handlers.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runDailyProgramEmails').timeBased().everyDays(1).atHour(DAILY_HOUR).create();
  ScriptApp.newTrigger('runWeeklyScrapeEvents').timeBased().onWeekDay(SCRAPE_WEEKDAY).atHour(SCRAPE_HOUR).create();
  ScriptApp.newTrigger('runWeeklyScrapeLongTerm').timeBased().onWeekDay(SCRAPE_WEEKDAY).atHour((SCRAPE_HOUR + 1) % 24).create();
  console.log('Triggers installed: daily emails at ' + DAILY_HOUR + ':00, weekly scrape on ' + SCRAPE_WEEKDAY + ' at ' + SCRAPE_HOUR + ':00 and ' + (SCRAPE_HOUR + 1) + ':00');
}

function testDailyEmails() { runDailyProgramEmails(); }
// Two tests: running both at once can pass Apps Script's 6-minute limit
function testWeeklyScrapeEvents() { runWeeklyScrapeEvents(); }
function testWeeklyScrapeLongTerm() { runWeeklyScrapeLongTerm(); }
