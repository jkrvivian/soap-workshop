import { daysBetween, today } from "../utils/format";

/** Warn this many days before a material expires. */
export const EXPIRY_WARNING_DAYS = 30;

export const isExpiring = (expiresOn: string | null) =>
  expiresOn !== null && daysBetween(today(), expiresOn) <= EXPIRY_WARNING_DAYS;

export function ExpiryLabel({ expiresOn }: { expiresOn: string | null }) {
  if (!expiresOn) return <span className="text-soap-accent">未記錄</span>;
  const left = daysBetween(today(), expiresOn);
  if (left < 0)
    return (
      <span className="text-red-600 font-bold">
        {expiresOn}（已過期 {-left} 天）
      </span>
    );
  return (
    <span
      className={
        isExpiring(expiresOn) ? "text-orange-700 font-bold" : undefined
      }
    >
      {expiresOn}
      {isExpiring(expiresOn) && `（剩 ${left} 天）`}
    </span>
  );
}
