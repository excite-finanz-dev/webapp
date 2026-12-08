import unittest

from backend.src.project import access
from backend.src.project.admin import UserDirectory
from backend.src.project.budget import Budget
from backend.src.project.user_class import Permission, Role, User


def user(role, node_id=None):
    return User(vorname="T", nachname="P", uni="Uni A", role=role, node_id=node_id)


class AccessTests(unittest.TestCase):
    def setUp(self):
        self.root = Budget("Verbund", budget_id="root")
        self.m1 = Budget("Massnahme 1", budget_id="m1")
        self.m2 = Budget("Massnahme 2", budget_id="m2")
        self.line = Budget("Handlungslinie", budget_id="line")
        self.p1 = Budget("Projekt 1", budget_id="p1")
        self.p2 = Budget("Projekt 2", budget_id="p2")
        self.p3 = Budget("Projekt 3", budget_id="p3")
        self.root.add_child(self.m1)
        self.root.add_child(self.m2)
        self.m1.add_child(self.line)
        self.line.add_child(self.p1)
        self.line.add_child(self.p2)
        self.m2.add_child(self.p3)
        self.p1.set_plan(2026, {"personnel": 100})
        self.p2.set_plan(2026, {"material": 50})
        self.p3.set_plan(2026, {"material": 999})

    def test_measure_lead_reads_own_subtree_only(self):
        lead = user(Role.MEASURE_LEADS, "m1")
        names = {b.id for b in access.readable_budgets(lead, self.root)}
        self.assertEqual(names, {"m1", "line", "p1", "p2"})
        self.assertEqual(access.planned_total_cents(lead, self.m1, 2026), 150)
        with self.assertRaises(PermissionError):
            access.planned_total_cents(lead, self.m2, 2026)
        with self.assertRaises(PermissionError):
            access.planned_total_cents(lead, self.root, 2026)

    def test_write_only_on_own_node(self):
        employee = user(Role.PROJECT_EMPLOYEES, "p1")
        access.set_plan(employee, self.p1, 2026, {"personnel": 300})
        self.assertEqual(self.p1.planned_total_cents(2026), 300)
        with self.assertRaises(PermissionError):
            access.set_plan(employee, self.p2, 2026, {"personnel": 1})
        self.assertEqual(self.p2.planned_total_cents(2026), 50)
        self.assertEqual([b.id for b in access.writable_budgets(employee, self.root)], ["p1"])

    def test_board_reads_everything_but_cannot_write(self):
        board = user(Role.BOARD_OF_DIRECTORS)
        self.assertEqual(access.planned_total_cents(board, self.root, 2026), 1149)
        with self.assertRaises(PermissionError):
            access.set_plan(board, self.p1, 2026, {"personnel": 1})

    def test_admin_may_write_anywhere(self):
        access.set_plan(user(Role.ADMIN), self.p3, 2026, {"material": 1})
        self.assertEqual(self.p3.planned_total_cents(2026), 1)

    def test_moving_a_budget_moves_the_permissions(self):
        lead1 = user(Role.MEASURE_LEADS, "m1")
        lead2 = user(Role.MEASURE_LEADS, "m2")
        self.assertTrue(access.has_permission(lead1, Permission.READ, self.p1))
        self.assertFalse(access.has_permission(lead2, Permission.READ, self.p1))
        self.line.move_to(self.m2)
        self.assertFalse(access.has_permission(lead1, Permission.READ, self.p1))
        self.assertTrue(access.has_permission(lead2, Permission.READ, self.p1))

    def test_directory_checks_nodes_against_the_hierarchy(self):
        admin = user(Role.ADMIN)
        directory = UserDirectory([admin], hierarchy=self.root)
        created = directory.create_user(
            admin, vorname="A", nachname="B", uni="U", role=Role.PROJECT_EMPLOYEES, node_id="p1"
        )
        with self.assertRaises(ValueError):
            directory.create_user(
                admin, vorname="A", nachname="B", uni="U", role=Role.PROJECT_EMPLOYEES, node_id="nope"
            )
        with self.assertRaises(ValueError):
            directory.update_user(admin, created.id, node_id="nope")
        self.assertEqual(directory.get_user(admin, created.id).node_id, "p1")

    def test_orphaned_users_after_detaching_a_budget(self):
        admin = user(Role.ADMIN)
        directory = UserDirectory([admin], hierarchy=self.root)
        employee = directory.create_user(
            admin, vorname="A", nachname="B", uni="U", role=Role.PROJECT_EMPLOYEES, node_id="p3"
        )
        self.assertEqual(directory.orphaned_users(admin), [])
        self.p3.move_to(None)
        self.assertEqual([u.id for u in directory.orphaned_users(admin)], [employee.id])