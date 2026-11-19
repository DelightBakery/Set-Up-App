# Gear Check

A mobile-first packing checklist for film and lighting gear. Add the gear you need for a shoot, then tick it off as it goes into the car.

It's a static web app (HTML, CSS and JavaScript) with no server and no build step. All data is saved on your device in `localStorage`, and it works offline.

## Features

- **Gear**: your master list of everything you own, with name, category, quantity and optional notes. Search it, filter by category, and add, edit or delete items.
- **CSV import**: import from a Google Sheets CSV, or paste rows copied from the sheet. The app guesses which column is which, and you can re-match them. **Merge** updates items with the same name and adds new ones. **Replace** clears the list first.
- **Shoots**: a checklist for each shoot, with a name and a date. Tick **Multi-day shoot** to set a first and last day, for example "Fri, Dec 4 – Sun, Dec 6, 2026 (3 days)". While a multi-day shoot is under way it shows "Day 2 of 3", and it stays under Upcoming until its last day has passed.
- **Quick add**: search, category chips and big **+** buttons, with −/+ steppers for quantity. If a search finds nothing, you can create that item right there.
- **Kits**: saved groups of gear. On a shoot's Add gear screen, tap a kit to add all of it.
- **Packing checklist**: items are grouped by category. Tap a row to pack one more. Items with a quantity show progress like "2 of 4", and **−** takes one back off. You can hide items that are already packed.
- **Progress**: an overall count and bar on each shoot, a count per category, and a green "Everything is in the car" banner when you're done.
- **Email or share a shoot's list**: tap the envelope at the top of a shoot (or **⋯ → Email or share list**). Pick a format: **Gear list** (items and quantities), **With checkmarks** (packed status), or **Still to pack** (only what's left). You can include item notes, add a recipient, and edit the text, then:
  - **Open in Gmail**: on iPhone, this copies the list and opens a new email in the Gmail app with the recipient and subject filled in. Tap the message body and choose **Paste**. (Gmail's iPhone app drops line breaks from text handed to it by other apps, but pasted text keeps them.) If the Gmail app isn't installed, Gmail opens on the web instead. On a computer, Gmail opens on the web with everything filled in.
  - **Open in Mail** opens your default email app with the subject and message filled in.
  - **Copy text** copies it, ready to paste into any email or message.
  - **Share…** opens the iPhone share sheet (Mail, Messages, WhatsApp, Notes and so on).

  The text is plain and grouped by category, so it reads well in any email app. The last recipient and format are remembered.
- **Backup**: export everything as a `.json` file (on iPhone this opens the share sheet, so you can use Save to Files or AirDrop) and restore from it. You can also export your gear list as CSV.
- **Extras**: reset a shoot's checkmarks, duplicate a shoot, save a shoot's gear as a kit, and add notes to items. The notes show on the checklist.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App shell |
| `styles.css` | Styles (follows the phone's light/dark setting) |
| `app.js` | All app logic |
| `manifest.webmanifest`, `icons/` | Home-screen install |
| `sw.js` | Service worker for offline use |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are |

## CSV format

Any column order works. You match the columns on import. For example:

```csv
Item name,Category,Quantity
C-stand,Grip,4
"Sandbag, 25lb",Grip,6
Aputure 600d,Lighting,2
```

## Publish on GitHub Pages (free)

1. Merge this branch into `main`, or pick this branch in step 3.
2. On GitHub, open the repository and go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**. Choose the branch and the **/ (root)** folder, then **Save**.
4. After a minute or two the page shows your URL, something like `https://<your-username>.github.io/Set-Up-App/`.

> GitHub Pages is free for public repositories. For a private repository it needs a paid plan (Pro, Team or Enterprise). Your gear data is never uploaded, since it stays on your phone, so a public repository only shows the app's code.

**Updating the app:** after you change files, bump `VERSION` in `sw.js` (for example to `gearcheck-v5`) and `APP_VERSION` near the top of `app.js`. The app checks for updates each time it opens or comes back into view, and reloads itself into the new version. The version number appears at the bottom of the **Backup** tab, which also has a **Check for updates** button.

> **Upgrading from version 3 or older:** those versions could hold on to old files. To get onto version 4 once, fully close the app (swipe it away in the app switcher) and reopen it, maybe twice. If the Backup tab still doesn't show "version 4", export a backup, delete the home-screen icon, add it again from Safari, and restore the backup.

## Install on your iPhone home screen

1. Open your GitHub Pages URL in **Safari**.
2. Tap the **Share** button (the square with an arrow).
3. Scroll down and tap **Add to Home Screen**, then **Add**.
4. Launch **Gear Check** from the home screen. It opens full screen like a normal app and works offline.

### Important: where your data lives

- Data is stored **in the home-screen app**, and that storage is separate from the Safari tab. Add the app to your home screen first, then add your gear and import your CSV there.
- Deleting the home-screen icon, or clearing Safari website data, erases it. Use **Backup → Export backup** now and then, and keep the file in iCloud Drive or Files.
- To move to a new phone, export a backup, install the app on the new phone, then use **Backup → Restore from backup**.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Ideas for later

- Sync between devices (for example through a Google Sheet or a small backend)
- Packing order or "car position" notes
- Barcode or QR labels on cases
