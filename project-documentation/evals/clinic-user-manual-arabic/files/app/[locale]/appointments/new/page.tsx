import { getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { createAppointment } from './actions';

export default async function NewAppointmentPage() {
  await requireRole(['ADMIN', 'RECEPTION']);
  const t = await getTranslations('appointments');
  return (
    <form action={createAppointment}>
      <h1>{t('new')}</h1>
      <label>{t('patient')}<select name="patientId" required /></label>
      <label>{t('doctor')}<select name="doctorId" required /></label>
      <label>{t('date')}<input type="date" name="day" required /></label>
      <label>{t('slot')}<select name="slot" required /></label>
      <label>{t('visitType')}
        <select name="visitType">
          <option value="first">{t('visitTypes.first')}</option>
          <option value="followUp">{t('visitTypes.followUp')}</option>
        </select>
      </label>
      <label>{t('notes')}<textarea name="notes" maxLength={300} /></label>
      <button type="submit">{t('save')}</button>
    </form>
  );
}
