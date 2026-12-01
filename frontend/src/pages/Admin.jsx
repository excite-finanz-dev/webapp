import { Card, Empty } from '../components/Card';

// Admin skeleton. The tickets box and both buttons have no functionality yet.
export default function Admin() {
  return (
    <div className="page">
      <h1>Admin</h1>

      <div className="actions">
        <button type="button" className="btn">User Management</button>
        <button type="button" className="btn">Measure Management</button>
      </div>

      <Card title="Tickets">
        <Empty />
      </Card>
    </div>
  );
}
