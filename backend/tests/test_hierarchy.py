import unittest
from pydantic import ValidationError
from app.presentation.schemas.hierarchy_schemas import CellCreate, GroupCreate

class TestHierarchySchemas(unittest.TestCase):
    def test_cell_validation_empty_name(self):
        with self.assertRaises(ValidationError) as ctx:
            CellCreate(name="   ")
        self.assertIn("El nombre de la celda no puede estar vacío", str(ctx.exception))

    def test_cell_validation_valid_name(self):
        cell = CellCreate(name="Cell 1")
        self.assertEqual(cell.name, "Cell 1")

    def test_group_validation_invalid_op_removed(self):
        # Validation removed as requested by user
        pass

    def test_group_validation_valid_op(self):
        group = GroupCreate(
            id_cell=1,
            op=1615,
            description="Test Group",
            assembly_name="T_BUSH",
            is_asm_op_or_ftc=1,
            force_utt_check=0,
            force_empty_serials=0,
            plc_pass_value="9999"
        )
        self.assertEqual(group.op, 1615)

if __name__ == "__main__":
    unittest.main()
