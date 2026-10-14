# SportsBet V2 — free data collection

Run the isolated collector without changing the current site or publishing betting picks.

- Workflow: `.github/workflows/v2-free-data.yml`
- Script: `scripts/v2_free_collector.py`
- Outputs: `data/v2/matches.json` and `data/v2/coverage.json` (GitHub Actions artifact)
- Start with 12 discovered leagues per season; manually dispatch with `max_leagues=0` to try all.
- No API key or payment required. The workflow respects OpenLigaDB's 60 requests/minute/IP guidance.
- An unsuccessful league is reported under `errors`, not silently treated as covered.
- This does **not** yet merge with PropLine, the production database, referee/card data, or volleyball.
- The normalized dataset is a source audit, not a calibrated betting model.

OpenLigaDB: https://api.openligadb.de/index.html
