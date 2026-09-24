import { describe, it, expect } from 'vitest'
import { sanitizeReturnUrl, getAppRouteTitle } from './navigation'

describe('sanitizeReturnUrl', () => {
  it('allows valid internal paths with query parameters and hashes', () => {
    expect(sanitizeReturnUrl('/app')).toBe('/app')
    expect(sanitizeReturnUrl('/app/roster?classId=2')).toBe('/app/roster?classId=2')
    expect(sanitizeReturnUrl('/app/report-card?class=3&roll=5&term=term2')).toBe(
      '/app/report-card?class=3&roll=5&term=term2'
    )
    expect(sanitizeReturnUrl('/app/settings#danger-zone')).toBe('/app/settings#danger-zone')
    expect(sanitizeReturnUrl('/')).toBe('/')
  })

  it('rejects external URLs with absolute schemes', () => {
    expect(sanitizeReturnUrl('https://evil.com')).toBe('/app')
    expect(sanitizeReturnUrl('http://evil.com/app')).toBe('/app')
    expect(sanitizeReturnUrl('ftp://evil.com')).toBe('/app')
    expect(sanitizeReturnUrl('file:///etc/passwd')).toBe('/app')
  })

  it('rejects protocol-relative URLs (//)', () => {
    expect(sanitizeReturnUrl('//evil.com')).toBe('/app')
    expect(sanitizeReturnUrl('//evil.com/app/report-card')).toBe('/app')
    expect(sanitizeReturnUrl('///evil.com')).toBe('/app')
  })

  it('rejects backslash obfuscation (/\ or \)', () => {
    expect(sanitizeReturnUrl('/\\evil.com')).toBe('/app')
    expect(sanitizeReturnUrl('\\evil.com')).toBe('/app')
    expect(sanitizeReturnUrl('/app\\something')).toBe('/app')
  })

  it('rejects script execution schemes (javascript:, data:, vbscript:)', () => {
    expect(sanitizeReturnUrl('javascript:alert(1)')).toBe('/app')
    expect(sanitizeReturnUrl('javascript:void(0)')).toBe('/app')
    expect(sanitizeReturnUrl('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==')).toBe('/app')
  })

  it('rejects URLs attempting to escape to non-app routes', () => {
    expect(sanitizeReturnUrl('/admin')).toBe('/app')
    expect(sanitizeReturnUrl('/api/internal')).toBe('/app')
  })

  it('falls back to custom fallback if provided', () => {
    expect(sanitizeReturnUrl('https://evil.com', '/app/roster')).toBe('/app/roster')
    expect(sanitizeReturnUrl(null, '/app/search')).toBe('/app/search')
    expect(sanitizeReturnUrl('', '/app/settings')).toBe('/app/settings')
  })

  it('handles null, undefined, empty, or whitespace-only targets safely', () => {
    expect(sanitizeReturnUrl(null)).toBe('/app')
    expect(sanitizeReturnUrl(undefined)).toBe('/app')
    expect(sanitizeReturnUrl('')).toBe('/app')
    expect(sanitizeReturnUrl('   ')).toBe('/app')
    expect(sanitizeReturnUrl('/app\n/evil')).toBe('/app')
    expect(sanitizeReturnUrl('/app\r\nevil')).toBe('/app')
  })
})

describe('getAppRouteTitle', () => {
  it('returns appropriate Bengali labels for routes', () => {
    expect(getAppRouteTitle('/app')).toBe('ড্যাশবোর্ড (FLN ককপিট)')
    expect(getAppRouteTitle('/app/report-card')).toBe('ফলাফল কার্ড')
    expect(getAppRouteTitle('/app/roster')).toBe('শ্রেণি তালিকা')
    expect(getAppRouteTitle('/app/marks-entry')).toBe('স্প্রেডশিট নম্বর এন্ট্রি')
    expect(getAppRouteTitle('/app/rubrics')).toBe('বেইজলাইন রুব্রিক্স এন্ট্রি')
    expect(getAppRouteTitle('/app/unknown-subroute')).toBe('স্কুল ম্যানেজমেন্ট')
  })
})
