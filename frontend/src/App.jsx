import { useEffect, useState } from 'react';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import Planning from './pages/Planning';
import Kontoauszug from './pages/Kontoauszug';
import Admin from './pages/Admin';
import { useTree } from './api';

// To add a page: create it in src/pages/, import it here, add it to PAGES.
// icon: name of an icon in components/Sidebar.jsx.
// hideInNav: the page gets no entry in the sidebar (Admin is opened with the user icon in the header).
const PAGES = {
  dashboard: { label: 'Dashboard', icon: 'dashboard', component: Dashboard },
  planning: { label: 'Sollkosten', icon: 'planning', component: Planning },
  statement: { label: 'Kontoauszug', icon: 'statement', component: Kontoauszug },
  admin: { label: 'Admin', component: Admin, hideInNav: true },
};

// useState that remembers its value in the browser. A saved value is only used if isValid says so.
// (localStorage can be blocked, then the app simply starts with the initial value.)
function usePersistentState(key, initial, isValid) {
  const [value, setValue] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return isValid(saved) ? saved : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // not saved, nothing else to do
    }
  }, [key, value]);
  return [value, setValue];
}

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [year, setYear] = usePersistentState('year', new Date().getFullYear(),
    (value) => Number.isInteger(value) && value >= 2000 && value <= 2100);
  const [collapsed, setCollapsed] = usePersistentState('sidebarCollapsed', false,
    (value) => typeof value === 'boolean');
  // Budget chosen in the sidebar tree. null = all budgets.
  const [selectedId, setSelectedId] = useState(null);
  // A page is unmounted when you leave it, so data that must survive switching pages lives here.
  const [statement, setStatement] = useState(null);
  // Budget tree of the selected year, shared by the sidebar and the pages.
  const budgets = useTree(year);

  // Work packages (leaves) are planned in Sollkosten, everything above is summed up on the Dashboard.
  function openBudget(node) {
    const isProject = node.parent_id === null;
    setSelectedId(isProject ? null : node.id);
    setPage(node.is_leaf && !isProject ? 'planning' : 'dashboard');
  }

  const Page = PAGES[page].component;

  return (
    <>
      <Header current={page} onSelect={setPage} />
      <div className="layout">
        <Sidebar
          pages={PAGES} current={page} onNavigate={setPage}
          year={year} onYearChange={setYear}
          budgets={budgets} selectedId={selectedId} onOpenBudget={openBudget}
          collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)}
        />
        <main className="main">
          <Page
            year={year} budgets={budgets} selectedId={selectedId} onSelectBudget={setSelectedId}
            statement={statement} setStatement={setStatement}
          />
        </main>
      </div>
    </>
  );
}
