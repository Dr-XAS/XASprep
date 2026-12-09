import { lazy, Suspense, useId, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { BlockMath } from 'react-katex';
import ViewerPanel from './ViewerPanel';
import { absorptionWarnings, createAbsorptionPlot, formatMetric } from '../lib/absorption-viewer';
import 'katex/dist/katex.min.css';
import './AbsorptionViewer.css';

const Plot = lazy(() => import('react-plotly.js'));
const DEFAULT_HEIGHT = 380;
const MIN_HEIGHT = 280;
const MAX_HEIGHT = 800;

// The resize, keyboard and export behaviour was adapted from ViewerPanel,
// ViewerDisplayControls and ResizablePlotCard in xraylarch-web
// 5abaf8c784cd5f056ab783f9556d35a0937b7056. Host-owned controls intentionally
// expose only the attenuation data provided by XASprep.
export default function AbsorptionViewer({ result, theme = 'light', revision }) {
  const id = useId();
  const plotRef = useRef(null);
  const dragRef = useRef(null);
  const [showLegend, setShowLegend] = useState(true);
  const [height, setHeight] = useState(DEFAULT_HEIGHT);
  const [viewRevision, setViewRevision] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [viewerError, setViewerError] = useState('');
  const [plotReady, setPlotReady] = useState(false);
  const [resizing, setResizing] = useState(false);
  const warnings = absorptionWarnings(result);
  const title = `${result.element} ${result.edge} edge`;
  const filename = `xasprep-${result.element}-${result.edge}-absorption`;
  const plot = useMemo(() => createAbsorptionPlot(result.plot, {
    theme, height, showLegend, sourceRevision: revision, viewRevision,
  }), [result.plot, theme, height, showLegend, revision, viewRevision]);

  function resize(next) {
    setHeight(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.round(next))));
  }

  function beginResize(event) {
    if (event.button !== 0 || event.isPrimary === false) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id: event.pointerId, y: event.clientY, height };
    setResizing(true);
  }

  function endResize() {
    dragRef.current = null;
    setResizing(false);
  }

  function keyboardResize(event) {
    const step = event.shiftKey ? 48 : 16;
    const next = { ArrowUp: height - step, ArrowDown: height + step, Home: MIN_HEIGHT, End: MAX_HEIGHT, Enter: DEFAULT_HEIGHT, ' ': DEFAULT_HEIGHT }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    resize(next);
  }

  async function downloadImage() {
    if (!plotRef.current) return;
    setExporting(true);
    setViewerError('');
    try {
      const { default: Plotly } = await import('plotly.js/dist/plotly');
      await Plotly.downloadImage(plotRef.current, { format: 'png', filename, scale: 2 });
    } catch {
      setViewerError('The plot image could not be downloaded. Please try again.');
    } finally {
      setExporting(false);
    }
  }

  const canExport = !result.error && !!plot && plotReady && !exporting;
  const download = (
    <button type="button" className="viewer-icon-button" onClick={downloadImage} disabled={!canExport}
      aria-label={`Download the ${title} plot as a PNG image`} title={exporting ? 'Exporting…' : 'Download the current plot as a PNG image'}>
      <Download size={17} aria-hidden="true" />
    </button>
  );

  return (
    <ViewerPanel className="absorption-viewer" title={title} label={`${title} calculation result`} icon={Activity}
      detail={Number.isFinite(result.edge_value) ? `${formatMetric(result.edge_value, 1)} eV` : null} actions={download}>
      {result.error ? <div className="absorption-viewer-error" role="alert">{result.error}</div> : <>
        <div className="absorption-context">
          <dl className="absorption-metrics">
            <div className={warnings.edgeJump ? 'absorption-metric is-warning' : 'absorption-metric'} title="Target edge jump: about 1.0. Warning below 0.3 or above 3.5.">
              <dt>Edge jump</dt>
              <dd>{warnings.edgeJump && <AlertTriangle size={13} aria-label="Outside suggested range" />}{formatMetric(result.edge_jump)}</dd>
            </div>
            <div className={warnings.maxAbsorption ? 'absorption-metric is-warning' : 'absorption-metric'} title="Total absorption should ideally stay below 4.0.">
              <dt>Max absorption</dt>
              <dd>{warnings.maxAbsorption && <AlertTriangle size={13} aria-label="Above suggested maximum" />}{formatMetric(result.abs_max)}</dd>
            </div>
          </dl>
          {result.compound_latex && <div className="absorption-composition"><BlockMath>{result.compound_latex.replace(/\$\$/g, '')}</BlockMath></div>}
        </div>
        {(warnings.edgeJump || warnings.maxAbsorption) && (
          <p className="absorption-warning-note"><AlertTriangle size={13} aria-hidden="true" />
            {[warnings.edgeJump && 'Edge jump outside 0.3–3.5.', warnings.maxAbsorption && 'Max absorption exceeds 4.'].filter(Boolean).join(' ')}
          </p>
        )}

        {plot ? <>
          <div className="absorption-plot" id={`${id}-plot`} style={{ height }} aria-label={`Calculated absorption and transmission near the ${title}`}>
            <Suspense fallback={<div className="absorption-plot-placeholder" role="status">Loading plot…</div>}>
              <Plot
                data={plot.data}
                layout={plot.layout}
                config={{ responsive: true, displaylogo: false, scrollZoom: false, modeBarButtonsToRemove: ['sendChartToCloud'], toImageButtonOptions: { format: 'png', filename, scale: 2 } }}
                useResizeHandler
                onInitialized={(_figure, graphDiv) => { plotRef.current = graphDiv; setPlotReady(true); }}
                onUpdate={(_figure, graphDiv) => { plotRef.current = graphDiv; }}
                onError={() => setViewerError('The plot could not be displayed. Calculation metrics are still available above.')}
                style={{ width: '100%', height: '100%' }}
              />
            </Suspense>
          </div>

          <div className="viewer-display-controls" role="group" aria-label={`${title} display controls`}>
            <div className="viewer-control-group">
              <label className="viewer-toggle"><input type="checkbox" checked={showLegend} onChange={event => setShowLegend(event.target.checked)} />Show legend</label>
              <label className="viewer-field">Height
                <select value={height} onChange={event => resize(Number(event.target.value))} aria-label={`${title} plot height`}>
                  {[...new Set([280, DEFAULT_HEIGHT, 520, 680, height])].sort((a, b) => a - b).map(value => <option key={value} value={value}>{value} px</option>)}
                </select>
              </label>
              <span className="viewer-control-note">Calculated with xraylib · energy in eV</span>
            </div>
            <div className="viewer-control-group viewer-control-end">
              <button type="button" onClick={() => setViewRevision(value => value + 1)} title="Restore the calculated energy and absorption ranges"><RotateCcw size={13} aria-hidden="true" />Reset zoom</button>
            </div>
          </div>

          <div className="viewer-plot-resizer" role="separator" tabIndex={0} data-resizing={resizing || undefined}
            aria-label={`Resize ${title} plot height`} aria-controls={`${id}-plot`} aria-orientation="horizontal"
            aria-valuemin={MIN_HEIGHT} aria-valuemax={MAX_HEIGHT} aria-valuenow={height} aria-valuetext={`${height} pixels`}
            title="Drag to resize. Up/Down arrows adjust height; Enter or double-click restores the default."
            onPointerDown={beginResize}
            onPointerMove={event => { if (dragRef.current?.id === event.pointerId) resize(dragRef.current.height + event.clientY - dragRef.current.y); }}
            onPointerUp={endResize}
            onPointerCancel={() => { if (dragRef.current) resize(dragRef.current.height); endResize(); }}
            onLostPointerCapture={endResize}
            onKeyDown={keyboardResize}
            onDoubleClick={() => resize(DEFAULT_HEIGHT)}>
            <span className="viewer-plot-grip" aria-hidden="true" />Drag to resize plot
          </div>
        </> : <div className="absorption-viewer-error" role="status">Plot data not provided. Available calculation metrics are shown above.</div>}

        {viewerError && <p className="absorption-viewer-error" role="alert">{viewerError}</p>}
      </>}
    </ViewerPanel>
  );
}
