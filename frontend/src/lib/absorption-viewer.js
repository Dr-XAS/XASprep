// Host adapter between the backend's Plotly payload and the viewer. It gives
// the plot the Dr.XAS family plot style: Figtree, a white (or near-black)
// canvas, axis lines with outside ticks, faint grids, and the family's
// categorical trace colours. No Athena processing or transforms are used here.
export const PLOT_FONT = 'Figtree, "Avenir Next", Avenir, "Helvetica Neue", Helvetica, Arial, sans-serif';

// The same plot colours as the spectrum viewers in XAScraft and the Dr.XAS workbench.
const themes = {
  light: { canvas: '#ffffff', text: '#444444', muted: '#444444', grid: '#edf0ed', zero: '#d8ded8', line: '#bdc8c0', hover: null, accent: '#6b26d9' },
  dark: { canvas: '#17171c', text: '#fafafa', muted: '#a1a1aa', grid: '#313032', zero: '#52525b', line: '#52525b', hover: '#27272a', accent: '#a78bfa' },
};

// XASprep draws its curves in the Dr.XAS brand gradient's colours, as its cards
// are: absorption in plum, transmission in coral, then the steps between.
export const TRACE_COLORS = ['#6a1b8a', '#e0564f', '#ab2c83', '#8a2482', '#f07a6a', '#581477', '#c8407a'];
// Absorption is the result; transmission is read against it, so it stays lighter and dashed.
const TRACE_WIDTHS = [2, 1.6];

function luminance(channels) {
  return channels.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
}

function hexChannels(color) {
  return /^#[\da-f]{6}$/i.test(color) ? [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16)) : null;
}

// Keep each trace's hue, and on the dark canvas lift only a line that would
// fall below 3.5:1 contrast. Values and line styles are never changed.
export function traceColorForTheme(color, theme) {
  const channels = theme === 'dark' ? hexChannels(color) : null;
  if (!channels) return color;
  const background = luminance(hexChannels(themes.dark.canvas));
  for (let step = 0; step <= 20; step += 1) {
    const lifted = channels.map(channel => Math.round(channel + (255 - channel) * step / 20));
    if ((luminance(lifted) + 0.05) / (background + 0.05) >= 3.5) {
      return `#${lifted.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
    }
  }
  return color;
}

function axisForTheme(axis, colors, standoff) {
  const title = typeof axis.title === 'string' ? { text: axis.title } : axis.title;
  return {
    ...axis,
    color: colors.muted,
    gridcolor: colors.grid,
    zerolinecolor: colors.zero,
    showline: true,
    linecolor: colors.line,
    ticks: 'outside',
    tickcolor: colors.line,
    ticklen: 5,
    automargin: true,
    tickfont: { ...axis.tickfont, family: PLOT_FONT, size: 12, color: colors.muted },
    title: { ...title, font: { ...title?.font, family: PLOT_FONT, size: 13, color: colors.text }, standoff },
  };
}

/**
 * Clone the Plotly payload at the host boundary: Plotly may mutate its inputs.
 * Encoded arrays, numbers, trace identities, dashes, axes and ranges remain
 * unchanged; only colours, widths and type are set here.
 * Source revision identifies the calculation; view revision only resets zoom.
 */
export function createAbsorptionPlot(plot, { theme = 'light', height = 260, showLegend = true, sourceRevision, viewRevision = 0 } = {}) {
  if (!plot || !Array.isArray(plot.data) || plot.data.length === 0) return null;
  const { data, layout = {} } = structuredClone(plot);
  const colors = themes[theme] || themes.light;
  const font = { family: PLOT_FONT, size: 12, color: colors.text };
  const resultLayout = {
    ...layout,
    width: undefined,
    height,
    autosize: true,
    paper_bgcolor: colors.canvas,
    plot_bgcolor: colors.canvas,
    font: { ...layout.font, ...font },
    margin: { ...layout.margin, l: 58, r: 58, t: showLegend ? 30 : 12, b: 44 },
    showlegend: showLegend,
    // Above the plot rather than in a corner: on a dual-axis edge plot both
    // top corners hold data, one trace on each axis.
    legend: {
      ...layout.legend,
      orientation: 'h', x: 0, xanchor: 'left', y: 1.02, yanchor: 'bottom',
      bgcolor: 'rgba(0,0,0,0)', borderwidth: 0,
      font: { ...layout.legend?.font, ...font },
    },
    hoverlabel: {
      ...layout.hoverlabel,
      ...(colors.hover ? { bgcolor: colors.hover, bordercolor: colors.line } : {}),
      font: { family: PLOT_FONT, size: 12, ...(colors.hover ? { color: colors.text } : {}) },
    },
    modebar: { ...layout.modebar, bgcolor: 'rgba(0,0,0,0)', color: colors.muted, activecolor: colors.accent },
    datarevision: sourceRevision,
    uirevision: `${sourceRevision ?? 'absorption'}:${viewRevision}`,
  };
  for (const [key, value] of Object.entries(layout)) {
    if (/^[xy]axis\d*$/.test(key)) resultLayout[key] = axisForTheme(value, colors, 8);
  }
  return {
    data: data.map((trace, index) => {
      const color = TRACE_COLORS[index % TRACE_COLORS.length];
      return {
        ...trace,
        line: { ...trace.line, color: traceColorForTheme(color, theme), width: TRACE_WIDTHS[index] ?? 1.6 },
        ...(trace.marker ? { marker: { ...trace.marker, color: traceColorForTheme(color, theme) } } : {}),
      };
    }),
    layout: resultLayout,
  };
}

export function absorptionWarnings(result) {
  return {
    edgeJump: Number.isFinite(result?.edge_jump) && (result.edge_jump < 0.3 || result.edge_jump > 3.5),
    maxAbsorption: Number.isFinite(result?.abs_max) && result.abs_max > 4,
  };
}

export function formatMetric(value, digits = 3) {
  return Number.isFinite(value) ? value.toFixed(digits) : 'Not provided';
}
