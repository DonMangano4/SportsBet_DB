# V2 coverage and safe rollout

The pipeline only collects and analyzes **OpenLigaDB** matches. It does not yet cover every league, the Europa/Conference leagues, referee/cards, or volleyball. No provider is silently treated as complete.

## Validation
1. Run the **SportsBet V2 free data scan** GitHub Action manually.
2. Download artifact `sportsbet-v2-coverage`.
3. Inspect `coverage.json`: `competitions`, `matches`, `finished`, `errors`.
4. Inspect `team_scan.json`: `matches_available`, `complete_window`, `skipped`.
5. Compare several sample fixtures to official league results before any model integration.

## Cleanup policy
Do not delete old scripts, workflows, data, logos, or production files until their references, scheduled jobs and deployment dependencies have been audited. Current PR does not remove anything.

Historical frequencies are descriptive; do not interpret them as predictive probabilities or betting recommendations.
