import { useEffect, useState } from 'react';
import YearPicker from './YearPicker';
import { withPaths } from '../api';

// Sidebar: collapse button, global year, page navigation, budget tree and backend status.

// Icon paths (24x24). To give a new page an icon, add its path here and set `icon` in App.jsx.
const ICONS = {
  dashboard: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  planning: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16',
  statement: 'M5 3h10l4 4v14H5zM9 13v5M13 10v8M17 15v3',
  budgets: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  collapse: 'M15 6l-6 6 6 6',
  expand: 'M9 6l6 6-6 6',
};

function Icon({ name }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.dashboard} />
    </svg>
  );
}

// ---------- backend status ----------

const STATUS_TEXT = {
  checking: 'Checking backend …',
  online: 'Backend online',
  offline: 'Backend offline',
};

// Asks GET /api/health every 10 seconds.
function useBackendStatus() {
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch('/api/health', { signal: controller.signal });
        if (!controller.signal.aborted) setStatus(response.ok ? 'online' : 'offline');
      } catch {
        if (!controller.signal.aborted) setStatus('offline');
      }
    }
    check();
    const timer = setInterval(check, 10000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);

  return status;
}

// ---------- budget tree ----------

// Clicking a name opens the budget (see openBudget in App.jsx). The arrows expand and collapse.
function BudgetTree({ structure, selectedId, onOpen }) {
  const [expanded, setExpanded] = useState(() => new Set());

  // Expand the parents of the selected budget so it is visible (e.g. after choosing it in Sollkosten).
  useEffect(() => {
    if (!selectedId) return;
    const parentOf = Object.fromEntries(structure.map((node) => [node.id, node.parent_id]));
    const parents = [];
    for (let id = parentOf[selectedId]; id; id = parentOf[id]) parents.push(id);
    setExpanded((open) => (parents.every((id) => open.has(id)) ? open : new Set([...open, ...parents])));
  }, [selectedId, structure]);

  function toggle(id) {
    setExpanded((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  // The list is in tree order, so a budget is visible when its parent is visible and expanded.
  const rows = [];
  const opened = {};
  for (const node of withPaths(structure)) {
    const isProject = node.parent_id === null;
    if (!isProject && !opened[node.parent_id]) continue;
    rows.push(node);
    opened[node.id] = isProject || expanded.has(node.id);
  }

  return (
    <ul className="tree">
      {rows.map((node) => {
        const isProject = node.parent_id === null;
        const selected = isProject ? selectedId === null : selectedId === node.id;
        const open = opened[node.id];
        return (
          <li key={node.id}>
            <div className={selected ? 'tree__row is-selected' : 'tree__row'} style={{ paddingLeft: node.depth * 14 }}>
              {node.is_leaf || isProject ? (
                <span className="tree__spacer">{node.is_leaf && !isProject ? '•' : ''}</span>
              ) : (
                <button type="button" className="tree__toggle" aria-expanded={open}
                  aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`} onClick={() => toggle(node.id)}>
                  {open ? '▾' : '▸'}
                </button>
              )}
              <button type="button" className="tree__label" aria-current={selected ? 'true' : undefined}
                title={isProject ? 'All budgets' : node.path.join(' › ')} onClick={() => onOpen(node)}>
                {isProject ? 'All budgets' : node.name}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ---------- sidebar ----------

export default function Sidebar({
  pages, current, onNavigate,
  year, onYearChange,
  budgets, selectedId, onOpenBudget,
  collapsed, onToggle,
}) {
  const status = useBackendStatus();

  return (
    <aside className={collapsed ? 'sidebar sidebar--collapsed' : 'sidebar'}>
      <div className="sidebar__top">
        <button type="button" className="sidebar__toggle" aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={onToggle}>
          <Icon name={collapsed ? 'expand' : 'collapse'} />
        </button>
      </div>

      <div className="sidebar__section">
        {collapsed ? (
          <div className="sidebar__year" title="Year">{year}</div>
        ) : (
          <>
            <h2 className="sidebar__heading">Year</h2>
            <YearPicker year={year} onChange={onYearChange} />
          </>
        )}
      </div>

      <nav className="sidebar__section" aria-label="Pages">
        {Object.entries(pages).filter(([, page]) => !page.hideInNav).map(([id, page]) => (
          <button key={id} type="button" className={id === current ? 'sidebar__item is-active' : 'sidebar__item'}
            aria-current={id === current ? 'page' : undefined} title={page.label} onClick={() => onNavigate(id)}>
            <Icon name={page.icon} />
            <span className="sidebar__label">{page.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar__section sidebar__section--grow">
        {collapsed && (
          <button type="button" className="sidebar__item" title="Show budgets" aria-label="Show budgets"
            onClick={onToggle}>
            <Icon name="budgets" />
          </button>
        )}
        {/* Hidden, not removed, so the expanded branches are remembered while the sidebar is collapsed. */}
        <div hidden={collapsed}>
          <h2 className="sidebar__heading">Budgets</h2>
          {budgets.structure ? (
            <BudgetTree structure={budgets.structure} selectedId={selectedId} onOpen={onOpenBudget} />
          ) : (
            <p className="muted">{budgets.error ? 'Budgets not available.' : 'Loading …'}</p>
          )}
        </div>
      </div>

      <div className="sidebar__status" role="status" title={STATUS_TEXT[status]}>
        <span className={`dot dot--${status}`} />
        <span className="sidebar__label">{STATUS_TEXT[status]}</span>
      </div>
    </aside>
  );
}
