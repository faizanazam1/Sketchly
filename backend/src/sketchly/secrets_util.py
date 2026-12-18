"""Link secrets: generation and hashing.

Secrets are 128-bit random values handed to the creator once. Only their SHA-256
hashes are stored, and secrets must never reach a log line, URL or error message.
"""

import hashlib
import secrets


def new_secret() -> str:
    """Return a fresh 128-bit random secret, base64url without padding."""
    return secrets.token_urlsafe(16)


def hash_secret(secret: str) -> str:
    """Return the SHA-256 hex digest of `secret`; this is the only form that is stored."""
    return hashlib.sha256(secret.encode("utf-8")).hexdigest()
