/**
 * Gather - Google Sheets sync endpoint
 *
 * 1. Create a Google Sheet, then Extensions > Apps Script.
 * 2. Paste this file in place of the sample code.
 * 3. Optional: set SYNC_KEY below and enter the same key in Gather's Settings.
 * 4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 * 5. Copy the web app URL (ends in /exec) into Gather's Settings.
 *
 * Each list gets its own tab. Rows are de-duplicated by ID, so retried syncs never double up.
 */
const SYNC_KEY = ''; // e.g. 'my-secret-key'. Leave blank to accept any request.

const HEADERS = ['ID', 'First name', 'Surname', 'Email', 'Agreed to mailing list', 'Consent wording', 'Captured at', 'Device', 'Synced at'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const data = JSON.parse(e.postData.contents);
    if (SYNC_KEY && data.key !== SYNC_KEY) return json({ ok: false, error: 'Sync key does not match' });
    if (data.action === 'ping') return json({ ok: true, message: 'Connected' });
    if (data.action !== 'add' || !Array.isArray(data.contacts)) return json({ ok: false, error: 'Unknown request' });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const byList = {};
    data.contacts.forEach(function (c) { (byList[c.list] = byList[c.list] || []).push(c); });

    let added = 0;
    Object.keys(byList).forEach(function (name) {
      const sheet = getSheet(ss, name);
      const last = sheet.getLastRow();
      const existing = new Set(last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return r[0]; }) : []);
      const now = new Date();
      const rows = byList[name]
        .filter(function (c) { return !existing.has(c.id); })
        .map(function (c) {
          return [c.id, safe(c.first), safe(c.last), safe(c.email), c.consent, safe(c.consentText), new Date(c.capturedAt), safe(c.device || ''), now];
        });
      if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HEADERS.length).setValues(rows);
      added += rows.length;
    });
    return json({ ok: true, added: added, received: data.contacts.length });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return json({ ok: true, message: 'Gather sync endpoint is running' });
}

function getSheet(ss, listName) {
  const name = String(listName || 'Untitled').replace(/[\[\]\*\?\/\\:]/g, ' ').trim().slice(0, 90) || 'Untitled';
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.hideColumns(1);
  }
  return sheet;
}

// Stop values being read as spreadsheet formulas
function safe(v) {
  const s = String(v == null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
