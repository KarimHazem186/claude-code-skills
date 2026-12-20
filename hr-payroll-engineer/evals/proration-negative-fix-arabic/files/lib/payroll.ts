type Emp = { hireDate: Date; exitDate: Date | null; salaryPiasters: number };

// gross pay for the month in piasters
export function grossPay(emp: Emp, year: number, month: number, worked: number, unpaidAbsence: number): number {
  const daily = emp.salaryPiasters / 30;
  const joinedThisMonth = emp.hireDate.getUTCFullYear() === year && emp.hireDate.getUTCMonth() + 1 === month;
  const leftThisMonth = emp.exitDate && emp.exitDate.getUTCFullYear() === year && emp.exitDate.getUTCMonth() + 1 === month;
  if (joinedThisMonth || leftThisMonth) {
    return Math.round(daily * worked);
  }
  return emp.salaryPiasters - Math.round(daily * unpaidAbsence);
}

export function netPay(gross: number, loanInstallment: number, otherDeductions: number): number {
  return gross - loanInstallment - otherDeductions;
}
