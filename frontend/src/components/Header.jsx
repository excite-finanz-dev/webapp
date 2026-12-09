export default function Header({ pages, current, onSelect }) {
  return (
    <header className="header">
      <div className="header__title">excite-finance-dev</div>
      <nav className="header__nav">
        {Object.entries(pages).filter(([, page]) => !page.hideInNav).map(([id, { label }]) => (
          <button
            key={id}
            className={id === current ? 'is-active' : ''}
            onClick={() => onSelect(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <button
        type="button"
        className={current === 'admin' ? 'header__user is-active' : 'header__user'}
        aria-label="Admin"
        title="Admin"
        onClick={() => onSelect('admin')}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      </button>
    </header>
  );
}
