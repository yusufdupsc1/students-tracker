import { describe, it, expect } from 'vitest'
import { CLASS_LIST, CLASS_NAMES, MAX_CLASS_ID, className } from './classes'

describe('classes (primary school scope: 1–5)', () => {
  it('supports exactly classes 1 to 5', () => {
    expect(CLASS_LIST).toEqual([1, 2, 3, 4, 5])
    expect(MAX_CLASS_ID).toBe(5)
  })

  it('has Bengali display names for every supported class', () => {
    for (const id of CLASS_LIST) {
      expect(CLASS_NAMES[id]).toBeTruthy()
      expect(className(id)).toBe(CLASS_NAMES[id])
    }
  })

  it('falls back gracefully for out-of-range ids', () => {
    expect(className(0)).toBe('ক্লাস 0')
    expect(className(99)).toBe('ক্লাস 99')
  })
})
