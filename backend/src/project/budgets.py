import sqlite3
from collections import defaultdict
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from fastapi import Path as ApiPath
from pydantic import BaseModel, ConfigDict, Field, RootModel, StringConstraints, ValidationError

if __package__:
    from .budget import Budget
    from .budget_db import budget_db, insert_budget_categories, insert_budget_node
    from .project_config import BudgetLevel, ProjectConfig, load_project_config
    from .user_class import Role
else:
    from budget import Budget
    from budget_db import budget_db, insert_budget_categories, insert_budget_node
    from project_config import BudgetLevel, ProjectConfig, load_project_config
    from user_class import Role

router = APIRouter(prefix="/api/projects/{project_id}/budgets", tags=["Project budgets"])

BudgetYear = Annotated[int, ApiPath(ge=2000, le=2100)]
Cents = Annotated[int, Field(strict=True, ge=0, le=999_999_999_999)]
DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


def get_project_config(project_id: str) -> ProjectConfig:
    try:
        project = load_project_config()
    except (OSError, ValidationError) as exc:
        raise HTTPException(status_code=503, detail="Die lokale Projektkonfiguration ist nicht verfügbar.") from exc
    if project.root.id != project_id:
        raise HTTPException(status_code=404, detail="Projekt nicht gefunden.")
    return project


ActiveProject = Annotated[ProjectConfig, Depends(get_project_config)]


class PlannedCosts(RootModel[dict[str, Cents]]):
    """Annual planned amounts in cents by cost category ID."""


