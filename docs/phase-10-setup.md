# Phase 10 setup: prompt, timer and Google sign-in

The code for all three is in the app. Two things need switching on outside the code. Each part is independent, and the app keeps working if you do neither.

## Part 1: Prompt and timer (about 2 minutes)

Until this script is run, the prompt box and timer buttons show a message asking for it. Nothing else changes.

1. Open the [Supabase dashboard](https://supabase.com/dashboard) and pick the Canvas Notes project.
2. In the left menu, open **SQL Editor** and press **New query**.
3. Open `supabase/phase10_session_prompt_timer.sql`, copy all of it, and paste it into the editor.
4. Press **Run**. You should see "Success. No rows returned".
5. Optional check: paste the five lines at the bottom of the script (without the `--` at the start of each line) and run them. You should get two rows, `prompt` and `timer_ends_at`.

The script is safe to run more than once, and it only adds things. It can be run before or after the code is deployed.

**Try it:** open a board, start a live session, and a blue bar appears under the session code. Type a question and press **Show**, then press **2 min**. Join from a private window with the code and you should see the same question and countdown.

## Part 2: Google sign-in (about 15 minutes)

The "Continue with Google" button stays hidden until Google is switched on in Supabase, so there is no rush.

### A. Copy the callback address from Supabase

1. In the Supabase dashboard, open **Authentication**, then **Sign In / Providers**, then **Google**.
2. Copy the **Callback URL** shown there. It looks like `https://YOUR-PROJECT.supabase.co/auth/v1/callback`. Keep this tab open.

### B. Create the Google sign-in keys

1. Open the [Google Auth Platform console](https://console.cloud.google.com/auth/overview). Create a project if it asks (any name, for example "Canvas Notes").
2. If it asks you to set up the consent screen: app name "Canvas Notes", your email as the support email, audience **External**.
3. Open [Clients](https://console.cloud.google.com/auth/clients) and press **Create client**. Choose **Web application**.
4. Under **Authorized JavaScript origins**, add `https://notes-canvas-beta.vercel.app`.
5. Under **Authorized redirect URIs**, paste the Callback URL you copied from Supabase in step A.
6. Press **Create**. Copy the **Client ID** and **Client secret**.
7. Open [Audience](https://console.cloud.google.com/auth/audience). While the status is "Testing", only the Google accounts you list as test users can sign in. Press **Publish app** when you want any Google account to work.

### C. Switch Google on in Supabase

1. Back on the Supabase Google provider page, turn on **Enable Sign in with Google**.
2. Paste the Client ID and Client secret, then press **Save**.

### D. Tell Supabase where it may send people back to

1. In Supabase, open **Authentication**, then **URL Configuration**.
2. Set **Site URL** to `https://notes-canvas-beta.vercel.app`.
3. Under **Redirect URLs**, add:
   - `https://notes-canvas-beta.vercel.app/auth/callback`
   - `http://localhost:3000/auth/callback` (only if you run the app on your own computer)
4. Press **Save**.

**Try it:** open the login page. A white "Continue with Google" button now sits above the email form. Press it, pick your Google account, and you should land on your boards.

### If something goes wrong

| What you see | Likely cause |
| --- | --- |
| No Google button on the login page | Google is not enabled in Supabase yet (step C), or the page was loaded before you saved. Refresh. |
| Google shows "Error 400: redirect_uri_mismatch" | The redirect URI in Google (step B5) does not exactly match the Callback URL from Supabase. |
| Google shows "Access blocked" | The app is still in "Testing" and your account is not a test user (step B7). |
| You land on the home page instead of your boards | `/auth/callback` is missing from Redirect URLs (step D3). |

## Good to know

- A person who signed up with email and later uses Google with the same address gets the same account. Supabase links them automatically when the email is verified.
- Students joining with a code are not affected. They still need no account.
