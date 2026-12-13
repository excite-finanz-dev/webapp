import { Card, Empty, LoadError } from '../components/Card';
import { LEVELS, ROLES, euros, subtreeOf, withPaths } from '../api';

// Overview of the planned costs (Soll) from the backend.
// Blocks without backend data yet (spent, forecast, approvals, activity) show "Not imported yet".

const TABLE_COLUMNS = ['ID', 'Budget', 'Level', 'Responsible', 'Planned', 'Share'];

// year, budgets and selectedId come from the sidebar (see App.jsx).
export default function Dashboard({ year, budgets, selectedId }) {
  const { tree, error, reload } = budgets;

  // With a budget selected in the sidebar only that budget and everything below it is shown.
  const scoped = tree && selectedId ? subtreeOf(tree, selectedId) : [];
  const nodes = tree && withPaths(scoped.length > 0 ? scoped : tree);
  const scopeName = scoped.length > 0 ? nodes[0].name : 'All budgets';

  return (
    <div className="page">
      <div className="page__head">
        <div>
          <h1>Budget Overview</h1>
          <p className="muted">{scopeName} · {year}</p>
        </div>
      </div>

      {error && <LoadError message={error} onRetry={reload} />}
      {!tree && !error && <p role="status">Loading …</p>}
      {nodes && <Overview nodes={nodes} year={year} />}
    </div>
  );
}

function Overview({ nodes, year }) {
  const root = nodes[0];
  const total = root.planned_total_cents;
  const leaves = nodes.filter((node) => node.is_leaf);
  const withoutPlan = leaves.filter((node) => node.planned_total_cents === 0).length;
  const measures = nodes.filter((node) => node.parent_id === root.id);
  const share = (cents) => (total > 0 ? (cents / total) * 100 : 0);

  return (
    <>
      <div className="kpis">
        <Card title="Total Budget">
          <div className="kpi">{euros.format(total / 100)}</div>
          <div className="kpi__note">planned costs {year}</div>
        </Card>
        <Card title="Spent to Date">
          <Empty />
        </Card>
        <Card title="Forecast at Completion">
          <Empty />
        </Card>
        <Card title="Work Packages">
          <div className="kpi">{leaves.length}</div>
          <div className="kpi__note">{withoutPlan} without planned costs</div>
        </Card>
      </div>

      <div className="grid-2">
        <Card title={`Planned Budget Breakdown ${year}`}>
          {measures.length === 0 ? (
            <div className="empty">No sub-budgets.</div>
          ) : total === 0 ? (
            <div className="empty">No planned costs for {year} yet.</div>
          ) : (
            measures.map((node) => (
              <div className="bar-row" key={node.id}>
                <div className="bar-row__label">
                  <span>{node.name}</span>
                  <strong>{euros.format(node.planned_total_cents / 100)}</strong>
                </div>
                <div className="bar">
                  <div className="bar__fill" style={{ width: `${share(node.planned_total_cents)}%` }} />
                </div>
              </div>
            ))
          )}
        </Card>
        <Card title="Pending Approvals">
          <Empty />
        </Card>
      </div>

      <Card title="Budget Structure">
        <table>
          <thead>
            <tr>
              {TABLE_COLUMNS.map((column) => (
                <th key={column} className={column === 'Planned' || column === 'Share' ? 'num' : undefined}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {nodes.map((node) => (
              <tr key={node.id}>
                <td className="muted">{node.id}</td>
                <td style={{ paddingLeft: 10 + node.depth * 22 }}>
                  {node.is_leaf ? node.name : <strong>{node.name}</strong>}
                </td>
                <td>{LEVELS[node.level] ?? '–'}</td>
                <td>{ROLES[node.responsible_role] ?? '–'}</td>
                <td className="num">{euros.format(node.planned_total_cents / 100)}</td>
                <td className="num">{share(node.planned_total_cents).toFixed(0)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Recent Activity">
        <Empty />
      </Card>
    </>
  );
}
