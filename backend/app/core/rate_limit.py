# app/core/rate_limit.py
from slowapi import Limiter
from slowapi.util import get_remote_address
from fastapi import Request

# Configure trusted proxy forwarding in the ASGI server; never trust arbitrary
# X-Forwarded-For values from clients.
limiter = Limiter(key_func=get_remote_address)

def get_client_ip(request: Request) -> str:
    """Return the client address resolved by the ASGI server for audit logging."""
    return get_remote_address(request)