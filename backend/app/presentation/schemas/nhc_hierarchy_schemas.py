from pydantic import BaseModel, Field, field_validator
from typing import Optional


class PlantCreate(BaseModel):
    name: str = Field(..., max_length=100)

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre de la planta es obligatorio')
        return v.strip()


class PlantUpdate(BaseModel):
    name: str = Field(..., max_length=100)

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre de la planta es obligatorio')
        return v.strip()


class PlantResponse(BaseModel):
    id: int
    name: str
    created_at: str
    updated_at: str


class ClientCreate(BaseModel):
    plant_id: int
    name: str = Field(..., max_length=100)

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre del cliente es obligatorio')
        return v.strip()


class ClientUpdate(BaseModel):
    name: str = Field(..., max_length=100)

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre del cliente es obligatorio')
        return v.strip()


class ClientResponse(BaseModel):
    id: int
    plant_id: int
    name: str
    created_at: str
    updated_at: str


class AreaCreate(BaseModel):
    client_id: int
    name: str = Field(..., max_length=100)
    database_name: str = Field(..., max_length=128)

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre del área es obligatorio')
        return v.strip()

    @field_validator('database_name')
    @classmethod
    def database_name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('La base de datos del área es obligatoria')
        return v.strip()


class AreaUpdate(BaseModel):
    name: str = Field(..., max_length=100)
    database_name: str = Field(..., max_length=128)

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre del área es obligatorio')
        return v.strip()

    @field_validator('database_name')
    @classmethod
    def database_name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('La base de datos del área es obligatoria')
        return v.strip()


class AreaResponse(BaseModel):
    id: int
    client_id: int
    name: str
    database_name: str
    created_at: str
    updated_at: str


class StationModelResult(BaseModel):
    project_id: str
    project_name: str
    node_id: str
    station_id_code: Optional[str] = None
    station_name: Optional[str] = None
