// Logger for billing events: never logs raw contact details.
export function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}

export function logBilling(event: string, data: { paymentId: string; userId: string; email: string; amountPiastres: number }) {
  console.info(JSON.stringify({ event, paymentId: data.paymentId, userId: data.userId, email: maskEmail(data.email), amount: data.amountPiastres }));
}
