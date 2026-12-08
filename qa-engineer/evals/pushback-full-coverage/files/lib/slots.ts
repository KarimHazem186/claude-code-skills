// Clinic works 10:00-18:00 Cairo time, 30-minute slots, closed on Friday.
export function availableSlots(day: Date, booked: string[]): string[] {
  if (day.getDay() === 5) return [];
  const slots: string[] = [];
  for (let h = 10; h < 18; h++) for (const m of [0, 30]) {
    const s = `${String(h).padStart(2, '0')}:${m === 0 ? '00' : '30'}`;
    if (!booked.includes(s)) slots.push(s);
  }
  return slots;
}
