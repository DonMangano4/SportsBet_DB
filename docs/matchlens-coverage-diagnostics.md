# MatchLens V2 — diagnostic de couverture (phase 1)

This change extends the existing authenticated `/v2-data` page; it does not replace the production site or historical ticket system.

## Currently implemented
- Fetches competitions and season matches using the existing OpenLigaDB API proxy.
- Filters the selected competition's fixtures by UTC day, upcoming matches, missing/invalid fields or full calendar (first 250).
- Makes provider and browser refresh time explicit.
- Allows per-fixture review ("correct" or "incorrect") and JSON export in the browser. Feedback is **not** saved to GitHub or D1.
- Includes an important caveat: a provider's *absent* fixtures require a second independent reference to detect.

## Data collection pipeline
The existing `v2-free-data.yml` Action currently caps at 12 discovered leagues per season by default, writes a 14-day artifact and does not serve those artifacts in `/v2-data`. Do not label the current page a GitHub Actions data viewer. Upstream freshness is not available in its API response. To widen coverage, assess providers and their terms, then introduce source adapters with an explicit provenance, rate-limit and deduplication strategy.

## Verification
Review the existing page after deploying the feature branch and verify filtering with a real fixture, an empty-day case, a match with missing fields, export and sign-in. Production integration and CI/build verification are pending.

## Safety
No automatic tickets, odds or calibrated predictions. Do not remove prior data, scripts or scheduled workflows before dependency checks.
