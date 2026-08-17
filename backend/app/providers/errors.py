class ProviderNotConfigured(Exception):
    """Raised when the caller asks for a provider id that has no API key set.

    The frontend should prevent this by only offering configured providers in the
    dropdowns (see GET /api/providers), but the backend must never trust the frontend
    alone — this is the server-side guardrail.
    """

    def __init__(self, provider_id: str):
        super().__init__(f"Provider '{provider_id}' is not configured (missing API key)")
        self.provider_id = provider_id


class ProviderUnknown(Exception):
    def __init__(self, provider_id: str):
        super().__init__(f"Unknown provider id '{provider_id}'")
        self.provider_id = provider_id
