import { Cpu } from 'lucide-react';
import { useServerHealthViewModel } from '../viewmodels/useServerHealthViewModel';
import CpuChart from './CpuChart';
import KpiCard from './KpiCard';

export default function ServerCpuKpi() {
  const { snapshot, latestCpu, loading, error } = useServerHealthViewModel();
  const reading = error ? null : latestCpu;

  return (
    <KpiCard label="Server CPU" value={reading ? `${reading.host_percent}%` : '—'} icon={<Cpu className="h-5 w-5" />}>
      <div className="flex h-[27px] min-w-0 items-center px-0.5">
        {reading && snapshot?.cpu ? (
          <CpuChart samples={snapshot.cpu} sampledAt={snapshot.sampled_at} compact />
        ) : (
          <p className="text-[10px] text-neutral-500 dark:text-neutral-400">{loading && !snapshot && !error ? 'Loading…' : 'CPU unavailable'}</p>
        )}
      </div>
    </KpiCard>
  );
}
