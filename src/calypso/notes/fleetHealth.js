// Float status from how long since it last reported. Argo floats
// report every 10 days, so the limits are multiples of that.
const CYCLE_DAYS = 10;
const OK_THRESHOLD_DAYS = CYCLE_DAYS * 1.5;   // 15 days: a short delay is normal
const OVERDUE_THRESHOLD_DAYS = CYCLE_DAYS * 3; // 30 days: three missed cycles

export function getFleetStatus(float, now = new Date()) {
  const lastReport = new Date(float.time);
  const daysSince = Math.floor((now - lastReport) / (1000 * 60 * 60 * 24));

  let status;
  if (daysSince <= OK_THRESHOLD_DAYS) status = 'reporting on schedule';
  else if (daysSince <= OVERDUE_THRESHOLD_DAYS) status = 'overdue';
  else status = 'gone quiet';

  return { daysSince, status };
}
