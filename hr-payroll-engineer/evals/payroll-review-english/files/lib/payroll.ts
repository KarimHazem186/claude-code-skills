import { annualTax } from './tax';

export function calculatePayslip(salary: number, daysWorked: number, bonus: number) {
  // prorate for joiners, leavers and absence
  const earned = (salary / 30) * daysWorked;
  const gross = earned + bonus;
  // monthly tax = annual tax on this month x 12, divided by 12
  const tax = annualTax(gross * 12) / 12;
  const net = gross - tax;
  return {
    gross: Number(gross.toFixed(2)),
    tax: Number(tax.toFixed(2)),
    net: Math.round(net * 100) / 100,
  };
}
