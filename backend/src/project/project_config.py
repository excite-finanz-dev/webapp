import os
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

if __package__:
    from .user_class import Role
else:
    from user_class import Role


PRIVATE_DIRECTORY = Path(__file__).resolve().parents[2] / "private"
BudgetId = Annotated[str, StringConstraints(min_length=1, max_length=120, pattern=r"^[a-zA-Z0-9._-]+$")]
BudgetLevel = Literal["project", "measure", "action_line", "work_package"]


class ProjectBudget(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: BudgetId
    parent_id: BudgetId | None
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    level: BudgetLevel
    responsible_role: Role | None = None
    action_line_ids: tuple[BudgetId, ...] = ()


class ProjectConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    categories: dict[str, str]
    budgets: Annotated[list[ProjectBudget], Field(min_length=1)]
    initial_plans: tuple[tuple[BudgetId, int, str, int], ...] = ()

    @property
    def root(self) -> ProjectBudget:
        return self.budgets[0]

    @model_validator(mode="after")
    def validate_budget_tree(self) -> "ProjectConfig":
        if self.root.parent_id is not None or self.root.level != "project":
            raise ValueError("The first budget must be the project root.")
        seen_ids = {self.root.id}
        for budget in self.budgets[1:]:
            if budget.id in seen_ids or budget.parent_id not in seen_ids or budget.level == "project":
                raise ValueError("Budgets must have unique IDs and follow their parent.")
            seen_ids.add(budget.id)
        action_line_ids = {budget.id for budget in self.budgets if budget.level == "action_line"}
        if any(set(budget.action_line_ids) - action_line_ids for budget in self.budgets):
            raise ValueError("Action-line links must refer to configured action lines.")
        return self


def load_project_config() -> ProjectConfig:
    path = Path(os.environ.get("BUDGET_PROJECT_CONFIG") or PRIVATE_DIRECTORY / "project.json")
    return ProjectConfig.model_validate_json(path.read_bytes())
