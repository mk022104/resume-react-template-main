# Set up the React project:::

Start the project running using command `npm start`

## Contact email verification

The Contact form verifies an email address with a server-generated 6-digit OTP
before enabling the remaining fields. Codes expire after 5 minutes, allow 5
incorrect attempts, and have a 60-second resend cooldown. Configure these
server-side variables in Netlify or the local Netlify environment:

```bash
SENDPULSE_API_KEY=your_sendpulse_api_key
SENDPULSE_FROM_EMAIL=your_verified_sender@example.com
```

SendPulse API credentials are required for this flow. Generate a static API key
in SendPulse and configure an activated SMTP account with a verified sender
address. Never use a `REACT_APP_` prefix or commit the API key.

## Automatic light and dark theme

The portfolio automatically switches between light and dark themes based on local
sunrise and sunset:

- Browser geolocation is used once to determine latitude and longitude.
- Coordinates are cached in `portfolio_theme_location`.
- Sunrise and sunset are calculated locally in the browser.
- If location permission or coordinates are unavailable, it falls back to 7 AM–7 PM.
- The active theme is recorded in `portfolio_theme`; this is a display/storage
  value, not a permanent manual override.

The application checks solar conditions every minute while open.

A theme toggle in the top-right corner allows a manual override until the next
day/night period change while the page remains open. Reloading or opening the
page again returns to automatic theme selection based on the current time and
location.

```js
localStorage.removeItem('portfolio_theme');
localStorage.removeItem('portfolio_theme_location');
location.reload();
```

Removing `portfolio_theme` alone returns the theme to automatic selection.
Removing `portfolio_theme_location` also clears the cached coordinates and asks
the browser for location again on the next visit.

### Testing the theme

Run the theme unit tests and Playwright browser tests:

```bash
npm test -- --watchAll=false --runInBand src/components/common/ThemeToggle.test.jsx
npm run test:e2e
```

The browser suite verifies that the toggle changes the document theme and that
reloading the page restores automatic theme selection.

## Pilot hotel search

The **Hotels** navigation tab searches worldwide inventory through the Pilot
Hotel Search MCP endpoint using the MCP Streamable HTTP protocol. The search
supports city, country, area/address, dates, guests, rooms, and currency. Hotel
cards link to Pilot for booking; opening a card requests its details, amenities,
photos, and room offers, including available meal-plan and cancellation details.
Use **Load more hotels** to request the next page when Pilot returns a
`next_offset`.

The browser can call the endpoint directly: its CORS preflight and MCP
initialization responses were verified using local and external browser-origin
headers. No API key, paid API, or application server proxy is configured for
this integration. Results, prices, room availability, and booking URLs come
from live Pilot MCP responses.

## TomTom restaurant search

The **Restaurants** navigation tab uses TomTom Search API to find nearby
restaurants and TomTom Reverse Geocoding to label the detected location. The
browser requests fresh latitude/longitude permission, then the server sends
those coordinates to TomTom. Configure `TOMTOM_API_KEY` as a server-side
environment variable in Netlify or your local Netlify environment. Keep this
key server-side; do not use the `REACT_APP_` prefix.

Restaurant cards also include **Get directions**, which uses TomTom Routing API
from the browser’s detected coordinates to the restaurant destination. Configure
`TOMTOM_API_KEY` server-side and keep it out of client environment variables.

Run the app with `npm start` (Netlify Dev) so `/api/restaurants` reaches the
server function. `npm run start:app` serves only the React client and cannot
reach the server-side TomTom restaurant proxy.

## Gas station search

The **Places to Visit** page includes a **Gas Stations** category. Selecting it
queries SerpApi's Google Maps engine with the current browser or manually
entered latitude/longitude and search radius. Configure `SERPAPI_GAS_API_KEY`
as a server-side environment variable; do not expose it with `REACT_APP_`.
Station cards show a Google Maps image when available, plus returned fuel prices
for regular, midgrade, premium, diesel, E85, or LPG. Prices depend on Google
Maps coverage and should be treated as informational rather than guaranteed
current prices.

## Optional traffic analytics

## Stock details via SerpApi Google Finance

The **Stocks** page uses SerpApi's `google_finance` engine. Create a separate
SerpApi key for this integration and configure it only on the server:

```bash
SERPAPI_FINANCE_API_KEY=your_unique_serpapi_finance_api_key
```

