
# TODO REST endpoints not implemented yet due to missing login (no users to work with)
# TODO Directory is in memory only

from __future__ import annotations

from collections.abc import Iterable
from typing import TYPE_CHECKING

if __package__:
    from .access import check_role_fits_budget, configured_budget, find_budget
    from .budget import Budget
    from .user_class import GLOBAL_ROLES, Permission, Role, User
else:
    from access import check_role_fits_budget, configured_budget, find_budget
    from budget import Budget
    from user_class import GLOBAL_ROLES, Permission, Role, User

if TYPE_CHECKING:
    from .project_config import ProjectConfig

# Fields an admin may change on an existing user. The id never changes.
EDITABLE_FIELDS = frozenset({"vorname", "nachname", "uni", "role", "node_id"})


def require_configure(actor: User) -> None:
    """Raise PermissionError unless the actor may configure other users."""
    # Configuring users is not tied to a node, so an empty path is enough.
    if not actor.has_permission(Permission.CONFIGURE, ()):
        raise PermissionError(f"Role '{actor.role.value}' may not configure users.")


class UserDirectory:
    """All known users. Mutating methods require Permission.CONFIGURE.

    If a root budget is given, a user's node_id must name a budget in that
    hierarchy. Pass the root of the tree, because node paths start there.

    If a project configuration is given, the user's role must also fit the level
    of that budget (or its responsible_role), see access.check_role_fits_budget.
    Budgets that exist only at runtime are not in the configuration, so their
    level is unknown and only their existence is checked. Without a hierarchy,
    the configuration is the only source and a node must be configured.
    """

    def __init__(
        self,
        users: Iterable[User] = (),
        hierarchy: Budget | None = None,
        project: ProjectConfig | None = None,
    ) -> None:
        self._hierarchy = hierarchy
        self._project = project
        self._users: dict[str, User] = {}
        for user in users:
            if user.id in self._users:
                raise ValueError(f"Duplicate user id '{user.id}'.")
            self._check_node(user)
            self._users[user.id] = user.model_copy()

    def list_users(self, actor: User) -> list[User]:
        require_configure(actor)
        return [user.model_copy() for user in self._users.values()]

    def get_user(self, actor: User, user_id: str) -> User:
        require_configure(actor)
        return self._find(user_id).model_copy()

    def create_user(
        self,
        actor: User,
        *,
        vorname: str,
        nachname: str,
        uni: str,
        role: Role,
        node_id: str | None = None,
    ) -> User:
        require_configure(actor)
        user = User(
            vorname=vorname,
            nachname=nachname,
            uni=uni,
            role=role,
            node_id=None if role in GLOBAL_ROLES else node_id,
        )
        self._check_node(user)
        self._users[user.id] = user
        return user.model_copy()

    def update_user(self, actor: User, user_id: str, **changes: object) -> User:
        """Change name, university, role or node of a user.

        Role and node_id are validated together, so a project employee can be
        turned into a measure lead in one call by passing both.
        """
        require_configure(actor)
        user = self._find(user_id)
        unknown = changes.keys() - EDITABLE_FIELDS
        if unknown:
            raise ValueError(f"Cannot change: {', '.join(sorted(unknown))}")

        data = {**user.model_dump(), **changes}
        # model_validate runs the node_id check on the complete new state.
        updated = User.model_validate(data)
        if updated.role in GLOBAL_ROLES and "node_id" not in changes:
            # A global role is not tied to a node, so drop the old one.
            updated = updated.model_copy(update={"node_id": None})
        self._check_node(updated)

        if user.role is Role.ADMIN and updated.role is not Role.ADMIN:
            self._require_another_admin(user_id)

        self._users[user_id] = updated
        return updated.model_copy()

    def delete_user(self, actor: User, user_id: str) -> None:
        require_configure(actor)
        user = self._find(user_id)
        if user.role is Role.ADMIN:
            self._require_another_admin(user_id)
        del self._users[user_id]

    def orphaned_users(self, actor: User) -> list[User]:
        """Users whose node is no longer part of the hierarchy, e.g. after a budget was detached."""
        require_configure(actor)
        return [user.model_copy() for user in self._users.values() if self._is_orphan(user)]

    def _is_orphan(self, user: User) -> bool:
        return (
            self._hierarchy is not None
            and user.node_id is not None
            and find_budget(self._hierarchy, user.node_id) is None
        )

    def _check_node(self, user: User) -> None:
        if user.node_id is None:
            return
        if self._is_orphan(user):
            raise ValueError(f"Unknown budget node '{user.node_id}'.")
        if self._project is None:
            return
        budget = configured_budget(self._project, user.node_id)
        if budget is not None:
            check_role_fits_budget(user, budget)
        elif self._hierarchy is None:
            raise ValueError(f"Unknown budget node '{user.node_id}'.")

    def _find(self, user_id: str) -> User:
        try:
            return self._users[user_id]
        except KeyError:
            raise KeyError(f"Unknown user '{user_id}'.") from None

    def _require_another_admin(self, user_id: str) -> None:
        """The application must always keep at least one admin."""
        if not any(u.role is Role.ADMIN and u.id != user_id for u in self._users.values()):
            raise ValueError("The last admin cannot be removed or demoted.")