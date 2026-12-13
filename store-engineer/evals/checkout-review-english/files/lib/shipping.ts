// Shipping fees by governorate, in piasters. Confirmed with the owner 2026-11.
const ZONES = {
  greater_cairo: { fee: 5000, governorates: ['cairo', 'giza', 'qalyubia'] },
  delta_canal: { fee: 6500, governorates: ['alexandria', 'gharbia', 'dakahlia', 'sharqia', 'monufia', 'beheira', 'kafr_el_sheikh', 'damietta', 'port_said', 'ismailia', 'suez'] },
  upper_egypt: { fee: 8500, governorates: ['faiyum', 'beni_suef', 'minya', 'asyut', 'sohag', 'qena', 'luxor', 'aswan'] },
  remote: { fee: 12000, governorates: ['red_sea', 'new_valley', 'matrouh', 'north_sinai', 'south_sinai'] },
} as const;

export const FREE_SHIPPING_OVER = 200000; // 2,000 EGP

export function shippingFeeFor(governorate: string, subtotalAfterDiscount: number): number {
  const zone = Object.values(ZONES).find((z) => (z.governorates as readonly string[]).includes(governorate));
  if (!zone) throw new Error('UNKNOWN_GOVERNORATE');
  return subtotalAfterDiscount >= FREE_SHIPPING_OVER ? 0 : zone.fee;
}
