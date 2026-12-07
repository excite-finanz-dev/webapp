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

// Error message with a retry button, shown when the backend cannot be reached.
export function LoadError({ message, onRetry, label = 'Retry' }) {
  return (
    <div className="feedback">
      <p role="alert" className="msg msg--error">{message}</p>
      <button type="button" onClick={onRetry}>{label}</button>
    </div>
  );
}
