import { ReactNode } from "react";
import { Filter } from "lucide-react";

interface FilterButtonProps {
  label: string;
  icon?: ReactNode;
  isActive: boolean;
  onClick: () => void;
}

export function FilterButton({
  label,
  icon,
  isActive,
  onClick,
}: FilterButtonProps) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold transition-all whitespace-nowrap ${
        isActive
          ? "bg-soap-wood text-white shadow-sm"
          : "bg-white border border-stone-200 text-soap-accent hover:border-soap-wood"
      }`}
    >
      {label === "全部" ? <Filter size={14} /> : icon}
      {label}
    </button>
  );
}
