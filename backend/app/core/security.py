from dataclasses import dataclass
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

from .config import AZURE_CLIENT_ID, AZURE_TENANT_ID

_JWKS_URL = f"https://login.microsoftonline.com/{AZURE_TENANT_ID}/discovery/v2.0/keys"
# App registration sin accessTokenAcceptedVersion=2 emite tokens v1.0 (issuer sts.windows.net)
_ACCEPTED_ISSUERS = [
    f"https://login.microsoftonline.com/{AZURE_TENANT_ID}/v2.0",
    f"https://sts.windows.net/{AZURE_TENANT_ID}/",
]
_ACCEPTED_AUDIENCES = [AZURE_CLIENT_ID, f"api://{AZURE_CLIENT_ID}"]

_jwks_client = PyJWKClient(_JWKS_URL)
_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    oid: str
    name: Optional[str]
    email: Optional[str]
    is_admin: bool


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
) -> AuthenticatedUser:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No se proporcionó un token de autenticación.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=_ACCEPTED_AUDIENCES,
            issuer=_ACCEPTED_ISSUERS,
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token inválido o expirado: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return AuthenticatedUser(
        oid=claims.get("oid", ""),
        name=claims.get("name"),
        email=claims.get("preferred_username") or claims.get("email"),
        is_admin="rol.admin" in claims.get("roles", []),
    )


def require_admin(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    if not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol Admin para esta acción.",
        )
    return user
