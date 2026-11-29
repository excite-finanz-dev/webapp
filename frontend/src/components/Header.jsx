export default function Header({ pages, current, onSelect }) {
  return (
    <header className="header">
      <div className="header__title">exicte-finace-dev</div>
      <nav className="header__nav">
        {Object.entries(pages).map(([id, { label }]) => (
          <button
            key={id}
            className={id === current ? 'is-active' : ''}
            onClick={() => onSelect(id)}
          >
            {label}
          </button>
        ))}
      </nav>
    </header>
  );
}
