# Prime 22 Yards Austin executive dashboard

A professional, privacy-safe Next.js dashboard for Austin-area lead and ZIP-market analysis. It combines the current lead workbook with exact child age-band populations, aggregate South Asian community context, and Census ZIP geometry.

The deployed frontend is read-only and contains no lead names, email addresses, phone numbers, street addresses, free-text notes, or medical information.

## What executives can see

- Unique leads, positive intent, join signals, unreachable-only contacts, and ZIP completeness.
- ZIP choropleths for leads, positive intent, child population, child density, overall footprint, directional opportunity, and community context.
- Child population filters for ages 5–7, 8–10, 11–13, and combined ages 5–13.
- Leander, Pflugerville, campaign, stage, month, and manual-entry filters.
- Ranked ZIP actions: Grow coverage, Fix follow-up, Defend & deepen, and Monitor.
- Monthly acquisition trends, campaign outcome mix, campaign scorecard, and data-quality queue.

The current workbook contains 350 lead events and 328 deduplicated contacts. Only eight lead contacts reliably match an exact student age, so age filters describe ZIP-market population rather than claiming to filter all historical leads by child age.

## Run locally

Install the Python and JavaScript dependencies:

```powershell
python -m pip install -r requirements.txt
npm install
```

The anonymized data bundle is already generated. Start the dashboard:

```powershell
npm run dev
```

Open `http://localhost:3000`.

## Data and production builds

Regenerate the privacy-safe frontend bundle locally from the current workbook:

```powershell
npm run data:build
```

The source workbook is intentionally excluded from Git. After refreshing the
bundle, commit only `public/data/dashboard.json` (and any intentional Census
snapshot changes).

Create the deployable static export:

```powershell
npm run build
```

The finished static site is written to `out/`. It can be deployed to Vercel or any static web host. The app includes `noindex` metadata and a restrictive `robots.txt`, but an unlisted URL is not authentication; this is why only anonymized and aggregate data is shipped.

`npm run build` does not access the private workbook, so Vercel can build from
the checked-in anonymized bundle. To refresh the data and build in one local
command, use `npm run build:with-data`.

## Workbook rules

- `SM Leads` is the canonical lead source.
- `Form Responses 1` supplies registration and exact-age enrichment when phone or email matches.
- `Whatsapp` can add a recorded outreach flag but never creates a lead or changes its funnel stage.
- `Pfluegerville` age labels such as `U-7` are preserved but not interpreted as exact ages until the business validates their meaning.
- `Sheet8` is excluded as duplicate registration data.
- `Meet & Greet`, `Austin-Leander`, and `Follow sheet` are listed in data quality but excluded from KPIs because they do not have a reliable structured schema.
- Manual-entry campaigns are excluded from acquisition views by default and can be included with the dashboard toggle.

The build script fails if required source files are missing and performs a privacy scan before writing `public/data/dashboard.json`.

## Demographic refresh

The checked-in demographic snapshot contains:

- Exact ages 5–13 from 2020 Decennial Census DHC table PCT12.
- 2020–2024 ACS B02018 aggregate Asian Indian and selected South Asian group estimates with margins of error.
- 2024 Census Gazetteer ZCTA centroids and land areas.
- Census TIGERweb ZCTA polygons.

Refresh it only when the demographic source needs updating:

```powershell
python scripts/refresh_demographics.py
npm run data:build
```

The refresh script uses HTTP range requests to read only the required PCT12 segment from the official Texas DHC archive.

## Metric definitions

- **Lead event:** one row in `SM Leads`.
- **Unique lead:** a parent/contact deduplicated by normalized email or US phone number.
- **Positive intent:** Interested, Negotiation, Trial, Joined, or explicit registration/join evidence.
- **Join signal:** recorded status or notes evidence, not payment confirmation.
- **Unreachable-only:** recorded unreachable activity with no positive signal in the selected view.
- **Overall lead footprint:** unique leads per 1,000 children ages 5–13.
- **Directional lead gap:** additional leads required to reach the 75th-percentile footprint among in-catchment ZIPs with at least 500 children ages 5–13 and observed leads. It is a benchmark scenario, not a forecast.

Race and ethnicity never affect ZIP opportunity ranking. Community fields are aggregate context only and may contain overlapping selected-group reports.

## Verification

```powershell
python -m unittest discover -s tests
npm test
npm run lint
npm run build
npm run test:e2e
```

The Playwright suite covers desktop and mobile layouts, age filtering, map-layer selection, campaign filtering, and synchronized executive views.
