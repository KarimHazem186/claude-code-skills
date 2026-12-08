# Mug Shop

Small shop for printed mugs (Egypt). Prices are in EGP.

## Pricing rules (agreed with the owner)
- Prices are stored in piastres (1 EGP = 100 piastres) in the database.
- Coupons are either a percentage (`percent`) or a fixed amount in piastres (`amount`).
- The coupon is applied to the subtotal **before** VAT.
- VAT is 14%, rounded to the nearest piastre.
- The total can never be below 0.
- Shipping is 5000 piastres (50 EGP), free when the subtotal before the coupon is 100000 piastres (1000 EGP) or more.
