import { useState } from 'react';
import Header from './components/Header';
import Dashboard from './pages/Dashboard';
import Planning from './pages/Planning';

// To add a page: create it in src/pages/, import it here, add it to PAGES.
const PAGES = {
  dashboard: { label: 'Dashboard', component: Dashboard },
  planning: { label: 'Sollkosten', component: Planning },
};

export default function App() {
  const [page, setPage] = useState('dashboard');
  const Page = PAGES[page].component;

  return (
    <>
      <Header pages={PAGES} current={page} onSelect={setPage} />
      <main className="main">
        <Page />
      </main>
    </>
  );
}
