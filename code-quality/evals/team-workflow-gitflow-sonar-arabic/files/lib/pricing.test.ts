import { describe, it, expect } from 'vitest'
import { price } from './pricing'

describe('price', () => {
  it('charges base price per month', () => {
    expect(price({ base: 100 }, 1)).toBe('100.00')
  })
  it('gives 10% off for 6 months', () => {
    expect(price({ base: 100 }, 6)).toBe('540.00')
  })
})
