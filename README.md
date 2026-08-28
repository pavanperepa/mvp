# Prime 22 Yards Austin market penetration dashboard

A privacy-safe Next.js dashboard answering one question for the Leander and
Pflugerville academies: **how much of the child population within driving
distance are we actually reaching, and where are we not reaching it at all?**

Family enquiries come from the registration workbook. The ZIP universe and child
counts come from the Census — deliberately, because a ZIP that has never produced
an enquiry has no workbook rows and would otherwise be invisible.

The dashboard carries **no advertising data of any kind**: no spend, cost per
lead, impressions, or platform metrics. The browser also receives no lead names,
email addresses, phone numbers, street addresses, free-text notes, or medical
information.

## UI stack

The interface uses Radix UI for accessible selects and tooltips, Motion for
restrained transitions and loading states, ECharts for the campaign-by-ZIP
heatmap, MapLibre for the ZIP map, and Tailwind CSS for the responsive visual
system.

## Dashboard behavior

The page reads top to bottom as an argument:

1. **Read this first** — what a lead is and is not, the date window, why two data
   sources are used, the drive-time rule, the two known coverage gaps, why the
   market is the cricket-affinity population rather than every child, and what
   audience selection does and does not do. Everything a first-time viewer would
   otherwise interrupt to ask.
2. **Filters** — market audience, month range, workbook campaign, CRM outcome,
   and drive-time scope. Scope defaults to the 30-minute catchment; widening it
   to 45 minutes is opt-in, because stretch ZIPs dilute every ratio on the page.
3. **Penetration summary** — market within reach, leads per 1,000 in the
   selected audience, the share of leads coming from strongholds, and the
   children in ZIPs that have produced nothing. The last two cards filter the
   ranking when clicked.
4. **Opportunity scope** — addressable youth population by drive-time band.
5. **ZIP map** — leads per 1,000 in market by default, overlaid with the 15/30/45
   minute drive-time rings. ZIPs with no lead at all are drawn in a separate
   colour rather than at the pale end of the ramp.
6. **ZIP ranking** — tabbed into the three decisions: where we are winning,
   where we reach thinly, and where we have never appeared. Ranks are global, so
   a ZIP keeps its position however it is reached.
7. **Lead quality** — outcome counts, and an explicit reconciliation between the
   total enquiry count and the smaller in-catchment figure used above it.
8. **How to read this** — every term defined, rendered from the definitions the
   build script ships inside the data bundle.
9. **Appendix** — which workbook campaign each lead arrived through, collapsed.

Only campaigns classified as `Leander / Austin` or `Pflugerville` are included.
Manual-entry campaigns are excluded from acquisition reporting. Recorded join
signals are clearly labeled as unverified and are never presented as
payment-confirmed enrollments. Cost per enrollment, CAC, revenue opportunity,
competitor pressure, and ancestry-based affinity scoring remain excluded until
their source data and definitions are validated.

### The three buckets

A ZIP inside the selected scope is exactly one of:

| Bucket | Test | Action label |
| --- | --- | --- |
| Never reached | zero enquiries | `Never reached` |
| Stronghold | at or above par | `Defend & deepen`, or `Fix follow-up` |
| Under-penetrated | below par | `Grow coverage`, or `Fix follow-up` |

`Fix follow-up` overrides the volume story wherever at least 30% of a ZIP's
outcomes are unknown, because a ZIP can look healthy on lead count while leaking
at the follow-up stage.

**Par is self-referential.** It is the 75th percentile of leads per 1,000 in the
selected audience among our *own* ZIPs that produced leads, so closing every gap on the
page means matching our best areas — not saturating the market. Use par to
prioritise, and the overall leads-per-1,000 figure to judge how much room is
left. The UI states this in the "How to read this" panel.

## Market definition

The denominator is a **selectable audience**, defaulting to the cricket-affinity
market rather than every child in the catchment. Inside 30 minutes' drive there
are about 157,000 children aged 5-13 but only about 9,200 in cricket-nation
families — and every registration on record is from one. Quoting the larger
number understates penetration by more than an order of magnitude and points ad
spend at an audience that has produced no enrolments.

Two instruments, because no single Census table covers it:

| Audience | Source | Method |
| --- | --- | --- |
| South Asian groups (Indian, Pakistani, Bangladeshi, Sri Lankan, Nepalese, Bhutanese, Sikh, Afghan) | ACS `B02018` detailed groups + `B01001D` sex-by-age (Asian alone) | The group's share of the Asian tally applied to *Asian* children 5-13, so the community is counted at its own child rate |
| UK, Australia/NZ, Caribbean, Southern & East Africa | ACS `B05006` place of birth | Foreign-born counts scaled by a community multiplier and the ZIP's child rate |

Detailed-group tables are pulled from Census Reporter (`B02018021` form), which
needs no API key, rather than `api.census.gov` (`B02018_021E` form), which does.

**Ancestry is deliberately not used for UK and Australian families.** ACS
"English ancestry" is overwhelmingly colonial-era descent — in ZIP 78717 it
returns 2,691 people against 54 (±56) actually born in England — so it would
inflate the market rather than target it. Place of birth is the honest
instrument, and its ZIP-level margins routinely exceed the estimate, which is
why those groups are their own low-confidence audience and every ZIP reports
confidence for the selected audience.

Selecting a narrow audience re-ranks the board, because market size is one of the
two terms in the opportunity score. Audience counts size markets; they never
classify a lead.

## Run locally

