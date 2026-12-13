import { useState } from 'react';
import { Card, Empty, LoadError } from '../components/Card';
import { LEVELS, ROLES, budgetsUrl, withPaths, writeJson } from '../api';

// Measure Management: shows the budget structure and adds new budgets (POST /nodes).
// The tree is shared with the sidebar (see App.jsx), so a new budget shows up there after reload().
function MeasureManagement({ budgets }) {
  const { tree, error, reload } = budgets;
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { ok: boolean, text: string }

  async function addBudget(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setSaving(true);
    setMessage(null);
    try {
      await writeJson(`${budgetsUrl}/nodes`, 'POST', { name: fields.get('name'), parent_id: fields.get('parent') });
      form.reset();
      reload();
      setMessage({ ok: true, text: 'Budget added.' });
    } catch (reason) {
      setMessage({ ok: false, text: reason.message });
    } finally {
      setSaving(false);
    }
  }

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!tree) return <p role="status">Loading …</p>;

  const nodes = withPaths(tree);
  return (
    <Card title="Measure Management">
      <table>
        <thead>
          <tr><th>Budget</th><th>Level</th><th>Responsible</th><th>ID</th></tr>
        </thead>
        <tbody>
          {nodes.map((node) => (
            <tr key={node.id}>
              <td style={{ paddingLeft: 10 + node.depth * 22 }}>
                {node.is_leaf ? node.name : <strong>{node.name}</strong>}
              </td>
              <td>{LEVELS[node.level] ?? '–'}</td>
              <td>{ROLES[node.responsible_role] ?? '–'}</td>
              <td className="muted">{node.id}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <form className="fields" onSubmit={addBudget}>
        <label htmlFor="new-budget">New budget</label>
        <input id="new-budget" name="name" maxLength={120} required disabled={saving} />
        <label htmlFor="parent">below</label>
        <select id="parent" name="parent" defaultValue={nodes[0].id} disabled={saving}>
          {nodes.map((node) => (
            <option key={node.id} value={node.id}>{'  '.repeat(node.depth) + node.name}</option>
          ))}
        </select>
        <button type="submit" disabled={saving}>Add</button>
      </form>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'msg msg--ok' : 'msg msg--error'}>
          {message.text}
        </p>
      )}
    </Card>
  );
}

export default function Admin({ budgets }) {
  const [section, setSection] = useState('measures'); // 'users' | 'measures'

  return (
    <div className="page">
      <h1>Admin</h1>

      <div className="actions">
        <button type="button" className={section === 'users' ? 'btn is-active' : 'btn'}
          onClick={() => setSection('users')}>
          User Management
        </button>
        <button type="button" className={section === 'measures' ? 'btn is-active' : 'btn'}
          onClick={() => setSection('measures')}>
          Measure Management
        </button>
      </div>

      {/* The backend has roles (user_class.py) but no user endpoints yet. */}
      {section === 'users' && (
        <Card title="User Management">
          <Empty />
        </Card>
      )}
      {section === 'measures' && <MeasureManagement budgets={budgets} />}

      <Card title="Tickets">
        <Empty />
      </Card>
    </div>
  );
}
