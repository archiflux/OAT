/**
 * OAT - Google Sheets sync endpoint
 *
 * 1. Create a Google Sheet, then Extensions > Apps Script.
 * 2. Paste this file in place of the sample code.
 * 3. Optional: set SYNC_KEY below and enter the same key in OAT's Settings.
 * 4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 * 5. Copy the web app URL (ends in /exec) into OAT's Settings.
 *
 * Each list gets its own tab. Rows are de-duplicated by ID, so retried syncs never double up.
 * List settings and logos are shared between devices through a hidden "_OAT lists" tab.
 *
 * After changing this script, use Deploy > Manage deployments > Edit > Version: New version,
 * so the existing web app address keeps working.
 */
const SYNC_KEY = ''; // e.g. 'my-secret-key'. Leave blank to accept any request.

const VERSION = 3;
const LIST_SHEET = '_OAT lists';
const CHUNK = 45000; // Sheets allows 50,000 characters per cell, so logos are split across cells

const HEADERS = ['ID', 'First name', 'Surname', 'Email', 'Agreed to mailing list', 'Business interest', 'Company', 'Consent wording', 'Captured at', 'Device', 'Synced at', 'List ID'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const data = JSON.parse(e.postData.contents);
    if (SYNC_KEY && data.key !== SYNC_KEY) return json({ ok: false, error: 'Sync key does not match' });
    if (data.action === 'ping') return json({ ok: true, message: 'Connected', version: VERSION });
    if (data.action === 'lists') return syncLists(data);
    if (data.action === 'pull') return pull(data);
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
          return [c.id, safe(c.first), safe(c.last), safe(c.email), c.consent, c.business || 'No', safe(c.company || ''), safe(c.consentText), new Date(c.capturedAt), safe(c.device || ''), now, c.listId || ''];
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

// Store lists sent by a device (newest edit wins) and return every list changed since that device last asked
function syncLists(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(LIST_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(LIST_SHEET);
    sheet.appendRow(['ID', 'Updated', 'Server stamp', 'Deleted', 'Settings', 'Logo']);
    sheet.setFrozenRows(1);
    try { sheet.hideSheet(); } catch (err) { /* ignore */ }
  }
  const now = Date.now();
  const last = sheet.getLastRow();
  const width = Math.max(sheet.getLastColumn(), 6);
  const rows = last > 1 ? sheet.getRange(2, 1, last - 1, width).getValues() : [];
  const index = {};
  rows.forEach(function (r, i) { index[r[0]] = i; });

  (data.lists || []).forEach(function (l) {
    const updated = Number(l.updatedAt || l.createdAt || 0);
    let i = index[l.id];
    if (i !== undefined && Number(rows[i][1]) >= updated) return;
    const meta = {};
    Object.keys(l).forEach(function (k) { if (['id', 'logo', 'updatedAt', 'deleted'].indexOf(k) < 0) meta[k] = l[k]; });
    const logo = l.deleted ? '' : String(l.logo || '');
    const row = [l.id, updated, now, l.deleted ? 'Yes' : '', JSON.stringify(meta)];
    for (let p = 0; p < logo.length; p += CHUNK) row.push('~' + logo.slice(p, p + CHUNK));
    if (i === undefined) { i = rows.length; index[l.id] = i; }
    rows[i] = row;
    const lastCol = sheet.getLastColumn();
    if (lastCol > row.length) sheet.getRange(i + 2, row.length + 1, 1, lastCol - row.length).clearContent();
    sheet.getRange(i + 2, 1, 1, row.length).setValues([row]);
  });

  const since = Number(data.since || 0);
  const out = rows.filter(function (r) { return Number(r[2]) > since; }).map(function (r) {
    const l = JSON.parse(r[4] || '{}');
    const logo = r.slice(5).filter(String).map(function (c) { return String(c).slice(1); }).join('');
    l.id = r[0];
    l.updatedAt = Number(r[1]);
    l.deleted = r[3] === 'Yes';
    l.logo = logo || null;
    return l;
  });
  return json({ ok: true, now: now, lists: out });
}

// Return every sign-up written to the sheet since the device last asked
function pull(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const since = Number(data.since || 0);
  const now = Date.now();
  const out = [];
  ss.getSheets().forEach(function (sheet) {
    const name = sheet.getName();
    const last = sheet.getLastRow();
    if (name === LIST_SHEET || last < 2) return;
    const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    if (head[0] !== 'ID' || head.indexOf('Email') < 0) return;
    const col = function (h) { return head.indexOf(h); };
    const get = function (r, h) { return col(h) < 0 ? '' : r[col(h)]; };
    const time = function (v) { return v instanceof Date ? v.getTime() : new Date(v).getTime(); };
    sheet.getRange(2, 1, last - 1, head.length).getValues().forEach(function (r) {
      if (!r[0] || !(time(get(r, 'Synced at')) >= since)) return;
      out.push({
        id: r[0], listId: get(r, 'List ID'), list: name,
        first: get(r, 'First name'), last: get(r, 'Surname'), email: get(r, 'Email'),
        consent: get(r, 'Agreed to mailing list'), business: get(r, 'Business interest') || 'No', company: get(r, 'Company'),
        consentText: get(r, 'Consent wording'), capturedAt: time(get(r, 'Captured at')), device: get(r, 'Device'),
      });
    });
  });
  return json({ ok: true, now: now, contacts: out });
}

function doGet() {
  return json({ ok: true, message: 'OAT sync endpoint is running' });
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
    sheet.hideColumns(HEADERS.length);
  } else if (sheet.getRange(1, 6).getValue() !== 'Business interest') {
    // Tab made by an older version of this script: add the business columns
    sheet.insertColumnsAfter(5, 2);
    sheet.getRange(1, 6, 1, 2).setValues([['Business interest', 'Company']]).setFontWeight('bold');
  }
  if (sheet.getRange(1, HEADERS.length).getValue() !== 'List ID') {
    // Tab made by an older version of this script: add the hidden List ID column
    sheet.getRange(1, HEADERS.length).setValue('List ID').setFontWeight('bold');
    sheet.hideColumns(HEADERS.length);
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
