import { writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { TRACE_ERROR_CATALOG } from '../src/domain/traceErrorCatalog';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(__dirname, '../../backend/scripts/trace_error_catalog.json');
writeFileSync(outPath, JSON.stringify(TRACE_ERROR_CATALOG, null, 2), 'utf-8');
console.log(`Exported ${TRACE_ERROR_CATALOG.length} entries to ${outPath}`);
