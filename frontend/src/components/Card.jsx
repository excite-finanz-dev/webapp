export function Empty() {
  return <div className="empty">Not imported yet</div>;
}

export function Card({ title, children }) {
  return (
    <section className="card">
      <h2 className="card__title">{title}</h2>
      {children}
    </section>
  );
}
