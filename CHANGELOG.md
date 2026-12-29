# Changelog

Release notes for each version. The GitHub Release body for a version is taken from its section here.

## [1.0.0] - 2026-12-29

First release. **Mesh History** keeps dated copies of your bed height maps and compares them. For DWC 3.7, standalone and SBC.

### ✨ New

- **Library:** save the current height map with its date, bed temperature and a note.
- **Compare:** see the difference between two maps, with or without height offset and tilt.
- **Repeatability and trend:** how much the probe varies, and how the bed changes over time or with temperature.
- **Automation:** add lines to `mesh.g` or `bed.g` that save every new map. You see the change first, and the old file is backed up. Needs RepRapFirmware 3.6 or later.
- **Export:** CSV, PNG or Markdown.

It never sends G-code and never moves the machine.
