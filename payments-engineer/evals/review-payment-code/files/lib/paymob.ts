// Builds the Unified Checkout URL. The public key is meant to be public.
export function checkoutUrl(clientSecret: string) {
  return `https://accept.paymob.com/unifiedcheckout/?publicKey=${process.env.NEXT_PUBLIC_PAYMOB_PUBLIC_KEY}&clientSecret=${clientSecret}`;
}
