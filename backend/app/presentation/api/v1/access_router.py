from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, field_validator

from ....core.config import ACCESS_REQUEST_EMAIL
from ....core.security import AuthenticatedUser, get_authenticated_identity, require_admin
from ....data import user_roles_store

router = APIRouter()


class MeResponse(BaseModel):
    email: Optional[str]
    name: Optional[str]
    role: Optional[Literal["admin", "viewer"]]
    access_request_email: Optional[str] = None


class RoleAssignmentUpsert(BaseModel):
    email: str
    role: Literal["admin", "viewer"]

    @field_validator("email")
    @classmethod
    def _strip_email(cls, v: str) -> str:
        return v.strip()


class RoleAssignmentResponse(BaseModel):
    email: str
    role: Literal["admin", "viewer"]
    assigned_by: Optional[str] = None
    created_at: str
    updated_at: str


def _same_email(a: Optional[str], b: Optional[str]) -> bool:
    return bool(a) and bool(b) and a.strip().lower() == b.strip().lower()


@router.get("/me", response_model=MeResponse)
def get_me(user: AuthenticatedUser = Depends(get_authenticated_identity)):
    return MeResponse(email=user.email, name=user.name, role=user.role, access_request_email=ACCESS_REQUEST_EMAIL or None)


@router.get("/users", response_model=List[RoleAssignmentResponse])
def list_role_assignments(_: AuthenticatedUser = Depends(require_admin)):
    return user_roles_store.list_assignments()


@router.post("/users", response_model=RoleAssignmentResponse)
def assign_role(payload: RoleAssignmentUpsert, admin: AuthenticatedUser = Depends(require_admin)):
    if _same_email(payload.email, admin.email) and payload.role != "admin":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No puedes quitarte el rol de administrador a ti mismo.")
    try:
        return user_roles_store.upsert_assignment(payload.email, payload.role, admin.email)
    except ValueError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e))


@router.delete("/users", status_code=status.HTTP_204_NO_CONTENT)
def revoke_role(email: str, admin: AuthenticatedUser = Depends(require_admin)):
    if _same_email(email, admin.email):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No puedes quitar tu propio acceso.")
    if not user_roles_store.remove_assignment(email):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ese correo no tiene un rol asignado.")
