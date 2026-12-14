"""The name shown for an agent on rows of history (calls, scheduled calls, campaigns, test chats).

An agent in the Recycle bin still has its row: its name is shown with "(Deleted)". An agent deleted for good has no row any more
(the history row's agent link is empty): "Deleted agent"."""

DELETED_AGENT = "Deleted agent"


def agent_label(agent) -> str:
    if agent is None:
        return DELETED_AGENT
    return f"{agent.name} (Deleted)" if agent.deleted_at else agent.name
