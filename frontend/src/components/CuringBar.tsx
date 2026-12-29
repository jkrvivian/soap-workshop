import { Batch } from "../types/type";
import { daysBetween, today } from "../utils/format";

export function CuringBar({ batch }: { batch: Batch }) {
  const left = daysBetween(today(), batch.ready_on!);
  const done =
    batch.cure_days === 0
      ? 1
      : Math.min(1, Math.max(0, 1 - left / batch.cure_days));
  return (
    <span className="flex items-center gap-3 text-sm text-soap-accent mt-1">
      <span className="h-2 flex-1 max-w-48 bg-stone-200 rounded-full overflow-hidden">
        <span
          className="block h-full bg-soap-wood"
          style={{ width: `${done * 100}%` }}
        />
      </span>
      {left > 0 ? `剩 ${left} 天` : "熟成完畢"}
    </span>
  );
}