Install dependencies:

```powershell
python -m pip install -r requirements.txt
npm install
```

Regenerate the anonymized workbook bundle and start Next.js:

```powershell
npm run data:build
npm run dev
```

`data:build` only re-reads the workbook. The Census and routing snapshots are
refreshed separately, since both call external services:

```powershell
npm run data:demographics   # Census child counts and ZCTA geometry
npm run data:drivetimes     # OSRM drive times and Valhalla isochrones
npm run data:refresh        # all three, in order
```

Open `http://localhost:3000`.

## Data build and deployment

`SM Leads` remains the canonical workbook source. The build script deduplicates
frontend identifiers, attaches aggregate Census/ZCTA context and ZIP geometry,
scans the output for private fields, and writes `public/data/dashboard.json`.
The dashboard is fully static — there is no request-time API call, so any static
host will serve it.

Create a production build. Next.js writes the deployable site to `out/`:

```powershell
npm run build
```

### Deploy to Render

The repository includes `render.yaml` for a Render Static Site. Render runs
`npm ci && npm run build`, publishes `out/`, and redeploys automatically when a
commit reaches the connected branch. The Node version is pinned in
`.node-version`. No start command, database, persistent disk, source workbook,
or deploy-time environment variable is required.

For the first deployment:

1. Push the repository to GitHub.
2. In Render, choose **New > Blueprint** and connect this repository.
3. Keep the detected `prime-22-yards-austin-dashboard` Static Site and apply the
   Blueprint.
4. When the deploy succeeds, open the generated `onrender.com` URL and verify
   that the dashboard and map load.
5. Optionally add the production hostname under **Settings > Custom Domains**.

The deployed data bundle must always be generated and reviewed locally. Do not
change the Render build command to `npm run build:with-data` or
`npm run data:refresh`: the ignored source workbook contains private customer
data and is intentionally unavailable to Render.

To publish updated dashboard data:

```powershell
npm run data:build
python -m unittest discover -s tests
git add public/data/dashboard.json
git commit -m "Refresh dashboard data"
git push
```

Run `npm run data:refresh` instead of `npm run data:build` only when Census and
routing snapshots also need to be refreshed. Inspect the generated dashboard
locally before committing it. A successful push triggers an atomic Render
redeploy.

The Render URL is publicly reachable. `robots.txt` and the page metadata prevent
normal search indexing but are not authentication. Add an access-control layer
before sharing the URL if the dashboard must be restricted to approved viewers.

## Verification

```powershell
python -m unittest discover -s tests
npm test
npm run lint
npm run build
npm run test:e2e
```

Tests cover Austin-only scoping, inclusive month filtering, contact
deduplication, campaign/ZIP attribution, outcome KPIs, ZIP penetration, the
three penetration buckets, catchment-versus-modeled scoping, the absence of any
advertising metric in both the data bundle and the rendered page, desktop
behavior, and mobile behavior.

`npm run test:e2e` starts an isolated `next dev` server on port 3100 and does not
reuse an existing process. On a resource-constrained machine, lower the worker
count with `npm run test:e2e -- --workers=2`.

## Catchment and drive time

Families are assumed not to travel more than 30 minutes to a facility, so
market scope is measured in routed driving time rather than radius. Around
these two sites the mile-to-minute relationship is strongly uneven — a ZIP ten
miles out through Austin traffic can cost more time than one twenty miles out
along a toll corridor — so no single radius reproduces the 30-minute contour.
This is also why the drawn contour is spiky: it reaches much further along the
highways.

ZIPs are grouped into bands rather than cut off at a threshold:

| Band | Drive time | Market weight |
| --- | --- | --- |
| Core | up to 15 min | 1.00 |
| Comfortable | 15-30 min | 0.60 |
| Stretch | 30-45 min | 0.20 |
| Outside | over 45 min | 0.00 |

Weights are planning judgments, stated in the UI, not measured propensities.
They feed the market-size term of the opportunity score, which replaced the old
separate proximity term so drive time is not counted twice. ZIPs beyond the
modeled range are retained whenever leads were observed there, so nothing a
campaign produced disappears from the dashboard.

Drive times come from the public OSRM router and are **free-flow**: they do not
model weekday evening congestion, which is when practice actually happens, so
treat them as a floor. Each ZIP is routed from a single centroid, which averages
over large or oddly shaped ZIPs.

## Demographic vintage

Child counts come from the most recent ACS 5-year release (table B09001) at ZIP
level. ZIP-level age is never published more recently than the current ACS
5-year vintage; annual population estimates stop at county level, and single-year
ages only appear in the decennial census. The 2020 Decennial single-year age
distribution is therefore used only as the *shape* that splits the ACS brackets
(age 5, 6-8, 9-11, 12-14) into the 5-7, 8-10, and 11-13 coaching bands.

Margins of error are carried through and surfaced as a per-ZIP confidence label,
which a decennial headcount did not require but an ACS estimate does.

Setting `CENSUS_API_KEY` is *intended* to scale counts toward 2025 using county
population estimates. **That path is currently broken upstream:** the Vintage
2025 `pep/charagegroups` endpoint returns 404, as do the 2023 and 2024 vintages,
and the only surviving county dataset (`2023/pep/charv`) keys on single-year
`AGE` rather than `AGEGROUP`. The failure is caught, so the build falls back to
unadjusted ACS values and now reports that in the dashboard footer. Do not
describe the figures as 2025-projected while the footer says otherwise.
