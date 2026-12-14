// Egypt is UTC+2.
export const CAIRO_OFFSET_MS = 2 * 60 * 60 * 1000;

// starts_at comes back from pg as a Date holding the Cairo wall clock as if it were UTC.
// Turn it into the real instant, then format it for Cairo.
export function formatCairo(d: Date) {
  const instant = new Date(d.getTime() - CAIRO_OFFSET_MS);
  return instant.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
}

// "Now" as Cairo wall-clock time, to compare with starts_at.
export function nowInCairo() {
  return new Date(Date.now() + CAIRO_OFFSET_MS);
}
