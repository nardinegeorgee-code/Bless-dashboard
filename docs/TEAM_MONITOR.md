# Team Monitor: Employee Activity & Team Monitoring Module

Phase 1 (this release) covers the plan, the database, the server API and the web **Command Center**. It also adds a **My shift** page that lets anyone clock in from the hub on a laptop or phone. The desktop agent and the native phone companion are phase 2. This document is their blueprint, and the API they will call is already live and tested.

## 1. Architecture and tech stack

| Part | Stack | Notes |
|---|---|---|
| Command Center (web) | Existing hub: Vite + vanilla JS (`src/monitor.js`), same CSS system (`.tm-*` in `src/style.css`) | Polls every **15 s** while the page is open and visible. No WebSocket service is needed. |
| API | Vercel serverless, routed through `/api/data?tm=…` → `api/_monitor.js` | The Hobby plan's 12 function slots are all used, so this module shares `api/data.js`. |
| Database | Neon Postgres (the existing `db()`) | Tables are created automatically on first call. |
| Screenshot files | Vercel Blob (`monitor/<user>/<day>/<id>.jpg`) | Served only through `?tm=img` after a permission check, and deleted after the retention period. |
| Desktop agent (phase 2) | Electron (or Tauri) tray app for Windows and macOS | Pairs once with a 6-digit code, then sends a heartbeat every 60 s and screenshots on the policy's schedule. |
| Mobile (phase 1 / 2) | Phase 1: the hub PWA's **My shift** page. Phase 2: an optional Android companion | iOS doesn't allow background app or screen tracking, so iPhones use the PWA shift page. |

```mermaid
flowchart LR
  subgraph Devices
    A[Desktop agent<br/>Windows / macOS tray app]
    M[Hub PWA on phone<br/>My shift]
    W[Hub in browser<br/>My shift]
  end
  subgraph Vercel
    D["/api/data?tm=agent<br/>pair · beat · shot"]
    H["/api/data?tm=…<br/>board · day · rules · img<br/>nudge · clockout · snapshot · policy"]
    X[(Neon Postgres<br/>tm_* tables)]
    B[(Vercel Blob<br/>screenshots)]
  end
  C[Command Center<br/>managers · Super Admin]
  A -- "Bearer device token, every 60 s" --> D
  M -- "hub cookie, every 60 s" --> H
  W -- "hub cookie, every 60 s" --> H
  D --> X
  D -- "JPEG" --> B
  H --> X
  C -- "poll 15 s" --> H
  H -- "image after permission check" --> C
  D -- "policy + waiting commands" --> A
```

Commands travel the other way inside the heartbeat reply. A manager presses **Nudge**, **Instant snapshot** or **Clock out**, a row lands in `tm_commands`, and the device collects it on its next beat (within 60 s), carries it out and sends an acknowledgement.

## 2. Database schema

Times are Unix milliseconds (`BIGINT`). Rows marked `demo` come from the **Add sample data** button and are removed by **Remove sample data**.

| Table | Purpose | Key columns |
|---|---|---|
| `tm_devices` | Paired laptops and phones, plus a virtual `web` device for hub shifts | `user_id`, `kind` (desktop/mobile/web), `name`, `os`, `token_hash` (SHA-256 of the device token; the token itself is never stored), `pair_code`, `pair_expires`, `last_seen`, `last_ip`, `agent_version`, `revoked` |
| `tm_sessions` | Shifts | `user_id`, `device_id`, `started_at`, `ended_at`, `ended_by` (self/admin/idle/offline), `state` (active/idle/break/ended), `state_since`, `last_beat` |
| `tm_activity` | One row per sample (usually a minute) | `at`, `secs`, `state`, `app`, `title`, `url` (no query string), `domain`, `category`, `blocked`, `keys`, `clicks`, `moves`, `touches` (**counts only**), `idle_secs` |
| `tm_screens` | Screenshots | `at`, `url` (Blob), `blurred`, `reason` (auto/instant), `app`, `title`, `expires_at` |
| `tm_policies` | Policy per scope | `scope` (all/role/user), `scope_id`, `policy` JSONB |
| `tm_rules` | App and site categories and the blacklist | `match_type` (app/domain/title), `pattern`, `category` (productive/neutral/unproductive), `blocked`, `scope`, `scope_id` |
| `tm_alerts` | Blocked app/site opened, went idle, session auto-ended | `user_id`, `at`, `kind`, `detail` JSONB, `seen_at` |
| `tm_commands` | Remote actions waiting for a device | `kind` (nudge/snapshot/clockout), `payload`, `created_by`, `delivered_at`, `done_at`, `result` |

