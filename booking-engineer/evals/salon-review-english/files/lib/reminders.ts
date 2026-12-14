type ReminderBooking = { id: number; startsAt: Date; customerPhone: string; customerName: string };

// Sends a WhatsApp reminder 24 hours before the appointment.
export function scheduleReminder(booking: ReminderBooking) {
  const delay = booking.startsAt.getTime() - 24 * 60 * 60 * 1000 - Date.now();
  if (delay <= 0) return;
  setTimeout(async () => {
    await fetch(process.env.WHATSAPP_API_URL!, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: booking.customerPhone,
        text: `Reminder: your appointment is tomorrow at ${booking.startsAt.toLocaleTimeString()}`,
      }),
    });
  }, delay);
}