Do not reuse the Flights/Hotels key, expose this value with `REACT_APP_`, or
commit the real key. A stock search can return the current summary, price
movement, chart history, key statistics, company profile, financial statements,
related market data, and news when those sections are available from Google
Finance. Source: [SerpApi Google Finance API](https://serpapi.com/google-finance-api).

This project supports privacy-focused, cookieless traffic analytics with Plausible. It tracks page views and basic traffic sources; it does not identify individual visitors. Analytics are disabled unless a site domain is configured, and the script only loads in production builds by default.

1. Create a site in Plausible and add the exact public domain visitors use (for example, `madhuresume.netlify.app`). Copy the hostname only—not `https://` or a path.
2. In Netlify, open **Site configuration → Environment variables → Add a variable**. Set the key to `REACT_APP_PLAUSIBLE_DOMAIN` and the value to the Plausible site hostname. Save, then trigger a new deploy. The variable is embedded at build time, so setting it without a new deploy will not enable tracking. Do not put deployment values or secrets in `.env.example` or commit `.env.local`.
3. To test from the local development server, create a separate Plausible site for your local hostname (or a local tunnel hostname), then add these settings to `.env.local`:
   - `REACT_APP_PLAUSIBLE_DOMAIN=localhost`
   - `REACT_APP_PLAUSIBLE_ENABLE_IN_DEV=true`

   Restart `npm start` after changing environment variables. Do not use your production domain for local testing if you want to keep development traffic separate. Local tracking is disabled unless explicitly opted in; test runs never load the analytics script.

Do not send names, email addresses, passkeys, or other personal data as analytics event properties. Review applicable privacy notice and consent requirements for your audience.

### Optional Vercel Web Analytics

Vercel Web Analytics is integrated separately from Plausible. Enable it from the
project's **Analytics** tab in Vercel. The app loads Vercel's analytics script
only after visitors accept analytics consent; declining keeps it disabled. No
extra Vercel analytics domain environment variable is needed.

For Plausible deployments on Vercel, add `REACT_APP_PLAUSIBLE_DOMAIN` under
**Project Settings → Environment Variables** with the Plausible site hostname,
then redeploy.

## Optional Google Analytics 4

Google Analytics 4 can run alongside Plausible, but this sends analytics data to both providers. Configure consent and privacy disclosures for your audience before enabling Google Analytics.

1. In Google Analytics, create or select a GA4 property, then add a Web data stream for your deployed site. Copy its Measurement ID, which starts with `G-`.
2. In Netlify, add `REACT_APP_GA_MEASUREMENT_ID` with that ID under **Site configuration → Environment variables**, then redeploy.
3. For local testing, use a separate GA4 property/Measurement ID in `.env.local` and set `REACT_APP_GA_ENABLE_IN_DEV=true`. Restart `npm start` afterward so CRA reloads the environment. Do not use the production Measurement ID for development if you want to keep local hits out of production reports.

### Consent and privacy behavior

Plausible and Google Analytics do not load until the visitor accepts analytics consent. The first visit displays a consent dialog centered over the page. Accepting stores consent in the browser under `portfolio_analytics_consent`; declining stores the denied choice and keeps analytics disabled.

When GA4 initializes, Consent Mode defaults analytics and advertising storage to denied. The implementation uses anonymous measurement settings and sends no names, email addresses, messages, passwords, or other personal form values to analytics.

Remove or update these browser-stored choices when testing consent behavior:

```js
localStorage.removeItem('portfolio_analytics_consent');
location.reload();
```

## Admin browser push notifications

The contact form can send a browser push notification to one subscribed admin
browser when a visitor submission succeeds or fails. Visitors do not get
subscribed. The subscription is stored in Netlify Blobs so it survives function
restarts and deploys.

1. Generate a VAPID key pair locally:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Add these Netlify environment variables, then redeploy:

   - `PUSH_VAPID_PUBLIC_KEY` — the generated public key
   - `PUSH_VAPID_PRIVATE_KEY` — the generated private key; never expose this in React variables
   - `PUSH_VAPID_SUBJECT` — an admin email such as `mailto:you@example.com`
   - `PUSH_SETUP_TOKEN` — a long random setup token; do not commit it

3. On the browser/device where you want alerts, open `/contact?push-setup=1`,
   enter `PUSH_SETUP_TOKEN`, and choose **Enable notifications**.

For Vercel deployments, add a Redis/Upstash storage integration and make sure
`KV_REST_API_URL` and `KV_REST_API_TOKEN` are available to the deployment. The
Vercel function is [api/push.js](./api/push.js); without Redis, Vercel cannot
persist the browser subscription between serverless invocations.

The browser must allow notifications and remain subscribed to receive alerts.
Only one admin subscription is retained; enabling it on another browser replaces
the previous subscription. Browser push does not guarantee delivery when the
browser or operating system has disabled notifications.

### Page-view tracking

Automatic initial page views are disabled in the GA4 configuration to avoid duplicate hits. Client-side route changes are tracked separately as `page_view` events through the React Router integration.

Tracked page paths include `/`, `/about`, `/services`, `/portfolio`, `/contact`, `/Qualification`, `/Group`, and `/hotels`. Route titles are also attached for GA4 reports.

### Custom events

The portfolio currently records these GA4 events:

| Event                      | Trigger                          | Parameters                                 |
| -------------------------- | -------------------------------- | ------------------------------------------ |
| `page_view`                | Route navigation                 | `page_location`, `page_path`, `page_title` |
| `nav_click`                | Portfolio navigation link        | `page_path`, `navigation_label`            |
| `resume_download`          | Resume download button           | `format`                                   |
| `social_click`             | Social-profile link              | `platform`, `link_url`                     |
| `generate_lead`            | Contact form sent successfully   | `lead_source`, `form_status`               |
| `contact_form_failure`     | Contact form fails to send       | `error_type`                               |
| `project_repository_click` | Featured-project repository link | `project_title`                            |
| `chatbot_opened`           | Chat panel opened or closed      | `action`                                   |
| `chatbot_message_sent`     | Chat response succeeds or fails  | `result`                                   |

To review these events in GA4, open **Reports → Realtime** and test each interaction in a production build, or use **Admin → DebugView** during development with a separately configured GA4 property.

To use successful contact submissions as a conversion, open **Admin → Events** in GA4 and mark `generate_lead` as a key event. Do not enable enhanced user-data collection unless the applicable privacy notice and consent requirements have been reviewed.

### Production error monitoring

The application reports browser errors to GA4 as `exception` events. Error tracking includes:

- JavaScript runtime errors
- Unhandled promise rejections
- React rendering crashes
- The affected route
- A sanitized error message
- A shortened browser or React component stack

To inspect errors:

1. Open **Google Analytics → Reports → Realtime** for immediate test events.
2. Open **Explore → Blank exploration** for production analysis.
3. Create an event filter where `Event name = exception`.
4. Add dimensions for `page_path`, `source`, `description`, and `stack_trace`.

Error reporting requires analytics consent. Error details are limited to their first 500–1500 characters, and names, email addresses, messages, passwords, and submitted form values are not intentionally included.