**Policy fields** (default → overridden by role → overridden by person): `days` (0 = Sunday), `from`, `to`, `idleMin` (5), `autoEndIdleMin` (60, 0 = never), `shotEvery` (0/5/10/15 min), `blur` (true), `retentionDays` (14), `alertBlocked` (true), `outsideShift` (false).

**Categories:** the most specific rule wins. Person beats role, role beats everyone. Within a scope a site rule beats an app rule, which beats a title rule, and a longer pattern beats a shorter one, so `business.facebook.com` (productive) wins over `facebook.com`. Saving the same app or site for the same people again updates its rule instead of adding a duplicate.

**Retention:** screenshots are deleted (database row and Blob file) when `expires_at` passes. Activity and alerts are kept for 180 days and commands for 30 days. Cleanup runs on the first request after each cold start.

## 3. API

All calls are `/api/data?tm=…`.

| Who | Call | What it does |
|---|---|---|
| Agent | `POST ?tm=agent {action:'pair', code, name, os}` | Swaps a 6-digit code (valid 30 min, single use) for a device token. Returns `{token, user, policy}`. |
| Agent | `POST ?tm=agent {action:'beat', samples:[…], idleSecs, state, acks:[…], version}` + `Authorization: Bearer <token>` | Stores samples, updates the state, raises alerts. Returns `{policy, commands, state, serverTime}`. |
| Agent | `POST ?tm=agent {action:'shot', image:'data:image/jpeg;base64,…', blurred, reason, app, title, command}` | Stores a screenshot (≤ 3 MB). |
| Anyone signed in | `GET ?tm=me`, `POST ?tm=1 {action:'shift-start'│'break'│'resume'│'shift-end'│'beat'│'ack'}` | The **My shift** page. Nothing is recorded while no shift is running. |
| Managers | `GET ?tm=board`, `GET ?tm=day&user=&date=YYYY-MM-DD`, `GET ?tm=rules` | The Command Center data. |
| Managers | `POST ?tm=1 {action:'nudge'│'clockout'│'end-idle', user}` | Remote shift controls. |
| Screens | `GET ?tm=img&id=`, `POST ?tm=1 {action:'snapshot', user}` | Needs **See screenshots**. |
| Super Admin | `policy-save`, `rule-save`, `rule-delete`, `pair-code`, `device-revoke`, `demo`, `demo-clear` | Settings. |

A sample in a beat looks like `{at, secs, app, title, url, keys, clicks, moves, touches, idle, state}`. **Activity intensity** = (keys + 2×clicks + moves/10 + 2×touches) ÷ active seconds, capped at 100%. It is shown per 10-minute block in the day timeline and the card sparkline.

## 4. Who can see what (RBAC)

| Grant (Users → User privileges) | Can |
|---|---|
| *(none)* | Use **My shift** only. Staff never see other people. |
| **Team Monitor** (`monitor`) | Open the Command Center: live status, apps, sites, timelines, alerts; nudge, end idle, clock out. |
| **See screenshots** (`monitor_screens`) | Also view screenshots and take instant snapshots. Without it, screenshot rows aren't even sent to the browser and the image endpoint refuses. |
| Super Admin | Everything, plus policies, rules, device pairing and removal, and sample data. |

