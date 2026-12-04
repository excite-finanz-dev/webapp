import json
import os
import sqlite3
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi import HTTPException

from backend.src.project import budgets
from backend.src.project.budget_db import initialize_project_schema
from backend.src.project.project_config import ProjectConfig


PLAN_YEAR = 2026
PROJECT_ID = "test-program"


class BudgetPlanningTests(unittest.TestCase):
    def setUp(self):
        directory = Path(self.enterContext(TemporaryDirectory()))
        self.path = directory / "budgets.sqlite3"
        self.config_path = directory / "project.json"
        self.enterContext(patch.dict(os.environ, {
            "BUDGET_DB_PATH": str(self.path),
            "BUDGET_PROJECT_CONFIG": str(self.config_path),
        }))
        self.project = ProjectConfig.model_validate({
            "categories": {"travel": "Reisekosten", "supplies": "Sachmittel"},
            "budgets": [
                {"id": PROJECT_ID, "parent_id": None, "name": "Testprogramm", "level": "project"},
                {"id": "test-measure", "parent_id": PROJECT_ID, "name": "Förderlinie", "level": "measure"},
                {"id": "line-A", "parent_id": "test-measure", "name": "Linie A", "level": "action_line"},
                {"id": "line-B", "parent_id": "test-measure", "name": "Linie B", "level": "action_line"},
                {
                    "id": "shared-budget",
                    "parent_id": "test-measure",
                    "name": "Gemeinsames Budget",
                    "level": "work_package",
                    "action_line_ids": ["line-A", "line-B"],
                },
            ],
        })

    def tree(self, year=PLAN_YEAR):
        return {node.id: node for node in budgets.get_tree(year, self.project)}

    def test_request_loads_only_the_separately_configured_project(self):
        with self.assertRaises(HTTPException) as error:
            budgets.get_project_config(PROJECT_ID)
        self.assertEqual(error.exception.status_code, 503)
        self.assertFalse(self.path.exists())

        self.config_path.write_text(self.project.model_dump_json(), encoding="utf-8")
        self.assertEqual(budgets.get_project_config(PROJECT_ID), self.project)
        with self.assertRaises(HTTPException) as error:
            budgets.get_project_config("some-other-project")
        self.assertEqual(error.exception.status_code, 404)

    def test_creation_and_leaf_costs_persist_and_roll_up_by_year(self):
        parent = budgets.create_node(budgets.NewBudget(name="Förderlinie"), self.project)
        child = budgets.create_node(budgets.NewBudget(name="Teilprojekt", parent_id=parent.id), self.project)
        category = budgets.create_node_category(child.id, budgets.CategoryName(name="Zuschüsse"), self.project)
        budgets.save_node_plan(child.id, PLAN_YEAR, budgets.PlannedCosts({category.id: 900}), self.project)

        nodes = self.tree()
        self.assertEqual(nodes[child.id].parent_id, parent.id)
        self.assertEqual(nodes[parent.id].parent_id, PROJECT_ID)
        self.assertFalse(nodes[parent.id].is_leaf)
        self.assertEqual(nodes[parent.id].planned_total_cents, 900)
        self.assertEqual(nodes[PROJECT_ID].planned_total_cents, 900)
        self.assertEqual(self.tree(PLAN_YEAR + 1)[PROJECT_ID].planned_total_cents, 0)
        plan = budgets.get_node_plan(child.id, PLAN_YEAR, self.project)
        self.assertEqual(plan.planned_cents.root[category.id], 900)

        with self.assertRaises(HTTPException) as error:
            budgets.create_node(budgets.NewBudget(name="Unzulässig", parent_id=child.id), self.project)
        self.assertEqual(error.exception.status_code, 409)
        self.assertTrue(self.tree()[child.id].is_leaf)

    def test_initial_plans_are_inserted_once(self):
        self.project = self.project.model_copy(update={"initial_plans": (("shared-budget", PLAN_YEAR, "travel", 600),)})
        plan = budgets.get_node_plan("shared-budget", PLAN_YEAR, self.project)
        self.assertEqual(plan.planned_total_cents, 600)
        self.assertEqual({category.id: category.name for category in plan.categories}, self.project.categories)
        budgets.save_node_plan("shared-budget", PLAN_YEAR, budgets.PlannedCosts({"travel": 775}), self.project)
        self.assertEqual(self.tree()[PROJECT_ID].planned_total_cents, 775)

    def test_legacy_project_is_archived_without_changing_existing_plans(self):
        budgets.save_node_plan("shared-budget", PLAN_YEAR, budgets.PlannedCosts({"travel": 850}), self.project)
        with closing(sqlite3.connect(self.path)) as db, db:
            initialize_project_schema(db)
            db.execute("INSERT INTO projects VALUES ('demo-project', 'Alter Verbund')")
            db.executemany("INSERT INTO project_budget_nodes VALUES (?, 'demo-project', ?, ?)", [
                ("demo-project", None, "Alter Verbund"),
                ("old-child", "demo-project", "Teilprojekt"),
            ])
            db.execute("INSERT INTO project_budget_categories VALUES ('old-child', 'other', 'Sachmittel')")
            db.execute("INSERT INTO project_budget_plans VALUES ('old-child', ?, 'other', 750)", (PLAN_YEAR,))

        self.assertEqual(self.tree()[PROJECT_ID].planned_total_cents, 850)
        self.assertEqual(budgets.get_node_plan("shared-budget", PLAN_YEAR, self.project).planned_cents.root["travel"], 850)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute("SELECT id FROM projects").fetchall(), [(PROJECT_ID,)])
            archived_id, snapshot = db.execute("SELECT project_id, snapshot FROM archived_budget_projects").fetchone()
            self.assertEqual(archived_id, "demo-project")
            self.assertEqual(json.loads(snapshot)["project_budget_plans"][0]["cents"], 750)
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
        with self.assertRaises(HTTPException) as error:
            budgets.get_node_plan("old-child", PLAN_YEAR, self.project)
        self.assertEqual(error.exception.status_code, 404)

    def test_shared_budget_rolls_up_once(self):
        plan = budgets.save_node_plan("shared-budget", PLAN_YEAR, budgets.PlannedCosts({"travel": 775}), self.project)
        self.assertEqual(plan.project_id, PROJECT_ID)
        nodes = self.tree()
        self.assertEqual(nodes["shared-budget"].parent_id, "test-measure")
        self.assertEqual(nodes["shared-budget"].action_line_ids, ("line-A", "line-B"))
        self.assertEqual(nodes["test-measure"].planned_total_cents, 775)
        self.assertEqual(nodes[PROJECT_ID].planned_total_cents, 775)
        self.assertEqual(nodes["line-A"].planned_total_cents, 0)
        self.assertEqual(nodes["line-B"].planned_total_cents, 0)
