# Vane

Runs a small heating and air company from a phone: jobs, prices, options, signatures, payments, hours, payroll, follow-ups, load calcs and an HVAC expert.
Plain HTML, CSS and JavaScript. Nothing to build. It works from any static host, including GitHub Pages, and keeps working with no signal.

## Put it live

1. **Upload it.** On GitHub, open the repository that serves your site, choose Add file, then Upload files, and drag in the whole `vane` folder. It opens at your site's address followed by `/vane/`.
2. **Set up the database, once.** In Supabase, open SQL Editor, start a New query, paste in everything from `setup.sql`, and press Run. It only adds new tables. Then under Authentication, Sign In / Providers, turn off "Allow new users to sign up".
3. **Open it on your phone and sign in** with the same email and password you use now. Tap "Bring over my Windbreak records" to copy your customers, jobs and hours. The Windbreak app and its records are not changed.
4. **Lock the door.** In Shop, Team, add your sign-in email to your own name, then everyone else's. From then on only people on that list can open the records, and techs can't see pay, payroll or profit.
5. **Add it to the Home Screen.** On iPhone: Share, then Add to Home Screen.

## Turn on the HVAC Expert

If the `expert` function is already set up for the Windbreak app, there is nothing to do. Otherwise:

1. Get an API key at platform.claude.com and set a monthly spend limit there. It is billed separately from a Claude plan.
2. In Supabase, open Edge Functions, Deploy a new function, Via Editor. Name it `expert` and paste in `server/expert.ts`.
3. On the function's Settings tab, turn off "Verify JWT with legacy secret" and save. Newer Supabase projects sign people in with a newer kind of key, which that switch turns away. The function checks by itself that the caller is signed in and on your team list.
4. Under Edge Functions, Secrets, add `ANTHROPIC_API_KEY` with your key. Never put that key in this folder or on GitHub.

## What's in here

| Path | What it is |
| --- | --- |
| `config.js` | The address and public key of your Supabase project. Leave both blank to run on one device with no database. |
| `js/rules.js` | Every money, payroll, membership and follow-up rule |
| `js/merge.js`, `js/store.js`, `js/disk.js`, `js/sync.js` | Saving, working offline, and combining changes from several phones |
| `js/hvac.js`, `js/loadcalc.js`, `js/search.js`, `js/book.js` | Refrigerant math, checklists, load calc and the price book |
| `js/screens/` | One file for each part of the app |
| `data/` | The price book, the practice shop and the first field notes |
| `setup.sql` | The one-time database setup |
| `server/expert.ts` | The HVAC Expert, which keeps your Claude key off the phones |

Phones check for a newer version each time the app opens and offer to reload once it's all downloaded. If you add a new file, add its name to the list at the top of `sw.js`.

## Good to know

- The load calc is a simplified method and not for permits.
- Vane records card payments but does not charge cards.
- Refrigerant numbers are typical ranges. The nameplate and the unit's charging chart always win.
- Fonts are Host Grotesk and Doto, under the SIL Open Font License. The Supabase library is under the MIT License.
