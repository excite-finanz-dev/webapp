import { useState } from 'react';
import { Card, Empty, LoadError } from '../components/Card';
import YearPicker from '../components/YearPicker';
import { LEVELS, ROLES, euros, useTree, withPaths } from '../api';

// Overview of the planned costs (Soll) from the backend.
// Blocks without backend data yet (spent, forecast, approvals, activity) show "Not imported yet".

const TABLE_COLUMNS = ['ID', 'Budget', 'Level', 'Responsible', 'Planned', 'Share'];

export default function Dashboard() {
  const [year, setYear] = useState(new Date().getFullYear());
  const { tree, error, reload } = useTree(year);

  return (
    <div className="page">
      <div className="page__head">
        <h1>Budget Overview</h1>
        <YearPicker year={year} onChange={setYear} />
      </div>

      {error && <LoadError message={error} onRetry={reload} />}
      {!tree && !error && <p role="status">Loading …</p>}
      {tree && <Overview nodes={withPaths(tree)} year={year} />}
    </div>
  );
}

function Overview({ nodes, year }) {
  const root = nodes[0];
  const total = root.planned_total_cents;
  const leaves = nodes.filter((node) => node.is_leaf && node !== root);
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
        <Card title={`Planned Budget by Measure ${year}`}>
          {measures.length === 0 || total === 0 ? (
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
