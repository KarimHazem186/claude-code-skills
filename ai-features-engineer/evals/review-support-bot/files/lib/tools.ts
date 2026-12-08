import { db } from '@/lib/db';
import { refundTicket } from '@/lib/payments';

export const tools = [
  { name: 'get_my_tickets', description: 'List the current user\'s tickets', input_schema: { type: 'object', properties: {} } },
  { name: 'refund_ticket', description: 'Refund a ticket by id', input_schema: { type: 'object', properties: { ticketId: { type: 'string' } }, required: ['ticketId'] } },
];

export async function runTool(name: string, input: any, userId: string) {
  if (name === 'get_my_tickets') return db.ticket.findMany({ where: { userId } });
  if (name === 'refund_ticket') return refundTicket(input.ticketId); // any ticket id, refunded immediately
  return { error: 'unknown tool' };
}
