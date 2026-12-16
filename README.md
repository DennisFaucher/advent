# Family Christmas Calendar

An antique-style, personalized December calendar for Dennis, Christine, Gabriel, Chloe, and Marielle. Each calendar uses the person's local timezone, and doors can only be opened by clicking on or after that local December day. Open doors can be clicked again to put them back. Dennis, Christine, and Gabriel use `America/New_York`; Chloe and Marielle use `Europe/London`.

<img width="1196" height="959" alt="image" src="https://github.com/user-attachments/assets/af3f9fff-8655-4b15-9735-5d0e239c68da" />


## Start

1. Copy `.env.example` to `.env` and set a strong, private `ADMIN_PASSWORD` and `SESSION_SECRET`. The app reads `.env` itself as well as Docker Compose's `env_file`.
2. Run `docker compose up -d --build` from this folder.
3. Open `http://your-server:40045`.
4. Use the lock icon to enter the admin password and choose memories.

Keep `.env` private. Set `COOKIE_SECURE=true` when using HTTPS. Admin sessions expire after eight hours. The lock only protects administration; it is not a separate login for each family member. Anyone with site access can see a photo only after a calendar door containing it has opened. Use a private home network or put the site behind your usual access control when appropriate.

## Add memories

Google Photos does not provide a supported way for an app like this to search a personal library or retrieve its face tags directly. Upload the chosen photos from your device in the curator, one person and calendar day at a time. You can download photos from Google Photos first, or export them with Google Takeout. This app stores its own copies in `data/photos` and saves each day's selection in `data/calendar.json`; it does not modify the Google Photos library.

The year field suggests an even progression from 1999 at door 1 to 2026 at door 25. The suggestion is optional; choose any year from 1999 through 2026. JPEG, PNG, WebP, and GIF images up to 20 MB are supported. Photos are only served publicly when assigned behind a door that has opened; the curator can preview any assigned photo at any time.

If you already have Google Photos album links, they can help you choose which images to download, but they are not a direct photo source for the app. Album links are not required to get started.

## Run without Docker

With Node.js 20 or later, set `ADMIN_PASSWORD`, optionally set `SESSION_SECRET`, then run `npm ci && npm start`. The app listens on port 3000 by default. Override `PORT` to change it. Calendar data is saved under `data/` by default; set `DATA_DIR` to move it.
