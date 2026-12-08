"""Connects users to the budget hierarchy.

A User is tied to one node through node_id. Budget.node_path lists the IDs from
the root down to a budget, which is what User.has_permission expects. Nothing is
stored on either side: permissions are derived from the current tree, so moving
a budget under another parent changes who may read it right away.

Cost categories are not covered.
"""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from typing import TYPE_CHECKING

if __package__:
    from .budget import Budget
    from .user_class import Permission, Role, User
else:
    from budget import Budget
    from user_class import Permission, Role, User

if TYPE_CHECKING:
    from .project_config import ProjectBudget, ProjectConfig

# Which level of the configured structure a role works on. Admin and board are
# not tied to a node and therefore do not appear here.
ROLE_LEVELS: Mapping[Role, str] = {
    Role.MEASURE_LEADS: "measure",
    Role.ACTION_LINE_TEAMS: "action_line",
    Role.PROJECT_EMPLOYEES: "work_package",
}


def walk(root: Budget) -> Iterator[Budget]:
    """Yield root and every budget below it, parents before children."""
    pending = [root]
    while pending:
        budget = pending.pop()
        yield budget
        pending.extend(reversed(budget.children))


def find_budget(root: Budget, node_id: str) -> Budget | None:
    return next((budget for budget in walk(root) if budget.id == node_id), None)


def configured_budget(project: ProjectConfig, node_id: str) -> ProjectBudget | None:
    """The budget of the project configuration with this ID, if there is one."""
    return next((budget for budget in project.budgets if budget.id == node_id), None)


def check_role_fits_budget(user: User, budget: ProjectBudget) -> None:
    """Raise ValueError if the user's role does not belong on this configured budget.

    A responsible_role in the configuration is explicit and decides on its own.
    Without one, the role has to match the budget's level (see ROLE_LEVELS).
    """
    if budget.responsible_role is not None:
        if user.role != budget.responsible_role:
            raise ValueError(
                f"'{budget.name}' is the responsibility of '{Role(budget.responsible_role).value}', "
                f"not of '{user.role.value}'."
            )
    elif ROLE_LEVELS.get(user.role) != budget.level:
        raise ValueError(
            f"Role '{user.role.value}' cannot be assigned to '{budget.name}' (level '{budget.level}')."
        )


def has_permission(user: User, permission: Permission, budget: Budget) -> bool:
    return user.has_permission(permission, budget.node_path)


def require_permission(user: User, permission: Permission, budget: Budget) -> None:
    if not has_permission(user, permission, budget):
        raise PermissionError(
            f"Role '{user.role.value}' has no '{permission.value}' permission on '{budget.name}'."
        )


def readable_budgets(user: User, root: Budget) -> list[Budget]:
    """All budgets of the hierarchy the user may read."""
    return [budget for budget in walk(root) if has_permission(user, Permission.READ, budget)]


def writable_budgets(user: User, root: Budget) -> list[Budget]:
    return [budget for budget in walk(root) if has_permission(user, Permission.WRITE, budget)]


# Guarded versions of the Budget operations that read or change plan data.

def planned_total_cents(user: User, budget: Budget, year: int) -> int:
    require_permission(user, Permission.READ, budget)
    return budget.planned_total_cents(year)


def planned_costs(user: User, budget: Budget, year: int) -> dict[str, int]:
    require_permission(user, Permission.READ, budget)
    return budget.planned_costs(year)


def set_plan(user: User, budget: Budget, year: int, amounts: Mapping[str, int]) -> None:
    require_permission(user, Permission.WRITE, budget)
    budget.set_plan(year, amounts)