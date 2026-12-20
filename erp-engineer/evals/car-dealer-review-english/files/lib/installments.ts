// Split what is left after the down payment into equal monthly installments.
export function buildInstallments(remainingEgp: number, months: number, firstDue: Date) {
  const each = Number((remainingEgp / months).toFixed(2));
  const rows: { seq: number; amount: number; dueDate: Date }[] = [];
  const due = new Date(firstDue);
  for (let i = 1; i <= months; i++) {
    rows.push({ seq: i, amount: each, dueDate: new Date(due) });
    due.setMonth(due.getMonth() + 1);
  }
  return rows;
}
