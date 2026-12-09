import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { PlusIcon, TrashIcon, BeamIcon, MoleculeIcon, EdgeIcon, HeartIcon, GithubIcon, XLogoIcon, MailIcon, PelletIcon, InfoAlertIcon, ResetIcon, SummaryIcon, BalanceIcon } from './components/icons';
import AbsorptionViewer from './components/AbsorptionViewer';
import ThemeSelector from './components/ThemeSelector';
import ViewerPanel from './components/ViewerPanel';
import { prepareCalculation, convertComponents } from './lib/calculation';
import { absorptionWarnings } from './lib/absorption-viewer';
import { applyTheme, readThemePreference, saveThemePreference, systemPrefersDark, SYSTEM_DARK_QUERY } from './lib/theme';
import { trackEvent } from './analytics';
import markLight from './assets/logo/drxas-mark-light.png';
import markDark from './assets/logo/drxas-mark-dark.png';
import './App.css';

// The workstation serves HTTP; IDs must also work outside secure contexts.
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const initialComponents = () => [
  { id: uid(), compound: 'LiNi0.5Mn0.25Co0.25O2', area_density: 60, mass: 5 },
  { id: uid(), compound: 'BN', area_density: 10, mass: 50 },
];
const initialEdges = () => ['Mn', 'Co', 'Ni'].map(element => ({ id: uid(), element, type: 'K' }));
// The settings column's width is the reader's to set, and is remembered.
const SIDEBAR_KEY = 'xasprep-sidebar-width';
const SIDEBAR_MIN = 280;
const SIDEBAR_MAX = 640;
const SIDEBAR_DEFAULT = 360;
const clampSidebar = value => Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, Math.round(value)));
const readSidebar = () => {
  try { const saved = Number(localStorage.getItem(SIDEBAR_KEY)); return saved ? clampSidebar(saved) : SIDEBAR_DEFAULT; } catch { return SIDEBAR_DEFAULT; }
};
// Set by vite.config.js from the commit this bundle was built from.
const BUILD_LABEL = import.meta.env.VITE_BUILD_LABEL;
const BUILD_SHA = import.meta.env.VITE_BUILD_SHA;
const BUILD_DATE = import.meta.env.VITE_BUILD_DATE;
const errorMessage = error => error.response?.data?.error || error.message || 'The calculation could not be completed. Please try again.';

