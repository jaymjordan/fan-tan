# Public Victoria Deployment & Operations Guide

This guide covers turning on **Public Victoria** mode, Supabase Auth/Storage/Realtime, the **Victoria Passport**, **Family Room avatar sync**, and the private December story gate.

## 1. Supabase Setup (`https://srqesrhrofevukdtndoq.supabase.co`)

1. Open the **SQL Editor** in your Supabase project.
2. Paste and run the full contents of [`supabase/schema.sql`](../supabase/schema.sql). This creates:
   - `public.invited_emails`: owner-only allowlist that automatically grants access when matching emails sign in.
   - `public.profiles`: user display name plus protected `family_access` and `story_access` flags.
   - `public.characters`: each player's saved sculpted Mixamo character selection.
   - `public.player_progress`: last Victoria position, Passport stamps (minigames, `landmark:*`, and `npc:*`), and minigame personal bests.
   - Row-Level Security (RLS) policies on all tables and a trigger blocking clients from escalating `family_access` or `story_access`.
3. Under **Authentication > Providers**:
   - Keep **Email** enabled (Magic Link sign-in, no password to forget on iPhone Safari).
   - Enable **Anonymous Sign-Ins** so visitors can use **Play as guest** immediately and save progress.
4. Under **Authentication > URL Configuration**:
   - Set **Site URL** to `https://fan-tan.vercel.app`.
   - Add `http://localhost:8734` to **Redirect URLs** for local testing.

### Adding Invited Family & Friends Emails

Run this in the Supabase SQL Editor (replacing the example emails with real addresses):

```sql
insert into public.invited_emails (email, family_access, story_access, note)
values
  ('daughter@example.com', true, true, 'Private December story + invited cast'),
  ('jay@example.com', true, false, 'Invited cast'),
  ('scott@example.com', true, false, 'Invited cast'),
  ('paula@example.com', true, false, 'Invited cast'),
  ('duane@example.com', true, false, 'Invited cast'),
  ('sharon@example.com', true, false, 'Invited cast'),
  ('jupiter@example.com', true, false, 'Invited cast')
on conflict (email) do update set
  family_access = excluded.family_access,
  story_access = excluded.story_access,
  note = excluded.note;
```

## 2. Vercel Environment Variables

Add these environment variables in Vercel (and in a local `.env.local` file for dev), then redeploy:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://srqesrhrofevukdtndoq.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase publishable / anon key (never the service-role key) |
| `VITE_STORY_TOKEN` | Optional secret word enabling a private `?story=<token>` fallback link |
| `VITE_PARTY_ORIGIN` | Origin of your Render `party-server.mjs` web service (e.g. `https://lantern-days-party.onrender.com`) for Family Room co-op and ferry multiplayer |

If Supabase env vars are omitted (or the free project pauses after 7 days of inactivity), Public Victoria still runs cleanly in offline local-storage fallback mode without crashing.

### Family Room Server (Render)

Because Vercel serves only the static Vite frontend, `/api/party/*` needs `party-server.mjs` running on a Node host such as Render:

1. Create a Render Web Service from this repo using [`render.yaml`](../render.yaml) (or manually set start command `node party-server.mjs` and health check `/api/party/health`).
2. Set `ALLOWED_ORIGINS=https://fan-tan.vercel.app` on the Render service so browser CORS requests from Vercel are accepted.
3. Copy the Render service URL into `VITE_PARTY_ORIGIN` in Vercel Environment Variables and redeploy Vercel.

## 3. How Modes Stay Separated

- **Public Victoria (default landing)**: Opening `https://fan-tan.vercel.app` lands on the Public Victoria title screen. It never renders the December calendar, `finalReveal`, real-world chore board, or birthday lantern. Public chat is intentionally omitted.
- **Private December story**: Unlocks only when a signed-in account has `profiles.story_access = true`, when a private `?story=<VITE_STORY_TOKEN>` link matches, or with explicit test overrides (`?day=N` / `?unlock=all`). All December story content remains untouched in `src/content/days.ts`, `src/content/scripts.ts`, and `src/content/config.ts`.
- **Family Room co-op (`party-server.mjs`)**: Chat, DMs, WebRTC voice, and co-op minigames (including MV Salish Crossing) stay in private Family Rooms, accessible via the **Co-op** button or **Start Family Room Here** inside the Victoria Passport. Chosen Mixamo avatars and all 4 emotes now sync across both Public Victoria and Family Rooms.

## 4. Phone Memory & iPhone Safari Checklist

Any future feature or asset must preserve the PR #6 phone limits:
- Phones automatically start on **Low** graphics and stay capped at `1024x1024` for character textures (including `/characters/*.glb` and `/npcs/*.glb`) and `512x512` for city, landmark, bus, and interior textures.
- Remote player unique GLBs load within 65 metres, unload beyond 90 metres, and cap at 6 unique remote GLBs at once on phones.
- Character preview reuses the single main WebGL canvas (`cameraOverride`) so iPhone Safari never spawns a second WebGL context.
- Confirm live Magic Link sign-in, Low graphics lock, memory stability, and Family Room sync on a real iPhone before sharing broadly.

Map data attribution remains `© OpenStreetMap contributors`.
