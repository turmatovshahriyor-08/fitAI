# fitAI

Catalog to discover, compare and review 81 AI tools across 18 categories. Vite + React + TypeScript + Tailwind, in a liquid-glass style. Interface and tool descriptions: English, Russian and Uzbek.

Live: https://turmatovshahriyor-08.github.io/fitAI/

## Features
- Search across localized descriptions, category / price / favorites filters, sorting
- "Which tool fits me?" helper (goal, budget, Uzbek language)
- Compare up to 4 tools, shareable link and Telegram share
- 5-star ratings and reviews (shared through Supabase when configured, otherwise this browser only; save/delete errors are shown)
- Prices shown in USD and approximately in UZS (live rate, falls back to USD only)
- Installable as an app (PWA), one static page per tool for search engines

## Develop
```
npm install
npm run dev
npm run build
```
Pushing to `main` runs dependency refresh, npm audit reporting, TypeScript typecheck, ESLint and production build before GitHub Pages deployment. The workflow updates compatible locked dependencies and deploys through `.github/workflows/deploy.yml`.

## Edit the tools
All tools live in `src/data.ts`, one per line. Fields `priceUSD`, `uz`, `noVpn`, `localPay`, `openSource` are optional.
The "Works without VPN" and "Local payment" filters appear on their own as soon as any tool has `noVpn: true` or `localPay: true`; set them only after checking yourself.

## Shared reviews (Supabase)
1. Run `supabase/schema.sql` in the Supabase SQL Editor.
2. Authentication → Sign In / Providers → enable "Allow anonymous sign-ins".
3. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are read from `.env.production` at build time. The anon key is public by design; Row Level Security in the SQL file is what protects the data.
4. To hide a review, set `hidden = true` on its row in the dashboard. Consider enabling CAPTCHA protection for anonymous sign-ins against spam.

## Google sign-in (Supabase)
1. In Supabase, open Authentication → Sign In / Providers → Google and enable the provider.
2. Create a Google OAuth Client ID in Google Cloud. Set its authorized redirect URI to the Supabase callback URL shown in the Google provider settings (usually `https://<project-ref>.supabase.co/auth/v1/callback`).
3. Paste the Google Client ID and Client Secret into the Supabase Google provider settings and save.
4. In Supabase Authentication → URL Configuration, add `https://turmatovshahriyor-08.github.io/fitAI/` to the allowed redirect URLs.
5. Ensure the GitHub Pages build has `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured as build-time environment variables. Never put the Google Client Secret in the frontend or GitHub repository.

The Google button links an existing anonymous session to Google where supported, preserving the user's existing review ownership.

## Apple sign-in (Supabase)

The sign-in screen uses Supabase's browser OAuth flow for Apple. This works in browsers on iPhone, iPad, Android, Windows and Mac; it is not a native iOS/Android SDK integration.

1. In Apple Developer, enable **Sign in with Apple** on the primary App ID and create a **Services ID** associated with that App ID.
2. Configure the Services ID website settings with the Supabase project domain and its callback URL: `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Create a Sign in with Apple key. Keep the `.p8` file private; note the Apple Team ID, Key ID and Services ID, then generate the client-secret JWT for Supabase.
4. In Supabase **Authentication → Sign In / Providers → Apple**, enable Apple and enter the Services ID and generated client secret.
5. In Supabase **Authentication → URL Configuration**, allow the deployed fitAI URL: `https://turmatovshahriyor-08.github.io/fitAI/`.
6. Register the email sender domain with Apple's private email relay service when sending email to users who choose **Hide My Email**.

Apple OAuth does not return the user's full name to this web flow. The Apple client-secret JWT must be regenerated every 6 months using the saved private key; keep the `.p8` file in a secure password manager or other protected storage, never in GitHub or frontend code.

## Top AI and Trending AI
- **Top AI**: the 10 most visited AI tools worldwide (Semrush, Oct 2026). Chatbot shares come from Similarweb (Nov 2026); both are set by hand in `src/data.ts` (`topRank`, `webShare`).
- **Trending AI**: places 1-10 from fitAI visitors' own reviews. Score = average rating pulled toward the overall mean (weight of 3 reviews). It uses the shared reviews table, so no extra setup.

## Performance notes
- The Supabase library is a separate file, loaded when the browser is idle.
- On phones and touch screens the small glass surfaces have no backdrop blur; only the header and overlays blur.
- 24 cards are drawn at a time ("Show more"), off-screen cards are skipped by `content-visibility`.

## Login required
The site draws nothing but a sign-in screen until the visitor has signed in with Google (`src/AuthGate.tsx`).
- A saved sign-in is detected from localStorage, so returning visitors see no delay; Supabase loads in the background to confirm it.
- This is a front-end gate on a static site: the catalog still ships inside the JavaScript file, so it hides the site from normal use, not from someone who reads the code. What truly needs protection (reviews) is protected in the database: run `supabase/require-login.sql`.
- If Supabase is not configured (for example local development without `.env.production`), the gate is skipped.


## Production backend hardening

For a production Supabase project, run the SQL files in this order in **Supabase → SQL Editor**:

1. `supabase/schema.sql` — creates shared reviews and their base policies.
2. `supabase/backend.sql` — creates profiles, per-user favorites, viewing history and account deletion.
3. `supabase/production-hardening.sql` — applies strict non-anonymous-user RLS policies, explicit grants and query indexes.

Then configure Google OAuth as described above. The hardening migration denies anonymous access to profiles, favorites, viewing history and reviews; each signed-in user can access only their own private account data. Reviews are readable by signed-in non-anonymous users, while hidden reviews remain visible only to their owner.

**Important deployment checks**
- Keep only the Supabase project URL and public anon/publishable key in frontend build variables. Never expose a service-role key or Google OAuth client secret in the browser or repository.
- Configure the Supabase Auth site URL and allowed redirect URLs for the deployed site and local development.
- Enable email/OAuth provider settings in Supabase and test sign-in, sign-out, account switching, cross-device favorites, review ownership, data export and account deletion using two separate test accounts.
- The Google sign-in screen is a user-experience gate. Database RLS is the actual security boundary for personal data; the public AI catalog is intentionally shipped to the browser.
