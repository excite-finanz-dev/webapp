import { useEffect, useState } from 'react';
import { getJson, writeJson } from '../api';

const projectId = 'demo-project';
const budgetsUrl = `/api/projects/${projectId}/budgets`;

const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

function toInput(cents) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function toCents(value) {
  const amount = value.trim();
  if (!/^\d{1,10}(?:[,.]\d{1,2})?$/.test(amount)) {
    throw new Error('Bitte gib einen Betrag zwischen 0 und 9.999.999.999,99 € mit höchstens zwei Nachkommastellen ein.');
  }
  const [whole, cents = ''] = amount.split(/[,.]/);
  return Number(whole) * 100 + Number(cents.padEnd(2, '0'));
}

function PlanEditor({ year, onSaving }) {
  const endpoint = `${budgetsUrl}/${year}`;
  const categoriesUrl = `${budgetsUrl}/categories`;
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

export default function Planning() {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [yearInput, setYearInput] = useState(String(currentYear));
  const [saving, setSaving] = useState(false);

  function selectYear(event) {
    event.preventDefault();
    setYear(Number(yearInput));
  }

  return (
    <div className="page page--narrow">
      <h1>Sollkostenplanung</h1>

      <section className="card">
        <div className="card__head">
          <h2 className="card__title">Jahresplan {year}</h2>
          <form className="fields" onSubmit={selectYear}>
            <label htmlFor="year">Haushaltsjahr</label>
            <input id="year" type="number" min={2000} max={2100} required value={yearInput}
              disabled={saving} onChange={(event) => setYearInput(event.target.value)} />
            <button type="submit" disabled={saving}>Anzeigen</button>
          </form>
        </div>
        {/* key={year} remounts the editor, which reloads the data for the new year */}
        <PlanEditor key={year} year={year} onSaving={setSaving} />
      </section>
    </div>
  );
}
