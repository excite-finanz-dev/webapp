import json
import sqlite3


LEGACY_PROJECT_ID = "demo-project"


def archive_legacy_project(db: sqlite3.Connection) -> None:
    project_nodes = "SELECT id FROM project_budget_nodes WHERE project_id = ?"
    project_tables = (
        ("projects", "id = ?"),
        ("project_budget_nodes", "project_id = ?"),
        ("project_budget_categories", f"budget_id IN ({project_nodes})"),
        ("project_budget_plans", f"budget_id IN ({project_nodes})"),
    )
    snapshot = {}
    for table, condition in project_tables:
        rows = db.execute(f"SELECT * FROM {table} WHERE {condition}", (LEGACY_PROJECT_ID,))
        columns = [column[0] for column in rows.description]
        snapshot[table] = [dict(zip(columns, row)) for row in rows]

    db.execute("""
        CREATE TABLE IF NOT EXISTS archived_budget_projects (
            project_id TEXT PRIMARY KEY NOT NULL,
            snapshot TEXT NOT NULL
        )
    """)
    db.execute(
        "INSERT INTO archived_budget_projects (project_id, snapshot) VALUES (?, ?)",
        (LEGACY_PROJECT_ID, json.dumps(snapshot, ensure_ascii=False)),
    )
    for table, condition in reversed(project_tables):
        db.execute(f"DELETE FROM {table} WHERE {condition}", (LEGACY_PROJECT_ID,))
