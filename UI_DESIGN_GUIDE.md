# XASprep UI and viewer guide

XASprep (formerly EasyXASCalc) is a compact sample-preparation workbench. It shares one look with
the other Dr.XAS web apps (XAScraft, the Dr.XAS assistant and the DXAS viewer):
the same colours, the Figtree typeface, the same header, settings column, panels
and spectrum viewer. XAScraft is the reference; when the two disagree, match it.

## Implementation

- `frontend/src/App.jsx` owns sample composition, pellet geometry, measurement
  edges, API requests, calculation snapshots and the theme choice (System, Light
  or Dark; `src/lib/theme.js`, stored as `xasprep-theme`, and applied before
  first paint by the script in `index.html`).
- `frontend/src/lib/calculation.js` validates finite positive inputs and converts
  mg or mg/cm² to the backend's g/cm². Pellet area is π(diameter_mm / 20)² cm².
  Blank fields remain blank. Switching modes preserves loading without rounding.
- `frontend/src/components/ViewerPanel.jsx` is the family viewer card: a
  collapsible heading with icon, title, detail and actions. The summary table and
  each edge viewer use it.
- `frontend/src/components/AbsorptionViewer.jsx` fills a viewer card with the
  edge's metrics and formula, the plot and a slim drag-to-resize bar. Legend,
  reset zoom and PNG download are icon buttons in the card heading.
- `frontend/src/lib/absorption-viewer.js` clones Plotly payloads at the host
  boundary. Plotly may mutate the clone; the saved calculation remains intact.
- `frontend/src/design-system/drxas-family.css` holds the family tokens and the
  self-hosted Figtree faces; `fonts/` keeps the font files with their OFL licence,
  and `integration-provenance.json` says where each value came from.

## Visual rules

Colour lives in the `--ath-*` tokens of `drxas-family.css`: light values on
`:root`, dark ones on `html[data-theme="dark"]`. A rule that names a colour of
its own breaks one of the two themes, so use a token. The primary is the family
violet (hsl 263 70% 50% light, 255 92% 76% dark); the plum-to-coral brand
gradient appears in the wordmark accent and, in XASprep, in the card tints below. The page canvas is the warm cream
of XAScraft, settings and viewer cards sit on white. Tints drawn from the three stops of the Dr.XAS brand gradient
(`--tint-plum|rose|coral-*` in `App.css`, light and dark) tell the parts apart:
the settings sections are plum, rose and coral cards with a gradient icon, the
summary is plum, and edge cards cycle rose, coral, plum. Every card is capped
with a 2 px brand-gradient line, and Calculate wears the gradient's plum-to-rose
half (dark enough for its text). Other actions and selections stay violet. Figtree is used for page and
plot text, on the family type scale (`--text-caption` 11 px to `--text-display`
22 px).

The layout follows XAScraft: a 66 px header with the Dr.XAS mark, wordmark,
credits, source link and theme selector; a settings column with the Calculate
button and its "Find edges automatically" checkbox at the top; a draggable
splitter (280 to 640 px, at most 55% of the window, 360 px by default, remembered
as `xasprep-sidebar-width`; arrow keys adjust it, Enter or double-click restores
it); results on the canvas, with the status line in the results heading and edge
cards side by side as width allows; and a 33 px status bar. From 900 px up the
page fills the window and the two columns scroll separately. Below 900 px they stack. Controls are 30 px, grow
to 44 px on coarse pointers, and keep visible labels, units and focus rings.

Plots use the family Plotly style: white plot area in light, #17171c in dark,
light grid, axis lines with outside ticks, Figtree 12 px. Traces take the brand
gradient's colours by order (plum absorption, coral transmission, then rose, …) and are lightened on the
dark canvas to at least 3.5:1 contrast. Absorption is solid; transmission keeps
the backend's dash-dot style. The legend sits above the plot because both upper
corners of a dual-axis edge plot hold data.

## Scientific and interaction boundaries

The backend remains the scientific authority. This is an energy-domain
attenuation/transmission viewer, not an Athena processing integration. It does
not expose k/R/q transformations, wavelets, structures, FEFF paths or fitting.
Backend arrays, encoded arrays, axis bindings, edge energies and numerical metrics
are preserved. Energy is in eV, absorption is dimensionless, transmission is %,
and edge-finder limits are in keV.

The default sample calculates on mount. Subsequent input edits require Calculate.
With "Find edges automatically" on (the default), Calculate first replaces the
edge list with the first component's edges in the From–To window, then
calculates; if none are found the list is kept. Editing the edge list by hand
turns the option off.
Every displayed result retains its original formula/geometry context; changed
scientific inputs show a stale-result notice. An in-flight or failed request keeps
previous results explicitly labelled. Cancelled requests cannot restore cleared
results or overwrite newer requests. Individual edge errors remain visible.

Theme, legend, plot height, column width and collapse are view settings and do not call the API.
Plot zoom and legend trace visibility survive presentation changes through a
stable calculation/view revision. Reset zoom explicitly restores calculated
ranges. Collapse keeps the viewer mounted. PNG export captures the current plot.

Existing warning thresholds remain: edge jump below 0.3 or above 3.5, or maximum
absorption above 4. Missing metrics display “Not provided”. These UI thresholds
are guidance, not a new scientific acceptance criterion.

## Verification

Run `npm run lint` and `npm run build` in `frontend/`, start the Flask server and
check `/healthz`. Exercise calculations with known fixtures, both input modes,
validation, auto-edge discovery, per-edge errors, stale results, dark/light themes,
plot zoom/legend/resize/collapse, keyboard focus and a 390 px viewport. Compare
numeric outputs with the unchanged backend; a plausible plot is not validation.

Provenance is recorded in `frontend/src/design-system/integration-provenance.json`.
XAScraft's code is AGPL-3.0, so only its design values were taken; the CSS and
components here are written for this app.
