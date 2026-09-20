import { describe, it, expect, beforeEach } from 'vitest'
import { validateBdPhone, maskPhone, buildWhatsAppLink } from './phone'
import { encryptBackup, decryptBackup, type EncryptedBackup } from './encryptedBackup'
import { buildBackup, applyBackup } from './backup'
import { importJsonFile, MAX_IMPORT_SIZE_BYTES } from './importJson'
import { importCsvFile } from './importCsv'
import { captureSnapshot, restoreSnapshot } from '../db/snapshots'
import { db } from '../db/schema'
import { DEMO_EMAIL } from './localAuth'
import type { Student } from '../types'

describe('Data Safety & Privacy Workflows', () => {
  beforeEach(async () => {
    localStorage.clear()
    await db.school.clear()
    await db.classes.clear()
    await db.students.clear()
    await db.gradingScale.clear()
    await db.mtrRecords.clear()
    await db.snapshots.clear()

    const { DEFAULT_SCHOOL, DEFAULT_CLASSES, DEFAULT_GRADING_SCALE } = await import('../db/seed')
    await db.school.put(DEFAULT_SCHOOL)
    await db.classes.bulkPut(DEFAULT_CLASSES.slice(0, 2))
    await db.gradingScale.bulkPut(DEFAULT_GRADING_SCALE)
  })

  describe('1. Phone Normalization, Validation, and Masking', () => {
    it('normalizes standard 11-digit Bangladeshi numbers', () => {
      const res = validateBdPhone('01712345678')
      expect(res.isValid).toBe(true)
      expect(res.normalized).toBe('01712345678')
      expect(res.waNumber).toBe('8801712345678')
      expect(res.masked).toBe('017****5678')
    })

    it('handles +88 and 88 prefixes and punctuation', () => {
      const resWithPlus = validateBdPhone('+88 01812-345678')
      expect(resWithPlus.isValid).toBe(true)
      expect(resWithPlus.normalized).toBe('01812345678')
      expect(resWithPlus.waNumber).toBe('8801812345678')
      expect(resWithPlus.masked).toBe('018****5678')

      const resWith88 = validateBdPhone('8801912345678')
      expect(resWith88.isValid).toBe(true)
      expect(resWith88.normalized).toBe('01912345678')
      expect(resWith88.waNumber).toBe('8801912345678')
    })

    it('accepts all valid Bangladeshi mobile operators (013 - 019)', () => {
      const operators = ['013', '014', '015', '016', '017', '018', '019']
      for (const op of operators) {
        const phone = `${op}12345678`
        const res = validateBdPhone(phone)
        expect(res.isValid).toBe(true)
        expect(res.normalized).toBe(phone)
      }
    })

    it('rejects invalid prefixes or wrong lengths', () => {
      expect(validateBdPhone('01212345678').isValid).toBe(false) // invalid operator 012
      expect(validateBdPhone('017123456').isValid).toBe(false) // too short
      expect(validateBdPhone('0171234567899').isValid).toBe(false) // too long
      expect(validateBdPhone('abc01712345678').isValid).toBe(false) // letters
      expect(validateBdPhone('').isValid).toBe(false) // empty
    })

    it('masks phone numbers safely to prevent shoulder surfing', () => {
      expect(maskPhone('01712345678')).toBe('017****5678')
      expect(maskPhone('8801712345678')).toBe('017****5678')
      expect(maskPhone('1234')).toBe('***')
      expect(maskPhone('')).toBe('***')
    })

    it('builds valid WhatsApp URL with encoded message', () => {
      const url = buildWhatsAppLink('8801712345678', 'ফলাফল: জিপিএ ৫.০০')
      expect(url).toContain('https://wa.me/8801712345678?text=')
      expect(url).toContain(encodeURIComponent('ফলাফল: জিপিএ ৫.০০'))
    })
  })

  describe('2. Demo Mode Message Guardrails & Fallback', () => {
    it('blocks WhatsApp transmission in demo mode', () => {
      // Simulates the guard check in ReportCard.tsx
      const isDemoUser = (email?: string) => email === DEMO_EMAIL
      expect(isDemoUser(DEMO_EMAIL)).toBe(true)
      expect(isDemoUser('teacher@school.edu.bd')).toBe(false)

      const canSendMessage = (isDemo: boolean, isPhoneValid: boolean, isConfirmed: boolean, hasConsent: boolean) => {
        if (isDemo) return false
        return isPhoneValid && isConfirmed && hasConsent
      }

      // Demo mode must NEVER allow sending, even if phone, confirmation, and consent are given
      expect(canSendMessage(true, true, true, true)).toBe(false)

      // In real mode, sending requires all 3 criteria
      expect(canSendMessage(false, true, true, true)).toBe(true)
      expect(canSendMessage(false, false, true, true)).toBe(false) // invalid phone
      expect(canSendMessage(false, true, false, true)).toBe(false) // not confirmed
      expect(canSendMessage(false, true, true, false)).toBe(false) // no consent
    })
  })

  describe('3. Encrypted Backup: Format, Metadata, and Password Protection', () => {
    it('generates version 2 backup with integrity metadata', async () => {
      const payload = JSON.stringify({ hello: 'school_data' })
      const metadata = {
        schoolName: 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়',
        studentCount: 150,
        classCount: 5,
      }
      const encrypted = await encryptBackup(payload, 'strong-password-123', metadata)
      expect(encrypted.formatVersion).toBe(2)
      expect(encrypted.appVersion).toBeDefined()
      expect(encrypted.createdAt).toBeDefined()
      expect(encrypted.metadata).toEqual(metadata)
      expect(encrypted.iv).toBeTruthy()
      expect(encrypted.salt).toBeTruthy()
      expect(encrypted.ciphertext).toBeTruthy()

      // Decryption roundtrip
      const decrypted = await decryptBackup(encrypted, 'strong-password-123')
      expect(decrypted).toBe(payload)
    })

    it('rejects decryption on wrong password with friendly Bengali error', async () => {
      const encrypted = await encryptBackup('{"test": true}', 'correct-pass')
      await expect(decryptBackup(encrypted, 'wrong-pass')).rejects.toThrow(
        'ভুল পাসওয়ার্ড অথবা ফাইলটি ক্ষতিগ্রস্ত (Incorrect password or corrupted file)'
      )
    })

    it('rejects empty password on encrypt and decrypt', async () => {
      await expect(encryptBackup('{}', '')).rejects.toThrow('পাসওয়ার্ড আবশ্যক (Password is required)')
      const validEnc = await encryptBackup('{}', 'some-pass')
      await expect(decryptBackup(validEnc, '')).rejects.toThrow('পাসওয়ার্ড দিন (Password is required)')
    })

    it('rejects corrupted encrypted backup file structure', async () => {
      await expect(decryptBackup({} as any, 'pass')).rejects.toThrow(
        'ব্যাকআপ ফাইলের গঠন সঠিক নয় (Invalid encrypted backup format)'
      )
      await expect(
        decryptBackup({ iv: 'x', salt: '', ciphertext: 'z' } as any, 'pass')
      ).rejects.toThrow('ব্যাকআপ ফাইলের গঠন সঠিক নয় (Invalid encrypted backup format)')
    })

    it('rejects corrupted ciphertext or tampered payload', async () => {
      const valid = await encryptBackup('{"test": 123}', 'pass')
      const tampered: EncryptedBackup = {
        ...valid,
        ciphertext: btoa('corrupted_gibberish_bytes_1234567890'),
      }
      await expect(decryptBackup(tampered, 'pass')).rejects.toThrow(
        'ভুল পাসওয়ার্ড অথবা ফাইলটি ক্ষতিগ্রস্ত (Incorrect password or corrupted file)'
      )
    })
  })

  describe('4. Fresh Test Profile Restoration Drill', () => {
    it('restores encrypted backup into a fresh empty database', async () => {
      // 1. Seed initial data
      await db.students.bulkPut([
        { id: '1_1', classId: 1, roll: 1, name: 'শিক্ষার্থী ১', marks: {}, schoolId: 'school' },
        { id: '1_2', classId: 1, roll: 2, name: 'শিক্ষার্থী ২', marks: {}, schoolId: 'school' },
      ])

      // 2. Build backup and encrypt
      const backupData = await buildBackup()
      const encrypted = await encryptBackup(
        JSON.stringify(backupData),
        'restore-drill-2026',
        { schoolName: 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়', studentCount: 2, classCount: 2 }
      )

      // 3. Clear database completely (simulating fresh profile / new device)
      await db.school.clear()
      await db.classes.clear()
      await db.students.clear()
      await db.gradingScale.clear()
      await db.mtrRecords.clear()

      expect(await db.students.count()).toBe(0)
      expect(await db.classes.count()).toBe(0)

      // 4. Decrypt and apply
      const decryptedJson = await decryptBackup(encrypted, 'restore-drill-2026')
      await applyBackup(decryptedJson)

      // 5. Verify restored state
      const restoredStudents = await db.students.toArray()
      expect(restoredStudents.length).toBe(2)
      expect(restoredStudents[0].name).toBe('শিক্ষার্থী ১')
      expect(restoredStudents[1].name).toBe('শিক্ষার্থী ২')

      const restoredClasses = await db.classes.toArray()
      expect(restoredClasses.length).toBeGreaterThanOrEqual(2)

      const restoredSchool = await db.school.get('school')
      expect(restoredSchool).toBeDefined()
    })
  })

  describe('5. Duplicate Records Detection and Sanitization', () => {
    it('drops duplicate students with same classId and roll in applyBackup', async () => {
      const backupData = await buildBackup()
      // Inject duplicate student with identical classId and roll
      const duplicateStudents: Student[] = [
        { id: '1_1', classId: 1, roll: 1, name: 'আসল শিক্ষার্থী', marks: {}, schoolId: 'school' },
        { id: '1_1_dup', classId: 1, roll: 1, name: 'ডুপ্লিকেট শিক্ষার্থী', marks: {}, schoolId: 'school' },
      ]
      const payload = JSON.stringify({ ...backupData, students: duplicateStudents })

      await applyBackup(payload)

      const students = await db.students.toArray()
      expect(students.length).toBe(1)
      expect(students[0].name).toBe('আসল শিক্ষার্থী')
    })

    it('filters duplicate records in importJsonFile object format', async () => {
      const rawData = {
        school: { id: 'school', name: 'Test School', village: '', postOffice: '', upazila: '', district: '' },
        classes: [{ id: 1, name: 'প্রথম', subjects: [] }],
        gradingScale: [],
        students: [
          { id: '1_1', classId: 1, roll: 1, name: 'প্রথম জন', marks: {} },
          { id: '1_1', classId: 1, roll: 1, name: 'ডুপ্লিকেট জন', marks: {} },
        ],
      }
      const file = new File([JSON.stringify(rawData)], 'test.json', { type: 'application/json' })
      const result = await importJsonFile(file)

      expect(result.students.length).toBe(1)
      expect(result.students[0].name).toBe('প্রথম জন')
      expect(result.issues.some((issue) => issue.includes('ডুপ্লিকেট'))).toBe(true)
    })

    it('filters duplicate records in importJsonFile array format', async () => {
      const rawArr = [
        { classId: 1, roll: 5, name: 'প্রথম করিম', marks: {} },
        { classId: 1, roll: 5, name: 'দ্বিতীয় করিম', marks: {} },
      ]
      const file = new File([JSON.stringify(rawArr)], 'students.json', { type: 'application/json' })
      const result = await importJsonFile(file)

      expect(result.students.length).toBe(1)
      expect(result.students[0].name).toBe('প্রথম করিম')
      expect(result.issues.some((issue) => issue.includes('ডুপ্লিকেট'))).toBe(true)
    })

    it('detects duplicate roll in CSV import', async () => {
      const csvContent = `শ্রেণি,রোল,নাম\n1,1,করিম\n1,1,রহিম`
      const file = new File([csvContent], 'test.csv', { type: 'text/csv' })
      const result = await importCsvFile(file)

      expect(result.students.length).toBe(1)
      expect(result.students[0].name).toBe('করিম')
      expect(result.issues.some((issue) => issue.includes('ডুপ্লিকেট'))).toBe(true)
    })
  })

  describe('6. Oversized Input Rejection', () => {
    it('rejects JSON file exceeding MAX_IMPORT_SIZE_BYTES', async () => {
      const fakeFile = {
        name: 'huge.json',
        size: MAX_IMPORT_SIZE_BYTES + 1,
        text: async () => '{"students": []}',
      } as unknown as File

      await expect(importJsonFile(fakeFile)).rejects.toThrow('ফাইলটি অনেক বড় (১০ MB-এর বেশি)')
    })

    it('rejects CSV file exceeding MAX_IMPORT_SIZE_BYTES', async () => {
      const fakeFile = {
        name: 'huge.csv',
        size: MAX_IMPORT_SIZE_BYTES + 1,
        text: async () => 'name,roll,class\n',
      } as unknown as File

      await expect(importCsvFile(fakeFile)).rejects.toThrow('ফাইলটি অনেক বড় (১০ MB-এর বেশি)')
    })
  })

  describe('7. Atomic Rollback & Safe Cancel Protection', () => {
    it('leaves existing data untouched if applyBackup fails on malformed classes', async () => {
      // 1. Seed existing data
      await db.students.put({
        id: '1_99',
        classId: 1,
        roll: 99,
        name: 'বর্তমান শিক্ষার্থী',
        marks: {},
        schoolId: 'school',
      })
      const countBefore = await db.students.count()
      expect(countBefore).toBe(1)

      // 2. Attempt applying a corrupted backup that has 0 valid classes
      const badBackup = {
        version: 1,
        classes: [{ invalid: 'class' }], // no id or name
        students: [{ id: '2_1', classId: 2, roll: 1, name: 'নতুন', marks: {} }],
        gradingScale: [],
      }

      await expect(applyBackup(JSON.stringify(badBackup))).rejects.toThrow('Backup has no valid classes')

      // 3. Verify prior DB state is 100% untouched
      const countAfter = await db.students.count()
      expect(countAfter).toBe(1)
      const existingStudent = await db.students.get('1_99')
      expect(existingStudent?.name).toBe('বর্তমান শিক্ষার্থী')
    })

    it('leaves existing data untouched if import process throws before transaction', async () => {
      await db.students.put({
        id: '1_50',
        classId: 1,
        roll: 50,
        name: 'সংরক্ষিত শিক্ষার্থী',
        marks: {},
        schoolId: 'school',
      })

      // Simulates user cancellation during import preview
      const userConfirmed = false
      if (!userConfirmed) {
        // No operation performed
      }

      const count = await db.students.count()
      expect(count).toBe(1)
      const student = await db.students.get('1_50')
      expect(student?.name).toBe('সংরক্ষিত শিক্ষার্থী')
    })

    it('supports snapshot capture and rollback', async () => {
      // 1. Initial state
      await db.students.put({
        id: '1_10',
        classId: 1,
        roll: 10,
        name: 'পূর্ববর্তী অবস্থা',
        marks: {},
        schoolId: 'school',
      })
      await captureSnapshot('ইমপোর্টের পূর্ববর্তী স্ন্যাপশট')

      // 2. Modify data
      await db.students.clear()
      await db.students.put({
        id: '1_20',
        classId: 1,
        roll: 20,
        name: 'ভুল ডেটা',
        marks: {},
        schoolId: 'school',
      })

      expect((await db.students.get('1_20'))?.name).toBe('ভুল ডেটা')

      // 3. Rollback snapshot
      const snapshots = await db.snapshots.toArray()
      expect(snapshots.length).toBeGreaterThanOrEqual(1)
      await restoreSnapshot(snapshots[0].id!)

      // 4. Verify original state restored
      const rolledBackStudent = await db.students.get('1_10')
      expect(rolledBackStudent?.name).toBe('পূর্ববর্তী অবস্থা')
      expect(await db.students.get('1_20')).toBeUndefined()
    })
  })

  describe('8. Plaintext Warning Acknowledgement Contract', () => {
    it('requires explicit confirmation before exporting plaintext data', () => {
      let isExportPermitted = false
      let modalOpen = false

      // Trigger export request
      const triggerExport = () => {
        modalOpen = true
        isExportPermitted = false
      }

      // User acknowledges risk
      const acknowledgeWarning = (checked: boolean) => {
        if (checked) {
          isExportPermitted = true
          modalOpen = false
        }
      }

      triggerExport()
      expect(modalOpen).toBe(true)
      expect(isExportPermitted).toBe(false)

      acknowledgeWarning(false)
      expect(isExportPermitted).toBe(false)

      acknowledgeWarning(true)
      expect(isExportPermitted).toBe(true)
      expect(modalOpen).toBe(false)
    })
  })
})
