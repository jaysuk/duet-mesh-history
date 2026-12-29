# Mesh History

A DuetWebControl 3.7 plugin that keeps dated copies of bed height maps and compares them: drift over time, change with bed temperature, probe repeatability, and warping versus plain tilt.

It has no SBC component, so it installs the same way on a standalone Duet and in SBC mode. It never sends G-code and never moves the machine. It has been tested on real hardware.

## Install

Download `MeshHistory-<version>.zip` from the releases page (or build it) and install it under Settings, Plugins. It appears under **Plugins → Mesh History**. A "Mesh History" widget is also offered to flexible layouts.

## Use

- **Library**: press *Read library* to list `heightmap*.csv` in the system directory and the maps in `0:/sys/MeshHistory/`. Nothing is read before you press it. Load maps one at a time or all in turn.
- **Save current map to history**: copies the active height map file unchanged to `0:/sys/MeshHistory/<date>_<time>.csv`. The bed temperature offered is the temperature **at save time, not at probing time**; correct it if needed. You are warned if the same heights are already saved.
- **Compare**: difference B minus A. *Remove height offset* ignores a uniform shift (probe trigger height, Z datum). *Remove tilt* ignores the bed leaning differently. What is left after both is a change of shape. Export as CSV, PNG or Markdown.
- **Repeatability**: standard deviation and range per point across three or more maps.
- **Trend**: mean height, tilt and flatness against date or bed temperature.
- **Automation**: adds lines to `mesh.g` (or creates it) that save a dated copy after each probe.

### The mesh.g snippet

On the Automation tab, press *Add to my macros*. The plugin reads `mesh.g` and `bed.g`, shows the change line by line, and writes only when you press *Save*. You can edit the text first. The old file is kept next to it as `.bak`.

- `mesh.g` runs when you send `G29`. If it does not exist it is created with `G29 S0` and the lines, which probes the same way. If you use `G29` with a probe number (`K`), add it to the `G29 S0` line.
- `bed.g` is offered only if it contains `G29 S0`, because that skips `mesh.g`.
- The lines are not added automatically when `G29 S0` is inside an `if` or loop, or when a later line checks `result`. You can place them yourself in the editor.

You can also copy the lines (they use your bed heater number) and put them after `G29 S0`. They need RepRapFirmware 3.6 or later (string `take`/`drop`), a set clock, and an existing `0:/sys/MeshHistory` folder, which the firmware does not create (adding the lines with the plugin, or saving one map from the Library tab, does). The temperature is written into the file name. Two side effects: the firmware then reports the dated copy as the active map file (`G29 S1` still loads `heightmap.csv`), and the copy includes any Z datum shift in force, which *Remove height offset* takes out. If probing reported an error, check the copy before relying on it.

## How the numbers are worked out

- Tilt is a least-squares plane through the points both maps have; it is quoted in mm across that area and in degrees. A single row or column only determines tilt along itself.
- Different grids are compared by bilinear interpolation on the coarser grid, only where the areas overlap, and are labelled as interpolated. Nothing is extrapolated. Different axis letters are refused.
- "RMS deviation" of a map is the standard deviation about its mean, as in the file header.
- The summary uses these thresholds: difference RMS below 0.01 mm is "no meaningful difference"; offset and tilt are mentioned from 0.02 mm; shape RMS below 0.01 mm is "unchanged", below 0.03 mm "slightly", otherwise "changed"; "mostly tilt" or "mostly shape" means at least 70 % of the offset-free variance.
- A slope against temperature needs at least 4 maps spanning at least 10 °C. It shows the number of maps and R squared. It does not prove temperature is the cause.
- Repeatability mixes probe noise with real bed movement unless the maps were taken back to back under the same conditions.

## Limits

- Notes and temperatures live in `0:/sys/MeshHistory/index.json`. If it is missing or damaged the maps still list and compare; a damaged index is copied to `index.json.bak` before being replaced.
- A map's date comes from its header, else its last-modified time (shown which).
- The widget picks the latest two saved maps by the date in the file name, else last modified.
- No 3D view. Very large grids show colours and a readout, not a number in every cell.
- Copying the snippet may need manual selection, because browsers only allow clipboard access over HTTPS.

## Requirements

DuetWebControl 3.7. The snippet needs RepRapFirmware 3.6 or later.

## Development

```
npm install
npm test
DWC_DIR=/path/to/DuetWebControl npm run typecheck
DWC_DIR=/path/to/DuetWebControl npm run verify-build
```

Licence: GPL-3.0-or-later.
