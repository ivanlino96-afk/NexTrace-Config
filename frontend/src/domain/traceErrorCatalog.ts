export type ErrorSeverity = 11 | 16 | 17 | 18 | 19 | 20;
export type ErrorCategory =
  | 'data_format'
  | 'mapping'
  | 'serial'
  | 'ftq'
  | 'insert'
  | 'buffer'
  | 'rfid';

export interface TroubleshootingStep {
  id: string;
  label: string;
  description: string;
  action?: 'navigate_audit' | 'navigate_mapping' | 'run_sql' | 'external_link';
  actionPayload?: string;
}

export interface ErrorVariant {
  id: string;
  label: string;
  description: string;
  troubleshooting: TroubleshootingStep[];
}

export interface TraceErrorEntry {
  code: number;
  severity: ErrorSeverity;
  messageTemplate: string;
  condition: string;
  params: string | null;
  category: ErrorCategory;
  troubleshooting: TroubleshootingStep[];
  variants?: ErrorVariant[];
}

export const TRACE_ERROR_CATALOG: TraceErrorEntry[] = [
  {
    code: 10,
    severity: 11,
    messageTemplate: 'UNDEFINED OPERATION !',
    condition: 'LineOpId cannot be resolved — the station OP has no matching entry in TA_LINE_OPERATION.',
    params: null,
    category: 'mapping',
    troubleshooting: [
      {
        id: '10_check_line_operation',
        label: 'Verify the station exists in TA_LINE_OPERATION',
        description:
          'Search for the StationOP in the Hierarchy Configurator (Mapping Audit or Wizard view). ' +
          'If no entry exists, the station has never been registered — create it via the Machine Wizard (Cell → Group/Assembly → Station). ' +
          'If an entry exists, confirm StationOP matches the OP number the station is sending in the buffer record.',
        action: 'navigate_mapping',
      },
      {
        id: '10_check_deleted',
        label: 'Check whether the station is marked as Deleted',
        description:
          'A row in TA_LINE_OPERATION with Deleted = 1 is ignored by NexTrace during processing. ' +
          'If the station was deactivated but is now active again, update Deleted = 0 via the Configurator or directly in SQL.',
        action: 'navigate_mapping',
      },
      {
        id: '10_reset',
        label: 'Reset PROCESSING_ERROR after registering the station',
        description:
          'Once the station is properly registered in TA_LINE_OPERATION, set PROCESSING_ERROR = 0 on all affected records in TA_BUFFER_TABLE ' +
          'so NexTrace reprocesses them with the correct LineOpId.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 11,
    severity: 11,
    messageTemplate: 'WRONG DATA AMOUNT! (%d*2) != %d',
    condition: 'After splitting @DATA: the header/value pair count is odd — @COUNTER*2 does not equal @REAL_COUNTER.',
    params: '%d = @COUNTER (expected pairs), %d = @REAL_COUNTER (actual tokens)',
    category: 'data_format',
    troubleshooting: [
      {
        id: '11_inspect_data',
        label: 'Inspect the DATA string for the malformed record',
        description:
          'Open the Lookup Tool or query TA_BUFFER_TABLE for the affected records (StationOP + PROCESSING_ERROR = 11). ' +
          'Count the comma-separated tokens manually: a valid DATA string always has an even number of tokens (header, value, header, value, …). ' +
          'An odd count means a comma is missing or extra — find the position where the pair breaks.',
      },
      {
        id: '11_station_fix',
        label: 'Coordinate a station-side fix with Controls',
        description:
          'Error 11 is always caused by the station generating a malformed DATA string — a missing delimiter, a truncated payload, ' +
          'or an extra value without a corresponding header. The buffer records cannot be salvaged without knowing the intended value. ' +
          'Work with the Controls team to correct the DATA string generation logic in the station PLC/application.',
      },
      {
        id: '11_clear_buffer',
        label: 'Clear unrecoverable records from the buffer',
        description:
          'If the affected cycles cannot be reconstructed, set DATA = \'\' and PROCESSING_ERROR = 0 to release the records. ' +
          'NexTrace will skip them on the next processing pass. Use this only after confirming the data cannot be recovered.',
        action: 'run_sql',
      },
    ],
    variants: [
      {
        id: 'trailing_missing_value',
        label: 'Header Without Value (trailing)',
        description:
          'The DATA string ends with a header token that has no value at all — not even an empty one (e.g. "...,ZONE,,STATION,,MATERIAL" ' +
          'where the trailing "MATERIAL" header has nothing after it). The station always sends this field last and sometimes omits its value ' +
          'entirely instead of sending an empty string like it does for the fields before it. Recoverable: append the missing value ' +
          '(commonly empty, matching the adjacent fields) to complete the pair.',
        troubleshooting: [
          {
            id: '11_trailing_inspect',
            label: 'Confirm the orphan token is the last one and is a header',
            description:
              'Open the Fix Error Wizard for this station\'s error 11 — it loads a sample DATA string, splits it by comma, and flags the ' +
              'odd-one-out token. Confirm the flagged token sits at the very end of the string and is playing the "Header" role (even position).',
          },
          {
            id: '11_trailing_append',
            label: 'Append the missing value',
            description:
              'Enter the value this trailing header should have received (leave empty to match the common pattern seen in production, ' +
              'where this field is usually blank). The wizard generates an UPDATE that appends ",<value>" only to records whose DATA ' +
              'ends with that exact header name — other variants are never touched.',
            action: 'run_sql',
          },
          {
            id: '11_trailing_reset',
            label: 'Reset PROCESSING_ERROR to 0',
            description: 'After the append, reset PROCESSING_ERROR = 0 so NexTrace reprocesses the now-even DATA string.',
            action: 'run_sql',
          },
        ],
      },
      {
        id: 'missing_header',
        label: 'Value Without Header',
        description:
          'A value token appears with no header before it (two values in a row, e.g. "H1,v1,v2,H3,v3" — "v2" has no header). ' +
          'The station dropped a header name while keeping its value. Recoverable only if the intended header name is known.',
        troubleshooting: [
          {
            id: '11_missing_header_select',
            label: 'Select the orphan value token',
            description:
              'In the Fix Error Wizard\'s token table, click the row holding the orphan value (role "Value", no header before it) ' +
              'to mark it as the insertion point.',
          },
          {
            id: '11_missing_header_insert',
            label: 'Insert the missing header name',
            description:
              'Enter the header name that should precede the orphan value and run the generated UPDATE, which inserts "<name>," ' +
              'right before that token for every record of this station with error 11.',
            action: 'run_sql',
          },
          {
            id: '11_missing_header_reset',
            label: 'Reset PROCESSING_ERROR to 0',
            description: 'After the insert, reset PROCESSING_ERROR = 0 so NexTrace reprocesses the now-even DATA string.',
            action: 'run_sql',
          },
        ],
      },
    ],
  },
  {
    code: 12,
    severity: 11,
    messageTemplate: 'UNKNOWN COLUMN(s) <list> .',
    condition: 'One or more DATA headers have no matching row in TA_LINE_OPERATION_MAP for this group.',
    params: 'Dynamic list of unrecognized column names',
    category: 'mapping',
    troubleshooting: [
      {
        id: '12_check_mapping',
        label: 'Inspect mapping for this station',
        description:
          'Go to Mapping Audit, enter the StationOP, and run Analyze Error 12. ' +
          'The tool will show which DATA headers have no entry in TA_LINE_OPERATION_MAP ("Only in data!"). ' +
          'Use the generated INSERT SQL to add the missing columns, then Reset PROCESSING_ERROR to 0.',
        action: 'navigate_audit',
      },
      {
        id: '12_check_duplicates',
        label: 'Check for duplicate headers in DATA string',
        description:
          'If the Analyze panel shows no missing headers but the error persists, the DATA string likely ' +
          'contains duplicate header names. Open the Parsed DATA String table in the analysis panel — ' +
          'rows flagged as "Duplicate" indicate repeated headers. Use the Fix DATA SQL to remove or rename them.',
        action: 'navigate_audit',
      },
      {
        id: '12_verify_group',
        label: 'Verify the station is assigned to the correct group',
        description:
          'If the mapping looks complete, confirm the station\'s id_GROUP in TA_LINE_OPERATION points to the ' +
          'group that actually has the mapping. A wrong group assignment means NexTrace looks at the wrong ' +
          'TA_LINE_OPERATION_MAP entries.',
        action: 'navigate_mapping',
      },
    ],
    variants: [
      {
        id: 'no_mapping',
        label: 'No Mapping Configured',
        description:
          'The station has no entries at all in TA_LINE_OPERATION_MAP. ' +
          'NexTrace has never seen this station before — a complete mapping must be created from scratch using the current DATA string as template.',
        troubleshooting: [
          {
            id: '12_no_mapping_create',
            label: 'Create full mapping from scratch',
            description:
              'All DATA headers are unknown. Use the Insert SQL generated below to create every column entry. ' +
              'Review Display Names, TYPE and FTQ flags before executing.',
            action: 'run_sql',
          },
          {
            id: '12_no_mapping_reset',
            label: 'Reset PROCESSING_ERROR after insert',
            description:
              'After inserting the mapping, run the Reset SQL to set PROCESSING_ERROR = 0 so the buffered records are reprocessed.',
            action: 'run_sql',
          },
        ],
      },
      {
        id: 'missing_columns',
        label: 'Missing Column Entries',
        description:
          'The station has a partial mapping — some columns exist in TA_LINE_OPERATION_MAP but the DATA string contains ' +
          'additional headers that have no matching row. Only the unrecognized headers need to be inserted.',
        troubleshooting: [
          {
            id: '12_missing_add',
            label: 'Add missing columns to the mapping',
            description:
              'Review the unmapped headers listed below. Set the Display Name, TYPE, and flags, then execute the INSERT SQL.',
            action: 'run_sql',
          },
          {
            id: '12_missing_reset',
            label: 'Reset PROCESSING_ERROR after insert',
            description:
              'After inserting the missing columns, run the Reset SQL so affected records are reprocessed by NexTrace.',
            action: 'run_sql',
          },
        ],
      },
      {
        id: 'duplicate_columns',
        label: 'Duplicate Column Headers',
        description:
          'The DATA string sent by the station contains repeated header names. ' +
          'NexTrace splits data by header name and cannot determine which value belongs to which column when duplicates exist. ' +
          'The duplicate headers must be renamed or removed from the DATA payload.',
        troubleshooting: [
          {
            id: '12_dup_rename',
            label: 'Rename or remove duplicate headers',
            description:
              'Use the Fix DATA SQL to rename duplicate headers to unique names, or delete the redundant entries from the DATA string. ' +
              'Once all headers are unique, reset PROCESSING_ERROR = 0.',
            action: 'run_sql',
          },
          {
            id: '12_dup_station',
            label: 'Coordinate a station-side fix',
            description:
              'A DATA-level fix clears the current buffer records but does not prevent future duplicates. ' +
              'Coordinate with the Controls team to ensure the station generates unique header names in every cycle.',
          },
        ],
      },
      {
        id: 'no_headers',
        label: 'No Column Headers in DATA String',
        description:
          'The DATA string contains no recognizable column headers — all header positions are empty or contain only numeric values. ' +
          'NexTrace cannot identify which columns the values belong to. ' +
          'Either configure the mapping manually by assigning a name to each position, or clear the DATA string so the station can resend the cycle with correct headers.',
        troubleshooting: [
          {
            id: '12_no_headers_manual',
            label: 'Add column names manually',
            description:
              'Define an expected column name for each position. The mapping will be created in TA_LINE_OPERATION_MAP using the names you provide. ' +
              'After executing the INSERT, reset PROCESSING_ERROR = 0 so the buffered records are reprocessed.',
            action: 'run_sql',
          },
          {
            id: '12_no_headers_clear',
            label: 'Clear the DATA string',
            description:
              'Set DATA = \'\' for all affected records in TA_BUFFER_TABLE. ' +
              'This discards the current buffered values — use only when the station will resend the cycle with correct headers.',
            action: 'run_sql',
          },
        ],
      },
      {
        id: 'trailing_empty_tokens',
        label: 'Trailing Empty Tokens in DATA String',
        description:
          'The DATA string contains the expected header/value pairs for mapped columns, but ends with one or more empty pairs ' +
          '(empty header + empty value, e.g. "H1,v1,H2,v2,,,"). ' +
          'These trailing tokens have no header name and no value — they are structural junk appended by the station, ' +
          'likely due to a fixed-length buffer that pads unused slots with commas. ' +
          'NexTrace treats them as unknown columns and raises Error 12. ' +
          'The fix is to trim the DATA string in TA_BUFFER_TABLE for all affected records (Step 1), ' +
          'then reset PROCESSING_ERROR so the records are reprocessed (Step 2). ' +
          'No changes to TA_LINE_OPERATION_MAP are needed — the real columns are already mapped correctly.',
        troubleshooting: [
          {
            id: '12_trailing_validate',
            label: 'Validate that all records in this variant have the same pattern',
            description:
              'Before trimming, run the COUNT validation query to confirm that every record in this variant ' +
              'ends with trailing commas or spaces (PATINDEX confirms). ' +
              'The Fix Error Wizard performs this check automatically and shows the confirmation rate. ' +
              'A rate below 100% means a small number of records may have a different structure — inspect those separately.',
          },
          {
            id: '12_trailing_trim',
            label: 'Step 1 — Trim trailing empty tokens from DATA',
            description:
              'Execute the generated UPDATE that strips trailing commas and spaces from the DATA field using: ' +
              'SET DATA = LEFT(DATA, LEN(DATA) - PATINDEX(\'%[^, ]%\', REVERSE(DATA)) + 1). ' +
              'The WHERE clause includes PATINDEX > 1 as a safety guard so only records that actually end with junk are modified. ' +
              'Variant discrimination (CHARINDEX on unique headers) is also applied so records from other variants are never touched.',
            action: 'run_sql',
          },
          {
            id: '12_trailing_reset',
            label: 'Step 2 — Reset PROCESSING_ERROR to 0',
            description:
              'After the DATA trim, set PROCESSING_ERROR = 0 for all affected records. ' +
              'NexTrace will reprocess them and — since the trailing tokens are gone — the headers will now match the existing mapping without error.',
            action: 'run_sql',
          },
          {
            id: '12_trailing_station',
            label: 'Coordinate a long-term fix with the Controls team',
            description:
              'Trimming the current buffer records resolves the backlog, but does not prevent the station from sending trailing commas in future cycles. ' +
              'Coordinate with Controls to identify why the station appends empty pairs and update the DATA string generation logic at the source.',
          },
        ],
      },
      {
        id: 'empty_headers',
        label: 'Unnamed Headers in DATA String',
        description:
          'The DATA string contains one or more pairs where the header is empty but the value is not ' +
          '(e.g. "H1,V1,,4.7,H3,V3" — the third pair has no column name). ' +
          'NexTrace cannot assign the value to any mapped column and raises Error 12. ' +
          'Each unnamed pair must be resolved individually: remove it from the DATA string ' +
          '(if the value is not relevant) or assign it a name and add the corresponding mapping ' +
          'in TA_LINE_OPERATION_MAP (if the value must persist in Traceability).',
        troubleshooting: [
          {
            id: '12_empty_validate',
            label: 'Validate how many records contain the empty-header pattern',
            description:
              'The Fix Error Wizard automatically runs a COUNT of records containing the ",,<value>" pattern ' +
              'to confirm how many records will be affected by the UPDATE. ' +
              'The green validation panel indicates that all records match the expected pattern. ' +
              'If the count is lower than the total, some record has a different structure that you should inspect manually.',
          },
          {
            id: '12_empty_action',
            label: 'Choose an action for each unnamed pair: remove or rename',
            description:
              'For each pair with an empty header, the wizard presents two options: ' +
              '"Remove pair" — executes REPLACE(DATA, \',,\' + value, \'\') to strip the pair from the DATA string. ' +
              '"Rename header" — executes REPLACE(DATA, \',,\' + value, \',\' + NewName + \',\' + value) ' +
              'to assign a name to the header and, additionally, generates an INSERT into TA_LINE_OPERATION_MAP ' +
              'so NexTrace recognizes the new column in future cycles. ' +
              'The entered name is automatically converted to uppercase with underscores (e.g. TORQUE_NM).',
            action: 'run_sql',
          },
          {
            id: '12_empty_reset',
            label: 'Reset PROCESSING_ERROR after running the fix',
            description:
              'After applying all the DATA UPDATEs (and the INSERT if applicable), ' +
              'run the final UPDATE that sets PROCESSING_ERROR = 0 for the affected records. ' +
              'NexTrace will reprocess the records; with the DATA string corrected and the mapping updated, ' +
              'Error 12 will no longer be raised for those records.',
            action: 'run_sql',
          },
        ],
      },
    ],
  },
  {
    code: 20,
    severity: 11,
    messageTemplate: 'RFID CONVERSION ERROR! [%s]',
    condition: 'TRY/CATCH during RFID decode — the parse function threw an exception.',
    params: '%s = ERROR_MESSAGE() from the catch block',
    category: 'rfid',
    troubleshooting: [
      {
        id: '20_read_error_message',
        label: 'Read the exception detail in ERROR_MESSAGE',
        description:
          'The error message stored in TA_BUFFER_TABLE.ERROR_MESSAGE contains the exact SQL Server exception from the RFID decode function. ' +
          'Query the affected records and read the message — it will point to either a conversion failure (invalid hex, unexpected length) ' +
          'or a NULL value where the RFID tag was expected.',
      },
      {
        id: '20_verify_rfid_format',
        label: 'Verify the RFID tag format matches the decode function expectations',
        description:
          'The NexTrace RFID decode function expects a specific byte layout and encoding (typically hex string of fixed length). ' +
          'Ask Controls to confirm the RFID reader is outputting the tag in the exact format the SP expects. ' +
          'A firmware update or reader configuration change may have altered the output format.',
      },
      {
        id: '20_reset',
        label: 'Reset PROCESSING_ERROR after the RFID issue is resolved',
        description:
          'Once the station starts sending valid RFID data, reset PROCESSING_ERROR = 0 on affected records. ' +
          'Records with already-corrupted RFID values may need to be cleared (DATA = \'\') if the original tag cannot be recovered.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 21,
    severity: 11,
    messageTemplate: 'DATA STRING(s) IS/ARE LONGER THAN ALLOWED <details> .',
    condition: 'A data value exceeds the allowed column length and truncation is not permitted.',
    params: 'Includes [DataName]:size for each offending field',
    category: 'data_format',
    troubleshooting: [
      {
        id: '21_identify_columns',
        label: 'Identify which columns exceed the allowed length',
        description:
          'The error message includes [DataName]:size pairs for every column that exceeded its limit. ' +
          'Read ERROR_MESSAGE from the affected TA_BUFFER_TABLE records to get the full list. ' +
          'Cross-reference with TA_LINE_OPERATION_MAP to see the maximum length configured for each column.',
      },
      {
        id: '21_update_mapping',
        label: 'Increase the allowed column size in TA_LINE_OPERATION_MAP',
        description:
          'If the data being sent is valid but the mapping column size is too restrictive, update the column definition in TA_LINE_OPERATION_MAP ' +
          'to allow the larger value. Confirm with ME that the longer values are expected and acceptable for the traceability table.',
        action: 'navigate_mapping',
      },
      {
        id: '21_station_truncate',
        label: 'Coordinate with Controls to truncate the value at the source',
        description:
          'If the station is sending more characters than the column should ever hold (sensor noise, encoding artifact, etc.), ' +
          'the Controls team should truncate or validate the value before writing it into the DATA string.',
      },
      {
        id: '21_reset',
        label: 'Reset PROCESSING_ERROR after resolving',
        description:
          'After updating the mapping or the station logic, reset PROCESSING_ERROR = 0 so the affected records are reprocessed.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 22,
    severity: 11,
    messageTemplate: 'NON-NUMERIC VALUE(s) <list> .',
    condition: 'A column marked as Numeric received a non-numeric value, and Prevent_NonNumeric = 1 with Status = 1.',
    params: 'List of data names that failed numeric validation',
    category: 'data_format',
    troubleshooting: [
      {
        id: '22_identify_columns',
        label: 'Identify which columns are receiving non-numeric values',
        description:
          'The error message lists every column name that failed numeric validation. ' +
          'Query TA_BUFFER_TABLE for the affected records and inspect the DATA string — find the header/value pairs ' +
          'for the listed columns to see what the station is actually sending (e.g., "PASS", "ERROR", "--", empty string).',
      },
      {
        id: '22_update_mapping_numeric',
        label: 'Disable the Numeric flag in TA_LINE_OPERATION_MAP if the column is not strictly numeric',
        description:
          'If the column legitimately receives text values (e.g., a status string like "PASS"), set Numeric = 0 in TA_LINE_OPERATION_MAP ' +
          'to remove the numeric constraint. Only do this if the traceability table column is typed as NVARCHAR, not FLOAT/INT.',
        action: 'navigate_mapping',
      },
      {
        id: '22_station_fix',
        label: 'Coordinate with Controls to send a numeric value',
        description:
          'If the column is genuinely numeric (torque, angle, force), the station is sending an unexpected string. ' +
          'Work with Controls to ensure the PLC sends the numeric result in a parseable format (e.g., "4.75" not "4,75" or "N/A").',
      },
      {
        id: '22_reset',
        label: 'Reset PROCESSING_ERROR after resolving',
        description:
          'After updating the mapping or fixing the station output, reset PROCESSING_ERROR = 0 so the affected records are reprocessed.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 40,
    severity: 11,
    messageTemplate: 'Missing UTT Description!',
    condition: 'Force_UTT_Check is enabled for the station and the UTT description is absent.',
    params: null,
    category: 'serial',
    troubleshooting: [
      {
        id: '40_check_group_config',
        label: 'Verify Force_UTT_Check in the station\'s LineGroup',
        description:
          'This error fires when the LineGroup for this station has Force_UTT_Check = 1 but the incoming record has no UTT description. ' +
          'In the Configurator, open the Group associated with this station and confirm whether UTT checking is intentionally required. ' +
          'If the station does not perform UTT tests, set Force_UTT_Check = 0 for the group.',
        action: 'navigate_mapping',
      },
      {
        id: '40_check_data_string',
        label: 'Confirm the UTT description column is present in the DATA string',
        description:
          'If Force_UTT_Check is correct (= 1), the station must include the UTT description field in the DATA payload. ' +
          'Inspect the DATA string of the affected records — the UTT column (typically the header configured for FTQ_DATA_UTT) must have a non-empty value. ' +
          'Coordinate with Controls to ensure the station sends the UTT description on every cycle.',
      },
      {
        id: '40_reset',
        label: 'Reset PROCESSING_ERROR after resolving',
        description:
          'After either disabling Force_UTT_Check or confirming the station sends the UTT description, ' +
          'reset PROCESSING_ERROR = 0 so affected buffer records are reprocessed.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 41,
    severity: 11,
    messageTemplate: 'Unknown status in FTQ_DATA_Result [Data%s: %s]',
    condition: 'The value read from FTQ_DATA_Result does not match any recognized status.',
    params: '%s = Data field number, %s = actual value received',
    category: 'ftq',
    troubleshooting: [
      {
        id: '41_read_received_value',
        label: 'Read which value the station sent',
        description:
          'The error message shows [Data{N}: {value}] — the field index and the exact string received. ' +
          'NexTrace accepts only the status values defined in the SP (typically numeric codes like 0, 1, or specific constants). ' +
          'Any other string (e.g., "OK", "NOK", "", null) triggers this error.',
      },
      {
        id: '41_check_ftq_mapping',
        label: 'Review the FTQ_DATA_Result column configuration in TA_LINE_OPERATION_MAP',
        description:
          'In Mapping Audit, open the mapping for this station and locate the column with FTQ_DATA_Result = 1. ' +
          'Confirm the column TYPE and that the station is sending a value the SP can evaluate. ' +
          'If the column is incorrectly flagged as FTQ, set FTQ_DATA_Result = 0 in TA_LINE_OPERATION_MAP.',
        action: 'navigate_mapping',
      },
      {
        id: '41_station_align',
        label: 'Align the station output with the expected FTQ status codes',
        description:
          'If the FTQ column is correct, coordinate with Controls so the station sends the exact numeric status NexTrace expects. ' +
          'A common mismatch: station sends "1"/"0" but NexTrace SP expects 1/0 as integer — verify type handling in the DATA string parsing.',
      },
      {
        id: '41_reset',
        label: 'Reset PROCESSING_ERROR after resolving',
        description:
          'After aligning the station output or updating the mapping, reset PROCESSING_ERROR = 0 on affected records.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 60,
    severity: 11,
    messageTemplate: 'Wrong serial length! [ Defined: ... ] <> <len>',
    condition: 'isValidSerial = 0 and no save-conditions apply — serial length does not match TA_ASSEMBLY_DEF definition.',
    params: 'Dynamic message with expected and actual lengths from TA_ASSEMBLY_DEF',
    category: 'serial',
    troubleshooting: [
      {
        id: '60_check_assembly_def',
        label: 'Verify serial length in TA_ASSEMBLY_DEF',
        description:
          'Check TA_ASSEMBLY_DEF for this assembly and confirm the defined serial length matches what the station is sending. ' +
          'The error message shows both the expected length (Defined) and the actual length received (<len>). ' +
          'Coordinate with the Controls team if the station is sending the wrong serial format.',
      },
      {
        id: '60_reset',
        label: 'Reset PROCESSING_ERROR to 0',
        description:
          'Once the root cause is resolved — either the station starts sending the correct serial length, or TA_ASSEMBLY_DEF is updated — ' +
          'reset PROCESSING_ERROR = 0 so the buffered records are reprocessed by NexTrace.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 80,
    severity: 11,
    messageTemplate: 'ERROR MOVING TO BUFFER DONE! [%s]',
    condition: 'CATCH while copying the row to TA_BUFFER_TABLE_DONE or deleting the original.',
    params: '%s = ERROR_MESSAGE()',
    category: 'buffer',
    troubleshooting: [
      {
        id: '80_read_error_message',
        label: 'Read the SQL exception detail',
        description:
          'Query TA_BUFFER_TABLE for records with PROCESSING_ERROR = 80 and read ERROR_MESSAGE. ' +
          'The exception comes from the CATCH block when NexTrace tries to INSERT the processed row into TA_BUFFER_TABLE_DONE ' +
          'and DELETE it from TA_BUFFER_TABLE. Common causes: disk space exhaustion, table lock timeout, or a schema mismatch between both tables.',
      },
      {
        id: '80_check_buffer_done',
        label: 'Verify TA_BUFFER_TABLE_DONE exists and is writable',
        description:
          'Confirm that TA_BUFFER_TABLE_DONE exists in the NexTrace database, has the same schema as TA_BUFFER_TABLE, ' +
          'and that the SQL Server service account has INSERT permission on it. ' +
          'If the table was recently altered or rebuilt, check that all columns still match.',
      },
      {
        id: '80_check_disk_space',
        label: 'Check SQL Server disk space and transaction log',
        description:
          'A full data disk or a full transaction log will cause any INSERT to fail with a write error. ' +
          'Verify free space on the SQL Server drives and check if the transaction log needs to be backed up or grown.',
      },
      {
        id: '80_reset',
        label: 'Reset PROCESSING_ERROR after the infrastructure issue is resolved',
        description:
          'Once disk space, permissions, or schema issues are fixed, set PROCESSING_ERROR = 0 on affected records ' +
          'so NexTrace retries the buffer-done move.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 81,
    severity: 11,
    messageTemplate: 'ERROR EXECUTING FTC QUERY! [%s]',
    condition: 'sp_executesql for the FTC query threw an exception.',
    params: '%s = ERROR_MESSAGE()',
    category: 'insert',
    troubleshooting: [
      {
        id: '81_read_error_message',
        label: 'Read the FTC exception detail',
        description:
          'Query TA_BUFFER_TABLE for PROCESSING_ERROR = 81 and read ERROR_MESSAGE. ' +
          'The FTC (First Time Cycle) query is built dynamically from TA_LINE_OPERATION_MAP columns flagged as FTC = 1. ' +
          'The exception typically indicates a type mismatch, a missing target FTC column, or a NULL constraint violation.',
      },
      {
        id: '81_check_ftc_mapping',
        label: 'Verify FTC column configuration in TA_LINE_OPERATION_MAP',
        description:
          'In Mapping Audit, identify all columns with FTC = 1 for this station\'s group. ' +
          'Confirm each column exists in the target FTC table and that its type matches the data the station is sending. ' +
          'A column recently added to the mapping but not yet added to the FTC target table is a common cause.',
        action: 'navigate_mapping',
      },
      {
        id: '81_reset',
        label: 'Reset PROCESSING_ERROR after fixing the FTC mapping or target table',
        description:
          'After correcting the column mapping or updating the FTC target table schema, set PROCESSING_ERROR = 0 on affected records.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 82,
    severity: 11,
    messageTemplate: 'CRITICAL ERROR (Empty @strsql)',
    condition: 'The dynamic INSERT SQL string is empty before execution — indicates a critical upstream failure.',
    params: null,
    category: 'insert',
    troubleshooting: [
      {
        id: '82_check_mapping_status',
        label: 'Verify at least one column in the mapping is active (Status = 1)',
        description:
          'NexTrace builds the INSERT SQL by iterating TA_LINE_OPERATION_MAP columns with Status = 1. ' +
          'If no column has Status = 1 for this group, the generated SQL string is empty and this error is raised. ' +
          'In Mapping Audit, confirm the station has at least one enabled column in its mapping.',
        action: 'navigate_mapping',
      },
      {
        id: '82_check_group_assignment',
        label: 'Confirm the station is assigned to the correct group',
        description:
          'If the station\'s id_GROUP in TA_LINE_OPERATION points to a group with no mapping or a wrong group, ' +
          'NexTrace will find zero active columns and produce an empty SQL. ' +
          'Verify id_GROUP matches the group that has the complete mapping for this station\'s data.',
        action: 'navigate_mapping',
      },
      {
        id: '82_reset',
        label: 'Reset PROCESSING_ERROR after fixing the mapping',
        description:
          'After enabling the correct columns or reassigning the station to the correct group, ' +
          'set PROCESSING_ERROR = 0 so affected records are reprocessed.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 83,
    severity: 11,
    messageTemplate: 'CRITICAL ERROR ON INSERT INTO _TRACEABILITY [%s]',
    condition: 'CATCH on dynamic EXEC inserting into _TRACEABILITY table.',
    params: '%s = ERROR_MESSAGE()',
    category: 'insert',
    troubleshooting: [
      {
        id: '83_read_error_message',
        label: 'Read the INSERT exception detail',
        description:
          'Query TA_BUFFER_TABLE for PROCESSING_ERROR = 83 and read ERROR_MESSAGE. ' +
          'Common causes: a column in the generated INSERT does not exist in the _TRACEABILITY table (schema drift), ' +
          'a NOT NULL constraint is receiving NULL, a value exceeds the target column size, or a UNIQUE constraint violation on a serial number.',
      },
      {
        id: '83_compare_schemas',
        label: 'Compare the mapping columns against the _TRACEABILITY table schema',
        description:
          'Every column in TA_LINE_OPERATION_MAP with Status = 1 maps to a column in _TRACEABILITY. ' +
          'If the _TRACEABILITY table was altered (column renamed, dropped, or type changed) without updating the mapping, the INSERT will fail. ' +
          'Run a schema comparison and align TA_LINE_OPERATION_MAP with the current _TRACEABILITY schema.',
        action: 'navigate_mapping',
      },
      {
        id: '83_check_null_constraints',
        label: 'Check for NOT NULL violations',
        description:
          'If the error message mentions "Cannot insert the value NULL", a column defined as NOT NULL in _TRACEABILITY ' +
          'is receiving NULL — either the station did not send that value or the DATA string token was empty. ' +
          'Either allow NULL in the target table or ensure the station always sends a value for that column.',
      },
      {
        id: '83_reset',
        label: 'Reset PROCESSING_ERROR after resolving the schema or data issue',
        description:
          'After correcting the schema or the mapping, set PROCESSING_ERROR = 0 on affected records.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 84,
    severity: 11,
    messageTemplate: 'CRITICAL ERROR ON INSERT INTO _TRACEABILITY_EXT [%s]',
    condition: 'CATCH on insert into _TRACEABILITY_EXT; the previously inserted _TRACEABILITY row is deleted on rollback.',
    params: '%s = ERROR_MESSAGE()',
    category: 'insert',
    troubleshooting: [
      {
        id: '84_read_error_message',
        label: 'Read the _TRACEABILITY_EXT exception detail',
        description:
          'Query TA_BUFFER_TABLE for PROCESSING_ERROR = 84 and read ERROR_MESSAGE. ' +
          'The _TRACEABILITY row was already inserted and then rolled back — no partial data is left. ' +
          'The failure is isolated to the EXT table insert. Common causes: missing table, wrong schema, FK constraint to _TRACEABILITY violated during rollback.',
      },
      {
        id: '84_verify_ext_table',
        label: 'Confirm _TRACEABILITY_EXT exists and has the expected schema',
        description:
          'Verify that the _TRACEABILITY_EXT table exists in the target database. ' +
          'If it was recently created, confirm its columns match what NexTrace expects to insert. ' +
          'If the table does not exist, coordinate with DBA to create it or disable the EXT insert in the SP configuration.',
      },
      {
        id: '84_check_fk',
        label: 'Check foreign key constraints on _TRACEABILITY_EXT',
        description:
          'If _TRACEABILITY_EXT has a FK to _TRACEABILITY and the _TRACEABILITY insert was rolled back before the FK lookup, ' +
          'the FK violation will cause a cascade failure. Confirm the FK is deferred or that the rollback order is correct in the SP.',
      },
      {
        id: '84_reset',
        label: 'Reset PROCESSING_ERROR after resolving',
        description:
          'Once the _TRACEABILITY_EXT schema or FK issue is fixed, set PROCESSING_ERROR = 0 so NexTrace retries both inserts from scratch.',
        action: 'run_sql',
      },
    ],
  },
  {
    code: 85,
    severity: 11,
    messageTemplate: 'ERROR ON GENEALOGY ASSEMBLY FUNCTION [%s]',
    condition: 'CATCH inside the assembly genealogy transaction block — triggers rollback.',
    params: "%s = ERROR_MESSAGE() + ' (LINE:' + ERROR_LINE() + ')'",
    category: 'insert',
    troubleshooting: [
      {
        id: '85_read_error_message',
        label: 'Read the exception and line number from ERROR_MESSAGE',
        description:
          'Query TA_BUFFER_TABLE for PROCESSING_ERROR = 85 and read ERROR_MESSAGE — it includes both the exception text and the SP line number. ' +
          'Genealogy errors typically occur when a serial number cannot be linked to its parent assembly ' +
          '(parent not found, wrong assembly type, circular genealogy reference, or the assembly record was not yet created).',
      },
      {
        id: '85_check_parent_serial',
        label: 'Verify the parent serial exists in the assembly genealogy',
        description:
          'If the error references a missing parent: confirm the parent serial was already processed and exists in the genealogy table ' +
          'before this child record was buffered. If the parent arrived out of order, the child record must wait or be reprocessed after the parent is inserted.',
      },
      {
        id: '85_check_assembly_def',
        label: 'Verify TA_ASSEMBLY_DEF configuration for this assembly',
        description:
          'Confirm that the assembly being processed has a correct MainSerial definition and that the parent assembly relationship in TA_ASSEMBLY_DEF ' +
          'matches the data the station is sending. A wrong Parent or MainSerial = 1 on the wrong node breaks genealogy linking.',
        action: 'navigate_mapping',
      },
      {
        id: '85_reset',
        label: 'Reset PROCESSING_ERROR after resolving the genealogy issue',
        description:
          'After the parent serial is available or the assembly configuration is corrected, ' +
          'set PROCESSING_ERROR = 0 on affected records so NexTrace retries the full genealogy transaction.',
        action: 'run_sql',
      },
    ],
  },
];

export const ERROR_CATALOG_MAP = new Map<number, TraceErrorEntry>(
  TRACE_ERROR_CATALOG.map(e => [e.code, e])
);

export const CATEGORY_LABELS: Record<ErrorCategory, string> = {
  data_format: 'Data Format',
  mapping:     'Mapping',
  serial:      'Serial Validation',
  ftq:         'FTQ',
  insert:      'Insert / Critical',
  buffer:      'Buffer Move',
  rfid:        'RFID',
};
