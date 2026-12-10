# OAT - Offline Address Tracker

OAT is an offline-first web app for collecting mailing list sign-ups in person at events. It works with no signal once loaded, and syncs to a Google Sheet when the device is back online.

## Features

- Multiple lists, each with its own name, logo, colour, headline and tick-box wording.
- Full-screen sign-up form with first name, surname, email and a consent tick box.
- Email typo suggestions (e.g. `gmial.com` to `gmail.com`), duplicate detection and inline validation.
- "Hold to exit" button so attendees cannot leave the form by accident. The screen is kept awake while collecting.
- Half-filled forms clear themselves after 90 seconds of inactivity.
- Everything is stored on the device (IndexedDB) and synced automatically when signal returns. Retried syncs never create duplicate rows.
- CSV export per list as a backup.

## Hosting

The app is plain static files, so any HTTPS host works (GitHub Pages, Netlify, Cloudflare Pages). HTTPS is required for offline mode.

For GitHub Pages: repository Settings > Pages > Deploy from a branch, then pick the branch and `/ (root)`.

To try it locally: `npx serve .` and open http://localhost:3000.

## Before the event

1. Open the site on each device while you have signal. A "Ready to work offline" message confirms it has been saved.
2. Add it to the home screen (Safari: Share > Add to Home Screen; Chrome: Install app). This also stops iOS clearing its storage.
3. Open Settings, give the device a name and paste your sync address.
4. Create your lists and upload logos.

## Google Sheets sync

1. Create a Google Sheet, then Extensions > Apps Script.
2. Paste in `google-apps-script/Code.gs` (or use "Copy script" in the app's Settings).
3. Optional: set `SYNC_KEY` in the script and enter the same key in Settings.
4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
5. Paste the `/exec` URL into the app's Settings and tap Test connection.

Each list gets its own tab in the sheet.

### Multiple devices

Use the same sync address and key on every device. Lists (name, logo, colour and wording) are shared through a hidden `_OAT lists` tab, so a list created, edited or deleted on one device appears on the others at their next sync. Sign-ups from all devices go into the same tab for each list, and every device downloads the sign-ups taken on the others, so all devices show the full list. Duplicate detection also works across devices.

### Updating the script

If you paste in a newer version of `Code.gs`, use Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy. This keeps the same web app address. Creating a new deployment instead gives a new address, which would need entering on every device.

## Updating the app

Change `VERSION` in `sw.js` whenever you edit the files, so devices pick up the new version.
