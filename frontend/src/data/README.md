# ECO opening data

`ecoOpenings.json` is generated from the Lichess `chess-openings` dataset:

- Source: https://github.com/lichess-org/chess-openings
- Pinned source commit: `4b8622759e7ae6f93f011cc6c83a3823401ab45e`
- License: CC0 1.0 (public domain dedication)
- Included fields: UCI move sequence, ECO code, and English opening name

The generated JSON intentionally omits PGN and position fields that the UI does
not need. This keeps the browser bundle smaller and avoids adding a runtime npm
dependency. To regenerate it from a checkout of the source dataset, run:

```bash
node scripts/generate-openings-data.js <path-to-chess-openings>
```
