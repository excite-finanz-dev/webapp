import { useEffect, useState } from 'react';
import { LoadError } from '../components/Card';
import { budgetsUrl, euros, getJson, subtreeOf, toCents, toInput, withPaths, writeJson } from '../api';

// Editor for the annual plan of ONE leaf budget (budgets with children only sum up their children).
function PlanEditor({ nodeId, year, onSaving }) {
  const nodeUrl = `${budgetsUrl}/nodes/${nodeId}`;
  const endpoint = `${nodeUrl}/plans/${year}`;
  const categoriesUrl = `${nodeUrl}/categories`;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [plan, setPlan] = useState();
  const [draft, setDraft] = useState({});
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  function applySavedPlan(data) {
    setPlan(data);
    setDraft(Object.fromEntries(Object.entries(data.planned_cents).map(([id, cents]) => [id, toInput(cents)])));
  }

  useEffect(() => {
    const controller = new AbortController();
    getJson(endpoint, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) applySavedPlan(data); })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [endpoint, attempt]);

  async function save(action, success) {
    if (saving) return;
    setSaving(true);
    onSaving(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(success);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Das Speichern ist fehlgeschlagen.');
    } finally {
      setSaving(false);
      onSaving(false);
    }
  }

  function submitPlan(event) {
    event.preventDefault();
    void save(async () => {
      const costs = Object.fromEntries(Object.entries(draft).map(([id, value]) => [id, toCents(value)]));
      applySavedPlan(await writeJson(endpoint, 'PUT', costs));
    }, 'Sollkosten gespeichert.');
  }

  function addCategory(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = new FormData(form).get('name');
    void save(async () => {
      const category = await writeJson(categoriesUrl, 'POST', { name });
      setPlan((previous) => previous && { ...previous, categories: [...previous.categories, category] });
      setDraft((previous) => ({ ...previous, [category.id]: toInput(0) }));
      form.reset();
    }, 'Kostenart hinzugefügt.');
  }

  function renameCategory(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const id = String(fields.get('category'));
    if (!id) return;
    void save(async () => {
      const category = await writeJson(`${categoriesUrl}/${id}`, 'PATCH', { name: fields.get('name') });
      setPlan((previous) => previous && {
        ...previous,
        categories: previous.categories.map((item) => (item.id === id ? category : item)),
      });
      form.reset();
    }, 'Kostenart umbenannt.');
  }

  if (!plan) {
    return loadError ? (
      <div className="feedback">
        <p role="alert">Die Sollkosten konnten nicht geladen werden.</p>
        <button type="button" onClick={() => { setLoadError(false); setAttempt(attempt + 1); }}>
          Erneut laden
        </button>
      </div>
    ) : <p role="status">Sollkosten werden geladen …</p>;
  }

  return (
    <div>
      <form onSubmit={submitPlan}>
        <table>
          <thead>
            <tr><th scope="col">Kostenart</th><th scope="col">Sollbetrag (EUR)</th></tr>
          </thead>
          <tbody>
            {plan.categories.map(({ id, name }) => (
              <tr key={id}>
                <th scope="row"><label htmlFor={`cost-${id}`}>{name}</label></th>
                <td>
                  <input id={`cost-${id}`} value={draft[id]} inputMode="decimal" required disabled={saving}
                    onChange={(event) => setDraft({ ...draft, [id]: event.target.value })} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row">Gespeichertes Soll</th><td>{euros.format(plan.planned_total_cents / 100)}</td></tr>
          </tfoot>
        </table>
        <div className="fields">
          <button type="submit" disabled={saving}>Sollkosten speichern</button>
        </div>
      </form>
      <details>
        <summary>Kostenarten verwalten</summary>
        <form className="fields" onSubmit={addCategory}>
          <label htmlFor="new-category">Neue Kostenart</label>
          <input id="new-category" name="name" maxLength={120} required disabled={saving} />
          <button type="submit" disabled={saving}>Hinzufügen</button>
        </form>
        {plan.categories.length > 0 && (
          <form className="fields" onSubmit={renameCategory}>
            <label htmlFor="rename-category">Kostenart</label>
            <select id="rename-category" name="category" required disabled={saving} defaultValue="">
              <option value="" disabled>Auswählen</option>
              {plan.categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
            <label htmlFor="category-name">Neuer Name</label>
            <input id="category-name" name="name" maxLength={120} required disabled={saving} />
            <button type="submit" disabled={saving}>Umbenennen</button>
          </form>
        )}
      </details>
      {error && <p role="alert" className="msg msg--error">{error}</p>}
      {notice && <p role="status" className="msg msg--ok">{notice}</p>}
    </div>
  );
}

// year, budgets, selectedId and onSelectBudget come from the sidebar (see App.jsx).
export default function Planning({ year, budgets, selectedId, onSelectBudget }) {
  const [saving, setSaving] = useState(false);
  const { tree, error, reload } = budgets;

  // Only leaf budgets can be planned. If a budget with sub-budgets is selected in the sidebar,
  // its first work package is shown. Without a selection the first leaf is shown.
  const nodes = tree ? withPaths(tree) : [];
  const leaves = nodes.filter((node) => node.is_leaf);
  const leavesBelow = selectedId ? subtreeOf(nodes, selectedId).filter((node) => node.is_leaf) : [];
  const selected = leaves.find((node) => node.id === selectedId) ?? leavesBelow[0] ?? leaves[0];

  return (
    <div className="page page--narrow">
      <div className="page__head">
        <h1>Sollkostenplanung</h1>
      </div>

      {error && <LoadError message={error} onRetry={reload} label="Erneut laden" />}
      {!tree && !error && <p role="status">Budgets werden geladen …</p>}
      {selected && (
        <section className="card">
          <div className="card__head">
            <h2 className="card__title">Jahresplan {year}</h2>
            <div className="fields">
              <label htmlFor="budget">Budget</label>
              <select id="budget" value={selected.id} disabled={saving}
                onChange={(event) => onSelectBudget(event.target.value)}>
                {leaves.map((node) => (
                  <option key={node.id} value={node.id}>{node.path.join(' › ') || node.name}</option>
                ))}
              </select>
            </div>
          </div>
          {/* The key remounts the editor, which reloads the data for another budget or year */}
          <PlanEditor key={`${selected.id}-${year}`} nodeId={selected.id} year={year} onSaving={setSaving} />
        </section>
      )}
    </div>
  );
}
