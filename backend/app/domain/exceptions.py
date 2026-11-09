class EntityInUseError(Exception):
    """Entidad no se puede borrar porque tiene hijos dependientes."""
    pass
