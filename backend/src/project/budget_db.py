import os
import sqlite3
from collections.abc import Iterator, Mapping
from contextlib import closing, contextmanager
from pathlib import Path

if __package__:
    from .budget_migrations import LEGACY_PROJECT_ID, archive_legacy_project
    from .project_config import PRIVATE_DIRECTORY, ProjectConfig
else:
    from budget_migrations import LEGACY_PROJECT_ID, archive_legacy_project
    from project_config import PRIVATE_DIRECTORY, ProjectConfig


def table_exists(db: sqlite3.Connection, name: str) -> bool:
    return db.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (name,)
    ).fetchone() is not None


def initialize_project_schema(db: sqlite3.Connection) -> None:
    db.execute("""
        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL
        )
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS project_budget_nodes (
            id TEXT PRIMARY KEY NOT NULL,
            project_id TEXT NOT NULL REFERENCES projects (id),
            parent_id TEXT,
            name TEXT NOT NULL,
            UNIQUE (project_id, id),
            FOREIGN KEY (project_id, parent_id) REFERENCES project_budget_nodes (project_id, id),
            CHECK ((parent_id IS NULL) = (id = project_id)),
            CHECK (parent_id IS NULL OR parent_id <> id)
        )
    """)
    db.execute("""
        CREATE INDEX IF NOT EXISTS project_budget_nodes_by_parent
        ON project_budget_nodes (project_id, parent_id)
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS project_budget_categories (
            budget_id TEXT NOT NULL REFERENCES project_budget_nodes (id),
            id TEXT NOT NULL,
            name TEXT NOT NULL,
            PRIMARY KEY (budget_id, id)
        )
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS project_budget_plans (
            budget_id TEXT NOT NULL,
            year INTEGER NOT NULL,
            category_id TEXT NOT NULL,
            cents INTEGER NOT NULL CHECK (typeof(cents) = 'integer' AND cents > 0),
            PRIMARY KEY (budget_id, year, category_id),
            FOREIGN KEY (budget_id, category_id) REFERENCES project_budget_categories (budget_id, id)
        )
    """)


def insert_budget_node(
    db: sqlite3.Connection, project_id: str, budget_id: str, parent_id: str | None, name: str,
) -> None:
    db.execute("""
        INSERT INTO project_budget_nodes (id, project_id, parent_id, name) VALUES (?, ?, ?, ?)
    """, (budget_id, project_id, parent_id, name))


def insert_budget_categories(
    db: sqlite3.Connection, budget_id: str, categories: Mapping[str, str],
) -> None:
    db.executemany("""
        INSERT INTO project_budget_categories (budget_id, id, name) VALUES (?, ?, ?)
    """, [(budget_id, category_id, name) for category_id, name in categories.items()])


def initialize_project_hierarchy(db: sqlite3.Connection, project: ProjectConfig) -> None:
    root = project.root
    db.execute("INSERT INTO projects (id, name) VALUES (?, ?)", (root.id, root.name))
    parent_ids = {budget.parent_id for budget in project.budgets}
    for budget in project.budgets:
        insert_budget_node(db, root.id, budget.id, budget.parent_id, budget.name)
        if budget.id not in parent_ids:
            insert_budget_categories(db, budget.id, project.categories)
    db.executemany("""
        INSERT INTO project_budget_plans (budget_id, year, category_id, cents) VALUES (?, ?, ?, ?)
    """, project.initial_plans)


def stored_project_roots(db: sqlite3.Connection, project_id: str) -> set[str]:
    if not table_exists(db, "project_budget_nodes"):
        return set()
    return {budget_id for budget_id, in db.execute(
        "SELECT id FROM project_budget_nodes WHERE id IN (?, ?)", (project_id, LEGACY_PROJECT_ID),
    )}


@contextmanager
def budget_db(project: ProjectConfig, *, write: bool = False) -> Iterator[sqlite3.Connection]:
    project_id = project.root.id
    module_path = Path(__file__).resolve()
    path_override = os.environ.get("BUDGET_DB_PATH")
    if path_override:
        db_path = Path(path_override)
    else:
        db_path = PRIVATE_DIRECTORY / "budgets.sqlite3"
        if not db_path.exists():
            for previous_path in (module_path.parents[2] / "budgets.sqlite3", module_path.with_name("budgets.sqlite3")):
                if previous_path.is_file():
                    db_path = previous_path
                    break
        db_path.parent.mkdir(exist_ok=True)

    with closing(sqlite3.connect(db_path)) as db, db:
        db.execute("PRAGMA foreign_keys = ON")
        needs_update = stored_project_roots(db, project_id) != {project_id}
        db.execute("BEGIN IMMEDIATE" if write or needs_update else "BEGIN")
        if needs_update:
            roots = stored_project_roots(db, project_id)
            if project_id not in roots:
                initialize_project_schema(db)
                initialize_project_hierarchy(db, project)
            if LEGACY_PROJECT_ID in roots and LEGACY_PROJECT_ID != project_id:
                archive_legacy_project(db)
        yield db
