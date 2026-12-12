import { describe, expect, it } from 'vitest'
import en from './locales/en.json'
import te from './locales/te.json'
import hi from './locales/hi.json'

function flattenedKeys(value: unknown, parent = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return parent ? [parent] : []
  return Object.entries(value).flatMap(([key, child]) => flattenedKeys(child, parent ? `${parent}.${key}` : key)).sort()
}

describe('locale resources', () => {
  it('keep English, Telugu and Hindi translation keys in sync', () => {
    const english = flattenedKeys(en)
    expect(flattenedKeys(te)).toEqual(english)
    expect(flattenedKeys(hi)).toEqual(english)
  })

  it('provides a localized payment metric label in all supported languages', () => {
    expect(en.dashboard.paymentsDue).toBe('Payments due')
    expect(te.dashboard.paymentsDue).toBe('చెల్లించాల్సిన చెల్లింపులు')
    expect(hi.dashboard.paymentsDue).toBe('देय भुगतान')
  })

  it('provides clean trading, transport and shipment translations across all languages', () => {
    expect(en.trading.arrangeOrTrackTransport).toBe('Arrange or track transport')
    expect(hi.trading.arrangeOrTrackTransport).toBe('परिवहन तय करें या ट्रैक करें')
    expect(te.trading.arrangeOrTrackTransport).toBe('రవాణా ఏర్పాటు చేయండి లేదా ట్రాక్ చేయండి')

    expect(en.transport.servesPickupAndDestination).toBe('Serves pickup & destination')
    expect(hi.transport.servesPickupAndDestination).toBe('पिकअप और गंतव्य दोनों में सेवा')
    expect(te.transport.servesPickupAndDestination).toBe('పికప్ మరియు గమ్యం రెండింటికీ సేవ')

    expect(en.shipment.checkpointsTitle).toBe('Verification checkpoints')
    expect(hi.shipment.checkpointsTitle).toBe('सत्यापन चरण')
    expect(te.shipment.checkpointsTitle).toBe('ధృవీకరణ దశలు')

    for (const section of ['trading', 'transport', 'shipment'] as const) {
      expect(JSON.stringify(hi[section])).not.toContain('??')
      expect(JSON.stringify(te[section])).not.toContain('??')
    }
  })

  it('contains no corrupted question-mark sequences in any locale file', () => {
    for (const [name, bundle] of Object.entries({ en, hi, te })) {
      expect(JSON.stringify(bundle), `${name}.json contains corrupted ??`).not.toContain('??')
    }
  })
})
