import json
import os
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from typing import Optional, List

from ....core.security import require_admin
from ....core.config import DATA_DIR

router = APIRouter()

USERS_FILE = str(DATA_DIR / "users.json")


def _load_users() -> List[dict]:
    if not os.path.exists(USERS_FILE):
        return []
    with open(USERS_FILE, 'r', encoding='utf-8') as f:
        return json.load(f)


def _save_users(users: List[dict]) -> None:
    with open(USERS_FILE, 'w', encoding='utf-8') as f:
        json.dump(users, f, indent=2, ensure_ascii=False)


class UserCreate(BaseModel):
    full_name: str
    email: str
    position: str
    plant: str
    photo_base64: Optional[str] = None


class UserResponse(BaseModel):
    id: str
    full_name: str
    email: str
    position: str
    plant: str
    photo_base64: Optional[str] = None


@router.get("", response_model=List[UserResponse])
def get_users():
    try:
        return _load_users()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error reading users: {e}")


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)])
def create_user(payload: UserCreate):
    users = _load_users()
    if any(u["email"].lower() == payload.email.lower() for u in users):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A user with email '{payload.email}' already exists."
        )
    new_user = {
        "id": str(uuid.uuid4()),
        "full_name": payload.full_name,
        "email": payload.email,
        "position": payload.position,
        "plant": payload.plant,
        "photo_base64": payload.photo_base64,
    }
    users.append(new_user)
    _save_users(users)
    return new_user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_admin)])
def delete_user(user_id: str):
    users = _load_users()
    new_list = [u for u in users if u["id"] != user_id]
    if len(new_list) == len(users):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    _save_users(new_list)