class CategoryName(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: DisplayName


class NewBudget(CategoryName):
    parent_id: str | None = None


class BudgetNode(BaseModel):
    id: str
    parent_id: str | None
    name: str


class BudgetOverview(BudgetNode):
    is_leaf: bool
    planned_total_cents: int


class ConfiguredBudgetOverview(BudgetOverview):
    level: BudgetLevel
    responsible_role: Role | None
    action_line_ids: tuple[str, ...]


class CostCategory(BaseModel):
    id: str
    name: str


class AnnualPlan(BaseModel):
    project_id: str
    year: int
    categories: list[CostCategory]
    planned_cents: PlannedCosts
    planned_total_cents: int


def require_node(db: sqlite3.Connection, project_id: str, node_id: str) -> str:
    row = db.execute(
        "SELECT name FROM project_budget_nodes WHERE project_id = ? AND id = ?", (project_id, node_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Budget nicht gefunden.")
    return row[0]


def has_children(db: sqlite3.Connection, project_id: str, node_id: str) -> bool:
    return db.execute("""
        SELECT 1 FROM project_budget_nodes WHERE project_id = ? AND parent_id = ? LIMIT 1
    """, (project_id, node_id)).fetchone() is not None


def require_leaf(db: sqlite3.Connection, project_id: str, node_id: str) -> str:
    name = require_node(db, project_id, node_id)
    if has_children(db, project_id, node_id):
        raise HTTPException(status_code=409, detail="Dieses Budget fasst die Sollkosten seiner Unterbudgets zusammen.")
    return name


@router.get("/tree/{year}")
def get_tree(year: BudgetYear, project: ActiveProject) -> list[BudgetOverview | ConfiguredBudgetOverview]:
    project_id = project.root.id
    with budget_db(project) as db:
        rows = db.execute("""
            SELECT node.id, node.parent_id, node.name, COALESCE(SUM(plan.cents), 0)
            FROM project_budget_nodes AS node
            LEFT JOIN project_budget_plans AS plan ON plan.budget_id = node.id AND plan.year = ?
            WHERE node.project_id = ?
            GROUP BY node.id
            ORDER BY node.rowid
        """, (year, project_id)).fetchall()

    configured_nodes = {budget.id: budget for budget in project.budgets}
    children = defaultdict(list)
    nodes = {}
    for node_id, parent_id, name, cents in rows:
        children[parent_id].append(node_id)
        node = BudgetOverview(
            id=node_id, parent_id=parent_id, name=name, is_leaf=True, planned_total_cents=cents,
        )
        reference = configured_nodes.get(node_id)
        if reference:
            node = ConfiguredBudgetOverview(
                **node.model_dump(),
                level=reference.level,
                responsible_role=reference.responsible_role,
                action_line_ids=reference.action_line_ids,
            )
        nodes[node_id] = node

    # Visit parents before their children, then roll up each subtotal once.
    ordered = []
    pending = [project_id]
    while pending:
        node_id = pending.pop()
        ordered.append(nodes[node_id])
        pending.extend(reversed(children[node_id]))
    for node in reversed(ordered):
        node.is_leaf = not children[node.id]
        if node.parent_id is not None:
            nodes[node.parent_id].planned_total_cents += node.planned_total_cents
    return ordered


@router.post("/nodes", status_code=201)
def create_node(data: NewBudget, project: ActiveProject) -> BudgetNode:
    project_id = project.root.id
    parent_id = project_id if data.parent_id is None else data.parent_id
    with budget_db(project, write=True) as db:
        parent_name = require_node(db, project_id, parent_id)
        is_leaf = not has_children(db, project_id, parent_id)
        parent_categories = None
        if is_leaf:
            if db.execute(
                "SELECT 1 FROM project_budget_plans WHERE budget_id = ? LIMIT 1", (parent_id,),
            ).fetchone():
                raise HTTPException(status_code=409, detail="Ein Budget mit gespeicherten Sollkosten kann keine Unterbudgets haben.")
            parent_categories = dict(db.execute("""
                SELECT id, name FROM project_budget_categories WHERE budget_id = ? ORDER BY rowid
            """, (parent_id,)))
        parent = Budget(
            parent_name, budget_id=parent_id, categories=parent_categories, standard_categories=project.categories,
        )
        child = Budget(data.name, standard_categories=project.categories)
        try:
            parent.add_child(child)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail="Ein Budget mit angepassten Kostenarten kann keine Unterbudgets haben.") from exc

        if is_leaf:
            db.execute("DELETE FROM project_budget_categories WHERE budget_id = ?", (parent.id,))
        insert_budget_node(db, project_id, child.id, parent.id, child.name)
        insert_budget_categories(db, child.id, child.categories)
    return BudgetNode(id=child.id, parent_id=parent.id, name=child.name)


def read_plan(db: sqlite3.Connection, project_id: str, node_id: str, year: int) -> AnnualPlan:
    name = require_leaf(db, project_id, node_id)
    rows = db.execute("""
        SELECT category.id, category.name, COALESCE(plan.cents, 0)
        FROM project_budget_categories AS category
        LEFT JOIN project_budget_plans AS plan
            ON plan.budget_id = category.budget_id AND plan.category_id = category.id AND plan.year = ?
        WHERE category.budget_id = ?
        ORDER BY category.rowid
    """, (year, node_id)).fetchall()
    budget = Budget(
        name,
        budget_id=node_id,
        categories={category_id: name for category_id, name, _ in rows},
    )
    budget.set_plan(year, {category_id: cents for category_id, _, cents in rows})
    return AnnualPlan(
        project_id=project_id,
        year=year,
        categories=[
            CostCategory(id=category_id, name=name) for category_id, name in budget.categories.items()
        ],
        planned_cents=PlannedCosts(budget.planned_costs(year)),
        planned_total_cents=budget.planned_total_cents(year),
    )


@router.post("/nodes/{node_id}/categories", status_code=201)
def create_node_category(node_id: str, data: CategoryName, project: ActiveProject) -> CostCategory:
    category = CostCategory(id=uuid4().hex, name=data.name)
    with budget_db(project, write=True) as db:
        require_leaf(db, project.root.id, node_id)
        insert_budget_categories(db, node_id, {category.id: category.name})
    return category


@router.patch("/nodes/{node_id}/categories/{category_id}")
def rename_node_category(node_id: str, category_id: str, data: CategoryName, project: ActiveProject) -> CostCategory:
    with budget_db(project, write=True) as db:
        require_leaf(db, project.root.id, node_id)
        updated = db.execute("""
            UPDATE project_budget_categories SET name = ? WHERE budget_id = ? AND id = ?
        """, (data.name, node_id, category_id))
        if updated.rowcount == 0:
            raise HTTPException(status_code=404, detail="Kostenart nicht gefunden.")
    return CostCategory(id=category_id, name=data.name)


@router.get("/nodes/{node_id}/plans/{year}")
def get_node_plan(node_id: str, year: BudgetYear, project: ActiveProject) -> AnnualPlan:
    with budget_db(project) as db:
        return read_plan(db, project.root.id, node_id, year)


@router.put("/nodes/{node_id}/plans/{year}")
def save_node_plan(node_id: str, year: BudgetYear, planned_cents: PlannedCosts, project: ActiveProject) -> AnnualPlan:
    amounts = planned_cents.root
    with budget_db(project, write=True) as db:
        require_leaf(db, project.root.id, node_id)
        category_ids = {category_id for category_id, in db.execute(
            "SELECT id FROM project_budget_categories WHERE budget_id = ?", (node_id,),
        )}
        unknown = amounts.keys() - category_ids
        if unknown:
            raise HTTPException(status_code=422, detail={
                "message": "Unbekannte Kostenarten.",
                "category_ids": sorted(unknown),
            })

        db.execute("DELETE FROM project_budget_plans WHERE budget_id = ? AND year = ?", (node_id, year))
        db.executemany(
            "INSERT INTO project_budget_plans (budget_id, year, category_id, cents) VALUES (?, ?, ?, ?)",
            [(node_id, year, category_id, cents) for category_id, cents in amounts.items() if cents],
        )
        return read_plan(db, project.root.id, node_id, year)
