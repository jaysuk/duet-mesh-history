# Mesh History - notes for Claude

DWC 3.7 plugin. Family scaffolding guide: `jaysuk/dwc-plugin-template` CLAUDE.md.

## Layout
- `src/model/` - all logic, pure and unit tested (`src/__tests__/`). `machine.ts` is the only file that touches the machine (through an injected interface).
- `src/useLibrary.ts` - page and widget state; `busy` keeps machine requests strictly sequential.
- `src/components/` - thin Vue views. `test/` - mount tests with `test/fakeMachine.ts`.

## Rules
- Never send G-code. Never write outside `<system>/MeshHistory/`. Nothing is read on open, only on a button press.
- Deleting and replacing need a confirm dialog naming the file.
- CSV parsing is `parseHeightMap` from `dwc-gcode-core`; do not add another parser. Only the header date is read locally (`heightMap.ts`), because the core does not expose it.
- Every UI string is in `src/i18n/en.json` (avoid `|` and `@`, which vue-i18n treats specially).
- The macro snippet (`model/snippet.ts`) documents the firmware behaviour it relies on; re-check RRF source before changing it.
- Summary thresholds are in `model/summary.ts` and repeated in the README.

## Gates
`npm test`, then `DWC_DIR=../DuetWebControl npm run typecheck` and `npm run verify-build`.
