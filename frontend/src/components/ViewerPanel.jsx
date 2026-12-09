import { useId, useState } from 'react';
import './ViewerPanel.css';

/**
 * The collapsible card every Dr.XAS results viewer sits in: a disclosure
 * triangle, the viewer's icon and title, an always-visible detail, and actions
 * on the right. Collapsing only hides the body, so a plot keeps its zoom.
 */
export default function ViewerPanel({ title, icon: Icon, detail, actions, children, label = title, className = '' }) {
  const id = useId();
  const [collapsed, setCollapsed] = useState(false);

  function toggle() {
    setCollapsed(value => !value);
    // Plotly sizes itself on window resize; tell it once the body is visible again.
    if (collapsed) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  return (
    <section className={`viewer-panel ${className}`.trim()} aria-label={label} data-collapsed={collapsed}>
      <header className="viewer-panel-heading">
        <h3>
          <button type="button" className="viewer-panel-toggle" aria-expanded={!collapsed} aria-controls={id}
            aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`} onClick={toggle}>
            <svg className="viewer-panel-triangle" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4 2.5v7L9 6z" fill="currentColor" /></svg>
            {Icon && <Icon className="viewer-panel-icon" size={16} strokeWidth={2} aria-hidden="true" />}
            <span>{title}</span>
          </button>
        </h3>
        {detail && <span className="viewer-panel-detail">{detail}</span>}
        {actions && <div className="viewer-panel-actions" hidden={collapsed}>{actions}</div>}
      </header>
      <div id={id} className="viewer-panel-body" hidden={collapsed}>{children}</div>
    </section>
  );
}
