// Build a monthly schedule: equal parts, first due one month after the start date.
export function buildSchedule(total: number, months: number, startDate: Date) {
  const amount = Number((total / months).toFixed(2));
  const rows: { seq: number; amount: number; dueDate: Date }[] = [];
  let due = new Date(startDate);
  for (let i = 1; i <= months; i++) {
    due = new Date(due);
    due.setMonth(due.getMonth() + 1);
    rows.push({ seq: i, amount, dueDate: due });
  }
  return rows;
}