## 5. Desktop agent blueprint (phase 2)

**Stack:** Electron, with `active-win` (window title, app and URL on macOS and Windows), `powerMonitor.getSystemIdleTime()` for idle, `desktopCapturer` for screenshots, `uiohook-napi` **counting** key and mouse events (the key code is discarded immediately and no content is kept), and `electron-store` for an encrypted queue. Signed installers come from `electron-builder` (Windows MSI for Intune/GPO, macOS PKG notarised for Jamf/MDM).

```text
on first start → window asks for the 6-digit code → POST pair → keep token in OS keychain (keytar)
every 60 s:
  sample = {at, secs:60, app, title, url (browser only), keys, clicks, moves, idle: powerMonitor idle}
  queue.push(sample)                       # kept on disk if offline, sent later (max 2 days)
  reply = POST beat {samples: queue, idleSecs, state, acks, version}
  apply reply.policy (shift days/hours, idle threshold, screenshot timer, blur)
  for cmd in reply.commands:
    nudge     → native notification + always-on-top "Are you still there?" → ack
    snapshot  → capture now, sharp (not blurred) → POST shot {reason:'instant', command:id}
    clockout  → stop tracking, show "Your shift was ended by your manager"
every policy.shotEvery minutes (inside shift, not on break):
  capture primary screen → resize to 1280 px → blur (sharp if policy.blur false) → JPEG q≈60 → POST shot
outside shift hours and not policy.outsideShift → send nothing
```

- **Tray:** the icon is always visible (no hidden or stealth mode). Its menu offers Start shift / Take a break / End shift / "What is tracked". The icon colour shows the state.
- **Browser URLs:** on macOS `active-win` reads them with the Accessibility permission. On Windows use a small Chrome/Edge extension that posts the active tab's domain to the agent on `localhost` (the query string is dropped by the server anyway).
- **Permissions on macOS:** Screen Recording, Accessibility and Input Monitoring. Deploy a PPPC profile through MDM so staff aren't prompted.
- **Tamper signals:** if beats stop during a shift, the person goes **Offline** after 3 minutes. Quitting the agent sends a final `shift-end` beat.

## 6. Mobile companion

- **Phase 1 (live now):** the hub PWA's **My shift** page. Start, break, resume and end; a heartbeat every 60 s while the page is open, with touch and key **counts**; the nudge popup with "I'm here". The Live map already gives location for sales staff.
- **Phase 2, Android (company phones):** a small Kotlin app using `UsageStatsManager` (foreground app per minute), a foreground service with a permanent notification, the same pair/beat API with `kind:'mobile'`, and FCM for instant nudges. Use Android Enterprise / MDM to pre-grant Usage Access.
- **iOS:** Apple doesn't allow tracking other apps or the screen. iPhones use the PWA shift page and the Live map.

## 7. Privacy and security

- Company devices only, and staff are told. The tray icon or notification is always visible, and the policy form says this.
- No keystroke content, passwords or clipboard are ever collected, only counts. URLs are stored **without the query string** (tokens and search terms are removed on the server).
- Automatic screenshots are blurred by default. Instant snapshots are sharp and need the **See screenshots** grant. Screenshots are deleted after the retention period (14 days by default).
- Device tokens are 256-bit random values, stored only as SHA-256 hashes, and can be revoked at any time (**Policies → Devices → Remove**).
- Screenshot files have unguessable Blob names and are only shown in the hub through the permission-checked `?tm=img` endpoint.
- Recording stops outside shift hours unless the policy says otherwise.
- **Before turning on:** check Egyptian labour and data-protection law (Law 151/2020), add a monitoring clause to contracts or the handbook, and get written acknowledgement from staff.

## 8. Trying it

Super Admin → **Team Monitor** → **Add sample data**. This creates sample devices and a day of activity and screenshots for up to 12 people, so every screen can be explored. **Remove sample data** deletes all of it and leaves real data alone.
