/**
 * Whether a timestamp falls within a range of local calendar days, both
 * included. Bounds use the "YYYY-MM-DD" format of date inputs; empty means open.
 */
export function isInDayRange(
  timestamp: string,
  startDay: string,
  endDay: string,
): boolean {
  const time = new Date(timestamp);
  // Without a time, Date reads "YYYY-MM-DD" as UTC, not as a local day.
  if (startDay && time < new Date(`${startDay}T00:00:00`)) return false;
  if (endDay) {
    const dayAfter = new Date(`${endDay}T00:00:00`);
    dayAfter.setDate(dayAfter.getDate() + 1);
    if (time >= dayAfter) return false;
  }
  return true;
}
