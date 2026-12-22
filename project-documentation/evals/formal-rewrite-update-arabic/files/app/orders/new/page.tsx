import { getTranslations } from 'next-intl/server';
import { FLAGS } from '@/lib/flags';
import { createOrder } from './actions';

export default async function NewOrderPage() {
  const t = await getTranslations('orders');
  return (
    <form action={createOrder}>
      <h1>{t('new')}</h1>
      <label>{t('customer')}<select name="customerId" required /></label>
      <button type="button">{t('addCustomer')}</button>
      <fieldset>
        <legend>{t('items')}</legend>
        <button type="button">{t('addItem')}</button>
      </fieldset>
      <label>{t('pickupAt')}<input type="datetime-local" name="pickupAt" required /></label>
      {/* Added in 1.1.0: payment method is required; PREPAID also needs the deposit amount */}
      <label>{t('paymentMethod')}
        <select name="paymentMethod" required>
          <option value="CASH">{t('paymentMethods.CASH')}</option>
          <option value="CARD">{t('paymentMethods.CARD')}</option>
          <option value="PREPAID">{t('paymentMethods.PREPAID')}</option>
        </select>
      </label>
      <label>{t('deposit')}<input type="number" name="deposit" min={0} /></label>
      <button type="submit">{t('approve')}</button>
      {FLAGS.whatsappReceipt && <button type="button">{t('sendWhatsapp')}</button>}
    </form>
  );
}
