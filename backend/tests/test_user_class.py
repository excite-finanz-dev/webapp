import unittest

from backend.src.project.admin import UserDirectory
from backend.src.project.user_class import Permission, Role, User

PATH = ("measure", "line", "project")


def make(role, node_id=None):
    return User(vorname="Test", nachname="Person", uni="Uni A", role=role, node_id=node_id)


class UserTests(unittest.TestCase):
    def test_non_global_roles_need_a_node(self):
        with self.assertRaises(ValueError):
            make(Role.PROJECT_EMPLOYEES)
        make(Role.ADMIN)
        make(Role.BOARD_OF_DIRECTORS)

    def test_admin_may_do_everything_everywhere(self):
        admin = make(Role.ADMIN)
        for permission in Permission:
            self.assertTrue(admin.has_permission(permission, PATH))

    def test_board_only_reads(self):
        board = make(Role.BOARD_OF_DIRECTORS)
        self.assertTrue(board.can_read(PATH))
        self.assertFalse(board.can_write(PATH))
        self.assertFalse(board.can_configure(PATH))

    def test_node_roles_read_own_and_lower_but_write_only_own(self):
        lead = make(Role.MEASURE_LEADS, "measure")
        self.assertTrue(lead.can_read(("measure",)))
        self.assertTrue(lead.can_read(PATH))
        self.assertTrue(lead.can_write(("measure",)))
        self.assertFalse(lead.can_write(PATH))
        self.assertFalse(lead.can_read(("other-measure", "line")))

        employee = make(Role.PROJECT_EMPLOYEES, "project")
        self.assertTrue(employee.can_write(PATH))
        self.assertFalse(employee.can_read(("measure", "line")))

    def test_only_admin_configures(self):
        for role in Role:
            user = make(role, None if role in (Role.ADMIN, Role.BOARD_OF_DIRECTORS) else "project")
            self.assertEqual(user.can_configure(PATH), role is Role.ADMIN)


class AdminTests(unittest.TestCase):
    def setUp(self):
        self.admin = make(Role.ADMIN)
        self.directory = UserDirectory([self.admin])

    def test_non_admins_cannot_manage_users(self):
        lead = make(Role.MEASURE_LEADS, "measure")
        with self.assertRaises(PermissionError):
            self.directory.create_user(lead, vorname="A", nachname="B", uni="U", role=Role.ADMIN)
        with self.assertRaises(PermissionError):
            self.directory.list_users(lead)
        with self.assertRaises(PermissionError):
            self.directory.delete_user(lead, self.admin.id)

    def test_create_update_delete(self):
        user = self.directory.create_user(
            self.admin, vorname="A", nachname="B", uni="Uni B",
            role=Role.PROJECT_EMPLOYEES, node_id="project",
        )
        self.assertEqual(len(self.directory.list_users(self.admin)), 2)

        updated = self.directory.update_user(
            self.admin, user.id, role=Role.MEASURE_LEADS, node_id="measure"
        )
        self.assertEqual((updated.role, updated.node_id), (Role.MEASURE_LEADS, "measure"))

        board = self.directory.update_user(self.admin, user.id, role=Role.BOARD_OF_DIRECTORS)
        self.assertIsNone(board.node_id)

        self.directory.delete_user(self.admin, user.id)
        with self.assertRaises(KeyError):
            self.directory.get_user(self.admin, user.id)

    def test_invalid_changes_are_rejected_and_keep_the_user(self):
        user = self.directory.create_user(
            self.admin, vorname="A", nachname="B", uni="U",
            role=Role.PROJECT_EMPLOYEES, node_id="project",
        )
        with self.assertRaises(ValueError):
            self.directory.update_user(self.admin, user.id, node_id=None)
        with self.assertRaises(ValueError):
            self.directory.update_user(self.admin, user.id, id="other")
        self.assertEqual(self.directory.get_user(self.admin, user.id).node_id, "project")

    def test_the_last_admin_stays(self):
        with self.assertRaises(ValueError):
            self.directory.delete_user(self.admin, self.admin.id)
        with self.assertRaises(ValueError):
            self.directory.update_user(self.admin, self.admin.id, role=Role.BOARD_OF_DIRECTORS)
        second = self.directory.create_user(
            self.admin, vorname="A", nachname="B", uni="U", role=Role.ADMIN
        )
        self.directory.delete_user(self.admin, second.id)

    def test_returned_users_are_copies(self):
        copy = self.directory.get_user(self.admin, self.admin.id)
        copy.role = Role.BOARD_OF_DIRECTORS
        self.assertIs(self.directory.get_user(self.admin, self.admin.id).role, Role.ADMIN)