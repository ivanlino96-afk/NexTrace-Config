import type { WizardAnalysisStatus } from '../../domain/entities';

interface WizardErrorProgress {
  label: string;
  detail: string;
  tone: 'active' | 'waiting' | 'interrupted';
  records?: { checked: number; total: number; percent: number };
}

export function describeWizardErrorProgress(
  status: WizardAnalysisStatus | null, code: number, interrupted: boolean, paused: boolean,
): WizardErrorProgress | null {
  if (!status || status.error_code !== code || status.state === 'done') return null;
  if (interrupted || status?.state === 'error') {
    return { label: 'Analysis interrupted', detail: 'Use Resume analysis above to continue.', tone: 'interrupted' };
  }
  if (paused) {
    return { label: 'Analysis paused', detail: 'Resume from the Process Monitor to continue.', tone: 'waiting' };
  }
  if (status.state === 'queued') {
    return { label: 'Starting analysis', detail: 'Preparing to scan records for this error.', tone: 'waiting' };
  }
  const { phase, processed = 0, total = 0 } = status.progress;
  if (phase === 'fetch') {
    if (!total) {
      return { label: 'Checking the buffer', detail: 'There were no active records for this error when the analysis started.', tone: 'active' };
    }
    if (!processed) {
      return {
        label: 'Reading records',
        detail: `Receiving the first batch from SQL Server · ${total.toLocaleString()} records to scan.`,
        tone: 'active',
        records: { checked: 0, total, percent: 0 },
      };
    }
    return {
      label: 'Analyzing records',
      detail: `${processed.toLocaleString()} of ${total.toLocaleString()} checked · ${Math.max(0, total - processed).toLocaleString()} records left to scan.`,
      tone: 'active',
      records: { checked: processed, total, percent: Math.min(100, Math.floor(processed / total * 100)) },
    };
  }
  if (phase === 'merge') {
    return { label: 'Combining variants', detail: 'The record scan is complete. The Wizard is combining matching layouts.', tone: 'active' };
  }
  if (phase === 'mapping') {
    return { label: 'Checking station mappings', detail: 'The Wizard is comparing the detected layouts with their station mappings.', tone: 'active' };
  }
  if (phase === 'finalize') {
    return {
      label: 'Preparing variants for review',
      detail: `${processed.toLocaleString()} of ${total.toLocaleString()} groups checked · ${Math.max(0, total - processed).toLocaleString()} groups left.`,
      tone: 'active',
    };
  }
  return { label: 'Counting records to analyze', detail: 'The Wizard is sizing this error group before scanning DATA.', tone: 'active' };
}
