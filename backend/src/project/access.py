# Connects users to the budget hierarchy (Cost categories are not covered)

from collections.abc import Iterator, Mapping

if __package__:
    from .budget import Budget
    from .user_class import Permission, User
else:
    from budget import Budget
    from user_class import Permission, User


def walk(root: Budget) -> Iterator[Budget]:
    """Yield root and every budget below it, parents before children."""
    pending = [root]
    while pending:
        budget = pending.pop()
        yield budget
        pending.extend(reversed(budget.children))


def find_budget(root: Budget, node_id: str) -> Budget | None:
    return next((budget for budget in walk(root) if budget.id == node_id), None)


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