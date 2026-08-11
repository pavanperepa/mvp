from app.db.base_class import Base


# Import ORM models below as resources are added so metadata can discover them.
from app.models.collaborator import Collaborator  # noqa: E402, F401
from app.models.lead import Lead  # noqa: E402, F401
from app.models.profile import Profile  # noqa: E402, F401