function App() {
  const [themePreference, setThemePreference] = useState(readThemePreference);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const theme = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference;
  const [calcMode, setCalcMode] = useState('pellet');
  const [pelletDiameter, setPelletDiameter] = useState(7);
  const [components, setComponents] = useState(initialComponents);
  const [edges, setEdges] = useState(initialEdges);
  const [autoEdgeMin, setAutoEdgeMin] = useState(4);
  const [autoEdgeMax, setAutoEdgeMax] = useState(30);
  const [elementsList, setElementsList] = useState([]);
  const [elementsError, setElementsError] = useState(false);
  const [isAutoFetching, setIsAutoFetching] = useState(false);
  const [edgeNotice, setEdgeNotice] = useState(null);
  const [autoEdges, setAutoEdges] = useState(true);
  const [isCalculating, setIsCalculating] = useState(false);
  const [calculation, setCalculation] = useState(null);
  const [error, setError] = useState(null);
  const [invalidField, setInvalidField] = useState(null);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(null);
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState(null);
  const [sidebarWidth, setSidebarWidthState] = useState(readSidebar);
  const [splitDrag, setSplitDrag] = useState(null);
  const calculationRequest = useRef(null);
  const edgeRequest = useRef(null);
  const revision = useRef(0);
  const prepared = prepareCalculation({ components, edges, calcMode, pelletDiameter });
  const inputKey = JSON.stringify(prepared.payload || null);
  const stale = calculation && calculation.inputKey !== inputKey;
  const results = calculation?.results || [];
  const successfulResults = results.filter(result => !result.error).length;

  useEffect(() => { saveThemePreference(themePreference); }, [themePreference]);
  useEffect(() => { applyTheme(theme); }, [theme]);
  useEffect(() => {
    let query;
    try { query = window.matchMedia(SYSTEM_DARK_QUERY); } catch { return undefined; }
    const follow = event => setSystemDark(event.matches);
    query.addEventListener?.('change', follow);
    return () => query.removeEventListener?.('change', follow);
  }, []);

  const setSidebarWidth = value => setSidebarWidthState(clampSidebar(value));
  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_KEY, String(sidebarWidth)); } catch { /* Still applies for this visit. */ }
    // Plotly sizes itself on window resize, so tell the plots the column moved.
    const frame = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    return () => cancelAnimationFrame(frame);
  }, [sidebarWidth]);
  const beginSplit = event => {
    if (event.button !== 0 || event.isPrimary === false) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    setSplitDrag({ id: event.pointerId, x: event.clientX, width: sidebarWidth });
  };
  const moveSplit = event => { if (splitDrag?.id === event.pointerId) setSidebarWidth(splitDrag.width + event.clientX - splitDrag.x); };
  const endSplit = () => setSplitDrag(null);
  const keySplit = event => {
    const step = event.shiftKey ? 64 : 16;
    const next = { ArrowLeft: sidebarWidth - step, ArrowRight: sidebarWidth + step, Home: SIDEBAR_MIN, End: SIDEBAR_MAX, Enter: SIDEBAR_DEFAULT }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setSidebarWidth(next);
  };

  const loadElements = () => {
    setElementsError(false);
    axios.get('/api/elements').then(response => setElementsList(response.data)).catch(() => setElementsError(true));
  };
  useEffect(() => {
    loadElements();
    axios.get('/api/likes').then(response => setLikeCount(response.data.count)).catch(() => setLikeError('Appreciation count unavailable.'));
  }, []);

  const cancelEdgeLookup = () => {
    edgeRequest.current?.abort();
    edgeRequest.current = null;
    setIsAutoFetching(false);
    setEdgeNotice(null);
  };
  const updateComponent = (id, field, value) => {
    cancelEdgeLookup();
    setComponents(previous => previous.map(component => component.id === id ? { ...component, [field]: value } : component));
    setError(null);
  };
  const updateEdge = (id, field, value) => {
    cancelEdgeLookup();
    setAutoEdges(false);
    setEdges(previous => previous.map(edge => edge.id === id ? { ...edge, [field]: value } : edge));
  };

  const handleModeSwitch = newMode => {
    if (newMode === calcMode) return;
    const converted = convertComponents(components, newMode, pelletDiameter);
    if (converted.error) { setError(converted.error); return; }
    setComponents(converted.components);
    setCalcMode(newMode);
    setError(null);
  };

  // The button passes a click event; applySuggestion passes the list it just built,
  // since the state update has not landed yet.
  const handleCalculate = async (override, edgeOverride) => {
    const stack = Array.isArray(override) ? override : components;
    const edgeList = Array.isArray(edgeOverride) ? edgeOverride : edges;
    const request = stack === components && edgeList === edges ? prepared : prepareCalculation({ components: stack, edges: edgeList, calcMode, pelletDiameter });
    const requestKey = JSON.stringify(request.payload || null);
    if (request.error) { setError(request.error); setInvalidField(request.field); return; }
    setInvalidField(null);
    calculationRequest.current?.abort();
    const controller = new AbortController();
    calculationRequest.current = controller;
    const requestRevision = ++revision.current;
    const context = stack.map(component => component.compound.trim()).join(' + ');
    const modeLabel = calcMode === 'pellet' ? `${pelletDiameter} mm pellet` : 'Mass per area';
    setIsCalculating(true);
    setError(null);
    try {
      const response = await axios.post('/api/calculate', request.payload, { signal: controller.signal });
      if (controller.signal.aborted || calculationRequest.current !== controller) return;
      if (response.data.error) throw new Error(response.data.error);
      if (!Array.isArray(response.data.results)) throw new Error('The server returned an invalid calculation response.');
      // The stack is kept so a suggestion can be applied to the right rows even after the user edits the list.
      setCalculation({ results: response.data.results, shared: response.data.shared_suggestion || null, inputKey: requestKey, stack, context, modeLabel, revision: requestRevision });
      trackEvent('calculate_absorption', { calculation_mode: calcMode, sample_count: stack.length, edge_count: edgeList.length });
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    } finally {
      if (calculationRequest.current === controller) setIsCalculating(false);
    }
  };

  // Suggested area densities come back in g/cm²; show them in the unit the
  // current mode edits (mg for a pellet, mg/cm² otherwise).
  const toInputUnit = gPerCm2 => {
    const mgPerCm2 = gPerCm2 * 1000;
    return calcMode === 'pellet' ? mgPerCm2 * Math.PI * (Number(pelletDiameter) / 20) ** 2 : mgPerCm2;
  };
  const inputUnitLabel = calcMode === 'pellet' ? 'mg' : 'mg/cm²';
  const suggestedAbsorbers = suggestion =>
    suggestion ? suggestion.compounds.filter(c => c.role === 'absorber' && c.suggested_area_density != null) : [];

  // Set every absorber to its suggested amount and cap the matrix only when
  // the current amount already breaks the absorption limit; adding more
  // diluent is the user's call.
  const applySuggestion = suggestion => {
    if (!suggestion || !calculation) return;
    const suggestedById = new Map();
    suggestion.compounds.forEach((c, i) => {
      const snap = calculation.stack[i];
      if (!snap || snap.compound.trim() !== c.compound || c.suggested_area_density == null) return;
      const apply = c.role === 'absorber' || (suggestion.matrix_scale != null && suggestion.matrix_scale < 1);
      if (apply) suggestedById.set(snap.id, c.suggested_area_density);
    });
    const next = components.map(c => {
      if (!suggestedById.has(c.id)) return c;
      const value = parseFloat(toInputUnit(suggestedById.get(c.id)).toFixed(3));
      return calcMode === 'pellet' ? { ...c, mass: value } : { ...c, area_density: value };
    });
    cancelEdgeLookup();
    setComponents(next);
    trackEvent('apply_suggestion', { calculation_mode: calcMode });
    handleCalculate(next);
  };

  useEffect(() => {
    handleCalculate();
    return () => { calculationRequest.current?.abort(); edgeRequest.current?.abort(); };
    // Default example is calculated on mount; editing or changing display settings never calculates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resolves to the new edge list, or null when the lookup found nothing or failed,
  // in which case the current edges stay as they are.
  const findEdges = async () => {
    const min = Number(autoEdgeMin), max = Number(autoEdgeMax);
    if (autoEdgeMin === '' || autoEdgeMax === '' || !Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= min) {
      setEdgeNotice('Enter a positive energy range with the maximum above the minimum.');
      return null;
    }
    if (!components[0]?.compound.trim()) { setEdgeNotice('Enter the first component’s formula to find its edges.'); return null; }
    cancelEdgeLookup();
    const controller = new AbortController();
    edgeRequest.current = controller;
    setIsAutoFetching(true);
    try {
      const response = await axios.post('/api/auto_edges', {
        compound: components[0].compound, min_energy: min, max_energy: max,
      }, { signal: controller.signal });
      if (controller.signal.aborted || edgeRequest.current !== controller) return null;
      if (response.data.edges?.length) {
        const found = response.data.edges.map(edge => ({ id: uid(), type: edge.type, element: edge.element }));
        setEdges(found);
        setEdgeNotice(null);
        trackEvent('auto_edges_found', { edge_count: found.length, min_energy: min, max_energy: max });
        return found;
      }
      setEdgeNotice('No edges found in this range for the first component. Existing edges were kept.');
    } catch (failure) {
      if (!controller.signal.aborted) setEdgeNotice(`Edge lookup failed: ${errorMessage(failure)}`);
    } finally {
      if (edgeRequest.current === controller) setIsAutoFetching(false);
    }
    return null;
  };

  // With automatic edges on, Calculate first replaces the edge list with the
  // first component's edges in the From–To window, then calculates those.
  const runCalculate = async () => {
    if (!autoEdges) { handleCalculate(); return; }
    const found = await findEdges();
    handleCalculate(undefined, found || undefined);
  };
  // Editing the edge list by hand is a choice to keep it, so it turns automatic edges off.
  const editEdges = change => { cancelEdgeLookup(); setAutoEdges(false); setEdges(change); };

  const handleClear = () => {
    if (!window.confirm('Clear all sample components, measurement edges, and calculated results?')) return;
    calculationRequest.current?.abort();
    calculationRequest.current = null;
    cancelEdgeLookup();
    setComponents([]); setEdges([]); setCalculation(null); setIsCalculating(false); setError(null);
  };

  const handleLike = async () => {
    setLikeBusy(true); setLikeError(null);
    try {
      const action = liked ? 'unlike' : 'like';
      const response = await axios.post('/api/likes', { action });
      setLikeCount(response.data.count); setLiked(!liked);
      trackEvent(liked ? 'unlike_app' : 'like_app', { value: response.data.count });
    } catch { setLikeError('Could not update appreciation. Please try again.'); }
    finally { setLikeBusy(false); }
  };

  const resultStatus = isCalculating ? 'Calculating…' : results.length ? `${successfulResults} / ${results.length} edges calculated${stale ? ' · inputs changed' : ''}` : 'No results yet';
  const statusTone = isCalculating ? undefined : error ? 'is-error' : stale ? 'is-stale' : undefined;

  return (
    <div className="xas-app">
      <a className="skip-link" href="#calculation-results">Skip to results</a>
      <header className="xas-header">
        <div className="xas-brand">
          <a className="xas-logo" href="https://dr-xas.org/" target="_blank" rel="noreferrer" aria-label="Dr. XAS website">
            <img className="xas-logo-light" src={markLight} alt="" width="44" height="40" />
            <img className="xas-logo-dark" src={markDark} alt="" width="44" height="40" />
          </a>
          <div className="xas-brand-copy">
            <h1 aria-label="XASprep">XAS<span className="xas-brand-accent">prep</span></h1>
            <p className="xas-brand-credits"><span>sample preparation for XAS, powered by <a href="https://github.com/tschoonj/xraylib" target="_blank" rel="noreferrer">xraylib</a>,</span>{' '}<span>and developed by the <a href="https://dr-xas.org/" target="_blank" rel="noreferrer">Dr. XAS team</a>.</span></p>
          </div>
        </div>
        <div className="xas-header-end">
          <a className="xas-header-link" href="https://github.com/Dr-XAS/XASprep" target="_blank" rel="noreferrer"><GithubIcon size={15} aria-hidden="true" /><span className="xas-header-link-label">Source</span></a>
          <div className="xas-theme"><span aria-hidden="true">Theme</span><ThemeSelector value={themePreference} onChange={setThemePreference} /></div>
        </div>
      </header>
      <main className="xas-workspace" style={{ '--xas-sidebar': `${sidebarWidth}px` }}>
        <aside className="xas-parameters" aria-label="Sample configuration">
          <div className="xas-apply">
            <button className="xas-primary calculate-button" onClick={runCalculate} disabled={isCalculating || isAutoFetching} aria-describedby={error ? 'calculation-error' : undefined}><BeamIcon size={19} aria-hidden="true" />{isAutoFetching ? 'Finding edges…' : isCalculating ? 'Calculating…' : 'Calculate absorption'}</button>
            <div className="xas-apply-row">
              <label className="xas-check"><input type="checkbox" checked={autoEdges} onChange={event => { cancelEdgeLookup(); setAutoEdges(event.target.checked); }} />Find edges automatically</label>
              <button className="xas-reset" onClick={handleClear} title="Clear components, edges and results"><ResetIcon size={13} aria-hidden="true" /> Clear</button>
            </div>
            {error && <div id="calculation-error" className="xas-notice error" role="alert"><InfoAlertIcon size={16} aria-hidden="true" /><span>{error}</span></div>}
          </div>
          <div className="xas-param-fields">
            <section className="xas-param-section" aria-labelledby="geometry-title">
              <div className="xas-section-head"><h3 className="xas-section-heading" id="geometry-title"><span className="xas-section-icon"><PelletIcon size={18} aria-hidden="true" /></span>Sample geometry</h3></div>
              <div className="xas-segmented" role="group" aria-label="Calculation mode">
                <button aria-pressed={calcMode === 'pellet'} onClick={() => handleModeSwitch('pellet')}>Pellet mass</button>
                <button aria-pressed={calcMode === 'battery'} onClick={() => handleModeSwitch('battery')}>Mass per area</button>
              </div>
              <div className="diameter-row">
                <div className="xas-field"><label htmlFor="pellet-diameter">Pellet diameter (mm)</label><input id="pellet-diameter" type="number" min="0" step="any" value={pelletDiameter} onChange={event => { setPelletDiameter(event.target.value); setError(null); }} aria-invalid={!!error && invalidField === 'pellet-diameter'} aria-describedby={error && invalidField === 'pellet-diameter' ? 'diameter-error' : undefined} title={calcMode === 'pellet' ? 'Component mass is divided by the circular pellet area.' : 'Used only when converting back to pellet mass.'} />{error && invalidField === 'pellet-diameter' && <span className="validation-error" id="diameter-error">{error}</span>}</div>
                <div className="diameter-presets" role="group" aria-label="Diameter presets">{[7, 13].map(diameter => <button key={diameter} className="xas-chip" aria-pressed={Number(pelletDiameter) === diameter} onClick={() => setPelletDiameter(diameter)}>{diameter} mm</button>)}</div>
              </div>
            </section>
            <section className="xas-param-section" aria-labelledby="sample-title">
              <div className="xas-section-head"><h3 className="xas-section-heading" id="sample-title"><span className="xas-section-icon"><MoleculeIcon size={18} aria-hidden="true" /></span>Sample composition</h3><button className="icon-button xas-section-add" aria-label="Add component" title="Add component" onClick={() => { cancelEdgeLookup(); setComponents(previous => [...previous, { id: uid(), compound: 'Al', mass: 5, area_density: 10 }]); }}><PlusIcon size={17} /></button></div>
              <div className="sample-list">{components.map((component, index) => (
                <div className="sample-row" key={component.id}>
                  <span className="row-number" aria-hidden="true">{index + 1}</span>
                  <div className="xas-field"><label htmlFor={`formula-${component.id}`} className={index ? 'sr-only' : undefined}>Formula</label><input id={`formula-${component.id}`} type="text" spellCheck={false} value={component.compound} onChange={event => updateComponent(component.id, 'compound', event.target.value)} aria-invalid={!!error && invalidField === `formula-${component.id}`} aria-describedby={error && invalidField === `formula-${component.id}` ? `formula-error-${component.id}` : undefined} />{error && invalidField === `formula-${component.id}` && <span className="validation-error" id={`formula-error-${component.id}`}>{error}</span>}</div>
                  <div className="xas-field"><label htmlFor={`amount-${component.id}`} className={index ? 'sr-only' : undefined}>{calcMode === 'pellet' ? 'Mass (mg)' : 'mg/cm²'}</label><input id={`amount-${component.id}`} type="number" min="0" step="any" value={calcMode === 'pellet' ? component.mass : component.area_density} onChange={event => updateComponent(component.id, calcMode === 'pellet' ? 'mass' : 'area_density', event.target.value)} aria-invalid={!!error && invalidField === `amount-${component.id}`} aria-describedby={error && invalidField === `amount-${component.id}` ? `amount-error-${component.id}` : undefined} />{error && invalidField === `amount-${component.id}` && <span className="validation-error" id={`amount-error-${component.id}`}>{error}</span>}</div>
                  <button className="icon-button danger" aria-label={`Remove component ${index + 1}`} onClick={() => { cancelEdgeLookup(); setComponents(previous => previous.filter(item => item.id !== component.id)); }}><TrashIcon size={14} /></button>
                </div>
              ))}</div>
              {!components.length && <p className="field-hint">Press + to add a component.</p>}
            </section>
            <section className="xas-param-section" aria-labelledby="edges-title">
              <div className="xas-section-head"><h3 className="xas-section-heading" id="edges-title"><span className="xas-section-icon"><EdgeIcon size={18} aria-hidden="true" /></span>Measurement edges</h3><button className="icon-button xas-section-add" aria-label="Add edge" title="Add edge" onClick={() => editEdges(previous => [...previous, { id: uid(), type: 'K', element: 'Co' }])}><PlusIcon size={17} /></button></div>
              <div className={autoEdges ? 'edge-range is-auto' : 'edge-range'}>
                <div className="xas-field"><label htmlFor="edge-min">From (keV)</label><input id="edge-min" type="number" min="0" step="any" value={autoEdgeMin} onChange={event => { cancelEdgeLookup(); setAutoEdgeMin(event.target.value); }} /></div>
                <div className="xas-field"><label htmlFor="edge-max">To (keV)</label><input id="edge-max" type="number" min="0" step="any" value={autoEdgeMax} onChange={event => { cancelEdgeLookup(); setAutoEdgeMax(event.target.value); }} /></div>
                {!autoEdges && <button className="xas-button" onClick={findEdges} disabled={isAutoFetching || !components.length} title="Replace the list with the first component’s edges in this range">{isAutoFetching ? 'Finding…' : 'Find'}</button>}
              </div>
              {autoEdges && <p className="field-hint">Edges of the first component in this range are found on Calculate.</p>}
              {edgeNotice && <p className="xas-notice info" role="status">{edgeNotice}</p>}
              {elementsError && <div className="xas-notice warning" role="status">Element list unavailable. <button className="xas-link-button" onClick={loadElements}>Retry</button></div>}
              <div className="edge-list">{edges.map((edge, index) => (
                <div className="edge-row" key={edge.id}>
                  <label htmlFor={`element-${edge.id}`} className="sr-only">Element {index + 1}</label><select id={`element-${edge.id}`} value={edge.element} onChange={event => updateEdge(edge.id, 'element', event.target.value)}>{elementsList.length ? elementsList.map(element => <option key={element.symbol} value={element.symbol}>{element.symbol} · Z {element.atomic_number}</option>) : <option value={edge.element}>{edge.element}</option>}</select>
                  <label htmlFor={`shell-${edge.id}`} className="sr-only">Shell {index + 1}</label><select id={`shell-${edge.id}`} value={edge.type} onChange={event => updateEdge(edge.id, 'type', event.target.value)}>{['K', 'L1', 'L2', 'L3'].map(shell => <option key={shell}>{shell}</option>)}</select>
                  <button className="icon-button danger" aria-label={`Remove ${edge.element} ${edge.type} edge ${index + 1}`} onClick={() => editEdges(previous => previous.filter(item => item.id !== edge.id))}><TrashIcon size={14} /></button>
                </div>
              ))}</div>
              {!edges.length && <p className="field-hint">Find edges, or press + to add one.</p>}
            </section>
          </div>
        </aside>
        <div className="xas-splitter" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Resize the settings column"
          aria-valuemin={SIDEBAR_MIN} aria-valuemax={SIDEBAR_MAX} aria-valuenow={sidebarWidth} data-resizing={splitDrag ? true : undefined}
          title="Drag to resize. Left/Right arrows adjust; double-click restores the default."
          onPointerDown={beginSplit} onPointerMove={moveSplit} onPointerUp={endSplit} onPointerCancel={endSplit} onLostPointerCapture={endSplit}
          onKeyDown={keySplit} onDoubleClick={() => setSidebarWidth(SIDEBAR_DEFAULT)} />
        <section id="calculation-results" className="xas-center" aria-labelledby="results-title" aria-busy={isCalculating} tabIndex={-1}>
          <div className="xas-results-heading">
            <h2 id="results-title">Absorption &amp; transmission</h2>
            {calculation && <p className="results-context"><span>{calculation.context}</span><span>{calculation.modeLabel}</span></p>}
            <p className="xas-project-status" role="status"><i className={statusTone} aria-hidden="true" />{resultStatus}</p>
          </div>
          <div className="xas-results-notices" aria-live="polite">
            {isCalculating && <div className="xas-notice info">Calculating the requested edges…{calculation && ' Previous results remain visible below.'}</div>}
            {stale && <div className="xas-notice warning"><InfoAlertIcon size={16} aria-hidden="true" /><span>Inputs have changed. These results use the previous configuration. Calculate again to update.</span></div>}
            {error && calculation && <div className="xas-notice error">Calculation needs attention. Previous results are shown below.</div>}
          </div>
          {!results.length && !isCalculating && <div className="xas-results-empty"><span className="xas-results-empty-icon" aria-hidden="true"><EdgeIcon size={40} strokeWidth={1} /></span><h3>Your sample, at each edge</h3><p>Set the composition and measurement edges, then calculate absorption to see the predicted spectra.</p></div>}
          {results.length > 0 && <div className="xas-summary-row">
          {results.length > 0 && (
            <ViewerPanel className="summary-panel" title="Summary" icon={SummaryIcon} detail="Target jump 1.0 · max abs. < 4">
              <div className="summary-scroll">
                <table className="summary-table">
                  <thead><tr><th>Edge</th><th>Edge jump</th><th>Max abs.</th><th>Status</th></tr></thead>
                  <tbody>
                    {results.map((result, index) => {
                      const key = `${result.element}-${result.edge}-${index}`;
                      if (result.error) return <tr key={key} className="is-error"><td className="summary-edge">{result.element} {result.edge}</td><td colSpan={3} className="summary-error">{result.error}</td></tr>;
                      const warnings = absorptionWarnings(result);
                      const adjust = warnings.edgeJump || warnings.maxAbsorption;
                      return (
                        <tr key={key} className={adjust ? 'is-warn' : 'is-ok'}>
                          <td className="summary-edge">{result.element} {result.edge} <span className="summary-muted">{result.edge_value?.toFixed(0)} eV</span></td>
                          <td className={warnings.edgeJump ? 'summary-number is-warning' : 'summary-number'}>{result.edge_jump?.toFixed(2)}</td>
                          <td className={warnings.maxAbsorption ? 'summary-number is-warning' : 'summary-number'}>{result.abs_max?.toFixed(2)}</td>
                          <td><span className={adjust ? 'summary-badge warn' : 'summary-badge ok'}>{adjust ? 'Adjust' : 'OK'}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </ViewerPanel>
          )}
          {results.some(result => !result.error) && (
            <ViewerPanel className="summary-panel loading-panel" title="Sample for edge jump 1.0" icon={BalanceIcon} detail="Apply one edge, or one loading for all">
              <div className="summary-scroll">
                <table className="summary-table">
                  <thead><tr><th>Edge</th><th>Amount</th><th><span className="sr-only">Apply</span></th></tr></thead>
                  <tbody>
                    {results.map((result, index) => {
                      if (result.error) return null;
                      const key = `${result.element}-${result.edge}-${index}`;
                      const absorbers = suggestedAbsorbers(result.suggestion);
                      const matrixOver = result.suggestion?.matrix_scale != null && result.suggestion.matrix_scale < 1;
                      return (
                        <tr key={key}>
                          <td className="summary-edge">{result.element} {result.edge}</td>
                          <td>
                            {absorbers.length === 0 ? <span className="summary-muted">No sample contains {result.element}</span> : absorbers.map(c => <div key={c.compound}><strong>{toInputUnit(c.suggested_area_density).toFixed(1)}</strong> {inputUnitLabel} {c.compound}</div>)}
                            {matrixOver && <div className="summary-muted">matrix over limit, cap at {result.suggestion.compounds.filter(c => c.role === 'matrix').map(c => `${toInputUnit(c.suggested_area_density).toFixed(1)} ${inputUnitLabel} ${c.compound}`).join(', ')}</div>}
                          </td>
                          <td className="summary-action">{absorbers.length > 0 && <button className="xas-button summary-apply" onClick={() => applySuggestion(result.suggestion)} disabled={isCalculating} aria-label={`Apply suggested amounts for ${result.element} ${result.edge}`}>Apply</button>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {calculation.shared && suggestedAbsorbers(calculation.shared).length > 0 && (
                    <tfoot>
                      <tr className="summary-shared">
                        <td className="summary-edge">All edges <span className="summary-muted">one loading</span></td>
                        <td>
                          {suggestedAbsorbers(calculation.shared).map(c => <div key={c.compound}><strong>{toInputUnit(c.suggested_area_density).toFixed(1)}</strong> {inputUnitLabel} {c.compound}</div>)}
                          <div className="summary-muted">
                            <span className="summary-shared-edges">{calculation.shared.edges.map(edge => {
                              const off = edge.edge_jump < 0.3 || edge.edge_jump > 3.5;
                              return <span key={`${edge.element}-${edge.edge}`} className={off ? 'is-warning' : undefined}>{edge.element} {edge.edge} <strong>{edge.edge_jump.toFixed(2)}</strong></span>;
                            })}</span>
                            jump each · max abs. {Math.max(...calculation.shared.edges.map(edge => edge.abs_max)).toFixed(2)}
                          </div>
                        </td>
                        <td className="summary-action"><button className="xas-primary summary-apply" onClick={() => applySuggestion(calculation.shared)} disabled={isCalculating} aria-label="Apply one loading for all edges">Apply</button></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </ViewerPanel>
          )}
          </div>}
          {results.length > 0 && <div className="xas-results-grid">{results.map((result, index) => <AbsorptionViewer key={`${result.element}-${result.edge}-${index}`} result={result} theme={theme} revision={calculation.revision} />)}</div>}
        </section>
      </main>
      <footer className="xas-status">
        <span className="xas-status-links">Built by the <a href="https://dr-xas.org/" target="_blank" rel="noreferrer">Dr. XAS team</a><a href="https://x.com/drx_xas" target="_blank" rel="noreferrer" aria-label="Dr. XAS on X"><XLogoIcon size={14} /></a><a href="mailto:dr.xas.drx@gmail.com" aria-label="Email Dr. XAS"><MailIcon size={14} /></a></span>
        <span className="like-control"><span>Useful for your experiment?</span><button onClick={handleLike} disabled={likeBusy} aria-pressed={liked} aria-label={liked ? 'Remove appreciation' : 'Appreciate this app'}><HeartIcon size={15} filled={liked} />{likeCount ?? '—'}</button>{likeError && <span role="status">{likeError}</span>}</span>
        {BUILD_LABEL && <span className="xas-version" title={`Built from ${BUILD_SHA || 'an unknown commit'}${BUILD_DATE ? `, committed ${BUILD_DATE}` : ''}`}>{BUILD_LABEL}</span>}
      </footer>
    </div>
  );
}
export default App;
