import { useState } from 'react';
import Header from './components/Header';
import Dashboard from './pages/Dashboard';
import Planning from './pages/Planning';
import Kontoauszug from './pages/Kontoauszug';
import Admin from './pages/Admin';

// To add a page: create it in src/pages/, import it here, add it to PAGES.
// hideInNav: the page gets no tab (Admin is opened with the user icon in the header).
const PAGES = {
  dashboard: { label: 'Dashboard', component: Dashboard },
  planning: { label: 'Sollkosten', component: Planning },
  statement: { label: 'Kontoauszug', component: Kontoauszug },
  admin: { label: 'Admin', component: Admin, hideInNav: true },
};

export default function App() {
  const [page, setPage] = useState('dashboard');
  // A page is unmounted when you leave it, so data that must survive switching pages lives here.
  const [statement, setStatement] = useState(null);
  const Page = PAGES[page].component;

  return (
    <>
      <Header pages={PAGES} current={page} onSelect={setPage} />
      <main className="main">
        <Page statement={statement} setStatement={setStatement} />
      </main>
    </>
  );
}
