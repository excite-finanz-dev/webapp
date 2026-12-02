// Dashboard skeleton. Every block shows "Not imported yet" until real data from the backend is there

function Empty() {
  return <div className="empty">Not imported yet</div>;
}

function Card({ title, children }) {
  return (
    <section className="card">
      <h2 className="card__title">{title}</h2>
      {children}
    </section>
  );
}

const KPI_LABELS = ['Total Budget', 'Spent to Date', 'Forecast at Completion', 'Active Projects'];
const TABLE_COLUMNS = ['ID', 'Project', 'Lead', 'Budget', 'Spent', 'Utilisation', 'Status'];

export default function Dashboard() {
  return (
    <div className="page">
      <h1>Budget Overview</h1>

      <div className="kpis">
        {KPI_LABELS.map((label) => (
          <Card key={label} title={label}>
            <Empty />
          </Card>
        ))}
      </div>

      <div className="grid-2">
        <Card title="Planned vs. Actual Spending">
          <Empty />
        </Card>
        <Card title="Pending Approvals">
          <Empty />
        </Card>
      </div>

      <Card title="Project Budgets">
        <table>
          <thead>
            <tr>
              {TABLE_COLUMNS.map((c) => <th key={c}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={TABLE_COLUMNS.length}><Empty /></td>
            </tr>
          </tbody>
        </table>
      </Card>

      <Card title="Recent Activity">
        <Empty />
      </Card>
    </div>
  );
}
