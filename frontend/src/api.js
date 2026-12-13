import { useEffect, useState } from 'react';

// Everything for talking to the backend: URLs, fetch helpers, cents <-> text, the budget tree hook.
// Requests to /api/... are proxied to the backend (see vite.config.js).

// The project ID is the ID of the first budget in backend/private/project.json.
export const PROJECT_ID = 'demo-project';
export const budgetsUrl = `/api/projects/${PROJECT_ID}/budgets`;

// ---------- fetch ----------

// The backend answers errors with { detail: "..." } or { detail: { message: "..." } }.
async function errorMessage(response) {
  try {
    const { detail } = await response.json();
    if (typeof detail === 'string') return detail;
    if (typeof detail?.message === 'string') return detail.message;
  } catch {
    // The body was not JSON, e.g. because the backend is not running.
  }
  return 'Die Anfrage ist fehlgeschlagen. Bitte versuche es erneut.';
}

export async function getJson(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Der Server ist nicht erreichbar.');
  }
  if (!response.ok) throw new Error(await errorMessage(response));
  return response.json();
}

export function writeJson(url, method, data) {
  return getJson(url, {
    method, // 'PUT' | 'POST' | 'PATCH'
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

// ---------- money (the backend works with integer cents) ----------

export const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function toInput(cents) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export function toCents(value) {
  const amount = value.trim();
  if (!/^\d{1,10}(?:[,.]\d{1,2})?$/.test(amount)) {
    throw new Error('Bitte gib einen Betrag zwischen 0 und 9.999.999.999,99 € mit höchstens zwei Nachkommastellen ein.');
  }
  const [whole, cents = ''] = amount.split(/[,.]/);
  return Number(whole) * 100 + Number(cents.padEnd(2, '0'));
}

// ---------- labels for values from the backend ----------

export const LEVELS = {
  project: 'Project',
  measure: 'Measure',
  action_line: 'Action line',
  work_package: 'Work package',
};

export const ROLES = {
  admin: 'Admin',
  board_of_directors: 'Board of directors',
  measure_leads: 'Measure lead',
  action_line_teams: 'Action line team',
  project_employees: 'Project employee',
};

// ---------- budget tree ----------

// GET /tree/{year}: a flat list, parents before children. Each entry has
// id, parent_id, name, is_leaf, planned_total_cents and (only for budgets from
// project.json) level, responsible_role.
// Returns { tree, structure, error, reload }.
// `tree` is undefined while loading and when the year changes (its totals belong to that year).
// `structure` is the last loaded tree of any year, for places that only need names and hierarchy.
export function useTree(year) {
  const [loaded, setLoaded] = useState(); // { year, tree }
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    getJson(`${budgetsUrl}/tree/${year}`, { signal: controller.signal })
      .then((tree) => { if (!controller.signal.aborted) setLoaded({ year, tree }); })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [year, attempt]);

  return {
    tree: loaded?.year === year ? loaded.tree : undefined,
    structure: loaded?.tree,
    error,
    reload: () => setAttempt((count) => count + 1),
  };
}

// A budget and everything below it, still in tree order (relies on parents coming before children).
export function subtreeOf(tree, id) {
  const ids = new Set([id]);
  return tree.filter((node) => {
    if (ids.has(node.parent_id)) ids.add(node.id);
    return ids.has(node.id);
  });
}

// Adds `depth` (0 = project) and `path` (names below the project, e.g. ['Measure 1', 'Work package 1']).
export function withPaths(tree) {
  const byId = {};
  return tree.map((node) => {
    const parent = byId[node.parent_id];
    const result = {
      ...node,
      depth: parent ? parent.depth + 1 : 0,
      path: parent ? [...parent.path, node.name] : [],
    };
    byId[node.id] = result;
    return result;
  });
}
