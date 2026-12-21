import type { ProcessDatabase } from '../../domain/processMonitor';

interface ProcessDatabaseBadgesProps {
  databases: readonly ProcessDatabase[];
}

export default function ProcessDatabaseBadges({ databases }: ProcessDatabaseBadgesProps) {
  return databases.map(database => (
    <span key={database} className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
      {database}
    </span>
  ));
}
