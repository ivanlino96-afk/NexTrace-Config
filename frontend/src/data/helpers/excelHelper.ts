import * as XLSX from 'xlsx';

export interface SchemaValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates the structure of the uploaded technical road spreadsheet workbook.
 * Returns lists of errors or validation warnings.
 */
export function validateExcelSchema(workbook: XLSX.WorkBook): SchemaValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!workbook || !workbook.SheetNames || workbook.SheetNames.length === 0) {
    return {
      isValid: false,
      errors: ["The file does not contain any valid worksheet."],
      warnings: []
    };
  }

  // Scan sheets starting with "OP"
  const opSheets = workbook.SheetNames.filter(name => {
    const trimmed = name.trim().toUpperCase();
    return trimmed.startsWith('OP');
  });

  if (opSheets.length === 0) {
    errors.push("Invalid nomenclature: No worksheets found starting with 'OP' (e.g. OP110, OP120, etc.).");
  } else {
    // Check column layout of the first OP sheet
    const targetSheet = workbook.Sheets[opSheets[0]];
    const ref = targetSheet['!ref'];
    if (!ref) {
      errors.push(`The first operations sheet '${opSheets[0]}' does not contain cells or is empty.`);
    } else {
      const range = XLSX.utils.decode_range(ref);
      const colCount = range.e.c - range.s.c + 1;
      if (colCount < 7) {
        errors.push(`Invalid structure in sheet '${opSheets[0]}': contains only ${colCount} columns. A minimum of 7 columns is required.`);
      }

      // Check if critical headers or cells can be parsed
      let hasStationIDHeader = false;
      let hasOPHeader = false;
      
      // Look at cells in the first few rows (up to 15) to find headers like "OP", "StationID", "StationOP", "Assembly", etc.
      for (let R = range.s.r; R <= Math.min(range.s.r + 15, range.e.r); ++R) {
        for (let C = range.s.c; C <= Math.min(range.s.c + 12, range.e.c); ++C) {
          const cell_ref = XLSX.utils.encode_cell({ c: C, r: R });
          const cell = targetSheet[cell_ref];
          if (cell && cell.v) {
            const valStr = String(cell.v).toUpperCase();
            if (valStr.includes('STATION') || valStr.includes('MAQUINA') || valStr.includes('MÁQUINA')) {
              hasStationIDHeader = true;
            }
            if (valStr.includes('OP') || valStr.includes('OPERACION') || valStr.includes('OPERACIÓN')) {
              hasOPHeader = true;
            }
          }
        }
      }

      if (!hasOPHeader) {
        warnings.push(`Warning: No clear 'OP' header was detected in the first rows of '${opSheets[0]}'.`);
      }
      if (!hasStationIDHeader) {
        warnings.push(`Warning: No clear 'StationID' or 'Machine' header was detected in the first rows of '${opSheets[0]}'.`);
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * Validates a raw CSV file schema.
 */
export function validateCsvSchema(lines: string[]): SchemaValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!lines || lines.length === 0) {
    return {
      isValid: false,
      errors: ["The CSV file is completely empty."],
      warnings: []
    };
  }

  const validLines = lines.filter(line => line.trim() !== '');
  if (validLines.length < 2) {
    errors.push("The CSV file does not contain enough rows (minimum: header and one data row).");
    return { isValid: false, errors, warnings };
  }

  // Check columns split on the first row
  const firstRowCols = validLines[0].split(/[;,,\t]/);
  if (firstRowCols.length < 5) {
    errors.push(`The CSV format has too few columns (${firstRowCols.length}). At least 5 columns are required.`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings
  };
}
