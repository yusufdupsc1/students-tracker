import { writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

function resolveSpreadsheetPath() {
  const preferred = [
    'BGPS_Result_System.xlsx',
    'Result_Card_Bejkhonda_v9_A4.xlsx',
    'Result_Card_Bejkhonda_v9_A4 (1).xlsx',
    'Result_Card_Bejkhonda_v3_3_FINAL.xlsx'
  ]
  for (const name of preferred) {
    const candidate = resolve(ROOT, name)
    if (existsSync(candidate)) return candidate
  }
  const files = readdirSync(ROOT)
  const autoMatch = files.find(f => f.startsWith('Result_Card_Bejkhonda') && f.endsWith('.xlsx'))
  if (autoMatch) return resolve(ROOT, autoMatch)
  return null
}

const XLSX_PATH = resolveSpreadsheetPath()
const allowRealSeed =
  process.argv.includes('--allow-real-seed') || process.env.ALLOW_REAL_SEED === '1'
if (!XLSX_PATH || !allowRealSeed) {
  const seedJsonPath = resolve(ROOT, 'src/data/seed.json')
  if (existsSync(seedJsonPath)) {
    if (XLSX_PATH && !allowRealSeed) {
      console.log('[Seed] Spreadsheet detected locally, but ALLOW_REAL_SEED is not set — preserving synthetic demo src/data/seed.json.')
    } else {
      console.log('[Seed] No spreadsheet found, but src/data/seed.json is present. Skipping extraction for CI build.')
    }
    process.exit(0)
  }
  throw new Error('No Result_Card_Bejkhonda spreadsheet or seed.json found in root directory')
}

// One sheet per class + a 'Settings' sheet. Coordinates are 0-indexed (A1 = {r:0,c:0}).
// Bejkhonda School — classes 1, 2, 5 only.
const CLASS_SHEETS = [
  ['প্রথম', 1],
  ['দ্বিতীয়', 2],
  ['পঞ্চম', 5]
]

const C = {
  roll: 1, // B
  merit: 2, // C (computed, not stored)
  name: 3, // D
  guardian: 4, // E
  village: 5, // F
  attendance: 19 // T
}

function slug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function num(v) {
  if (v == null || v === '') return null
  const n = Number(v)
  return isNaN(n) ? null : n
}

function str(v) {
  if (v == null) return ''
  return String(v).trim()
}

function getCell(ws, r, c) {
  const addr = XLSX.utils.encode_cell({ r, c })
  return ws[addr]
}

function parseAddress(addr) {
  const out = { village: '', postOffice: '', upazila: '', district: '' }
  if (!addr) return out
  for (const part of addr.split(',')) {
    const p = str(part)
    if (p.startsWith('গ্রাম')) out.village = p.replace(/^গ্রাম[:：]?\s*/, '').trim()
    else if (p.startsWith('পোস্ট')) out.postOffice = p.replace(/^পোস্ট[:：]?\s*/, '').trim()
    else if (p.startsWith('উপজেলা')) out.upazila = p.replace(/^উপজেলা[:：]?\s*/, '').trim()
    else if (p.startsWith('জেলা')) out.district = p.replace(/^জেলা[:：]?\s*/, '').replace(/[।.]$/, '').trim()
  }
  return out
}

function readSettings(wb) {
  const ws = wb.Sheets['Settings']
  const g = (r, c) => {
    const cell = getCell(ws, r, c)
    return cell ? cell.v : ''
  }
  const address = parseAddress(str(g(10, 1)))
  const school = {
    id: 'school',
    name: str(g(4, 1)) || 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়',
    village: address.village,
    postOffice: address.postOffice,
    upazila: address.upazila,
    district: address.district,
    academicYear: '2026',
    session: '2026',
    termWeights: {
      term1: num(g(59, 1)) ?? 34,
      term2: num(g(60, 1)) ?? 33,
      term3: num(g(61, 1)) ?? 33
    },
    atRiskCutoff: num(g(65, 1)) ?? 40,
    onTrackCutoff: num(g(66, 1)) ?? 70
  }
  const gradingScale = []
  for (let r = 15; r <= 21; r++) {
    const minPct = num(g(r, 0))
    if (minPct == null) continue
    gradingScale.push({
      schoolId: 'school',
      minPercent: minPct,
      gpa: num(g(r, 2)) ?? 0,
      grade: str(g(r, 1)),
      remark: str(g(r, 4))
    })
  }
  gradingScale.sort((a, b) => a.minPercent - b.minPercent)
  return { school, gradingScale }
}

function readTermMarks(ws, r, subjects) {
  if (!ws) return undefined
  const marks = {}
  let hasAny = false
  subjects.forEach((s, i) => {
    const val = num(getCell(ws, r, 6 + i)?.v)
    marks[s.name] = val
    if (val != null) hasAny = true
  })
  return marks
}

function readClassesAndStudents(wb) {
  const classes = []
  const students = []
  for (const [sheetName, classId] of CLASS_SHEETS) {
    const ws = wb.Sheets[sheetName]
    if (!ws) {
      console.warn(`sheet "${sheetName}" not found`)
      continue
    }
    // Subject labels at row 5 (index 4), full marks at row 4 (index 3).
    const subjects = []
    for (let c = 6; c <= 13; c++) {
      const label = getCell(ws, 4, c)
      if (!label || str(label.v) === '') break
      subjects.push({
        id: slug(str(label.v)) || `subj-${c}`,
        name: str(label.v),
        fullMarks: num(getCell(ws, 3, c)?.v) ?? 0
      })
    }
    classes.push({ schoolId: 'school', id: classId, name: sheetName, subjects })

    const wsTerm2 = wb.Sheets[`২য় ${sheetName}`]
    const wsTerm3 = wb.Sheets[`৩য় ${sheetName}`]

    // Per-class max roll so the missing-roll fallback (max+1) can never
    // collide across classes (a previous global counter could).
    let maxRoll = 0
    for (let r = 5; r < 205; r++) {
      const nameCell = getCell(ws, r, C.name)
      const name = nameCell ? str(nameCell.v) : ''
      if (!name) continue
      const rollRaw = num(getCell(ws, r, C.roll)?.v)
      const roll = rollRaw ?? ++maxRoll
      if (rollRaw != null) maxRoll = Math.max(maxRoll, rollRaw)
      // null stays null (blank) — never coerced to 0 (trap #1).
      const term1Marks = {}
      subjects.forEach((s, i) => {
        term1Marks[s.name] = num(getCell(ws, r, 6 + i)?.v)
      })
      const term2Marks = readTermMarks(wsTerm2, r, subjects)
      const term3Marks = readTermMarks(wsTerm3, r, subjects)
      const attendance = num(getCell(ws, r, C.attendance)?.v)

      students.push({
        schoolId: 'school',
        id: `${classId}_${roll}`,
        classId,
        roll,
        name,
        guardian: str(getCell(ws, r, C.guardian)?.v) || undefined,
        village: str(getCell(ws, r, C.village)?.v) || undefined,
        attendance: attendance ?? undefined,
        marks: term1Marks,
        termMarks: {
          term1: term1Marks,
          term2: term2Marks,
          term3: term3Marks
        }
      })
    }
  }
  return { classes, students }
}

function readFLNRubrics(wb) {
  const records = []
  const phases = [
    { prefix: '', phase: 'baseline' },
    { prefix: 'মিড ', phase: 'midline' },
    { prefix: 'এন্ড ', phase: 'endline' }
  ]
  const subjects = [
    { name: 'বাংলা রুব্রিক', subject: 'bangla' },
    { name: 'ইংরেজি রুব্রিক', subject: 'english' },
    { name: 'গণিত রুব্রিক', subject: 'math' }
  ]

  for (const [sheetName, classId] of CLASS_SHEETS) {
    if (classId > 5) continue
    for (const ph of phases) {
      for (const sb of subjects) {
        const fullSheetName = `${ph.prefix}${sb.name} ${sheetName}`
        const ws = wb.Sheets[fullSheetName]
        if (!ws) continue
        const subtasks = []
        for (let c = 3; c <= 9; c++) {
          const title = getCell(ws, 2, c)?.v
          if (title) subtasks.push({ col: c, key: str(title).split('\n')[0].trim() })
        }
        for (let r = 5; r < 205; r++) {
          const roll = num(getCell(ws, r, 1)?.v)
          if (roll == null) continue
          const scores = {}
          for (const st of subtasks) {
            scores[st.key] = num(getCell(ws, r, st.col)?.v)
          }
          records.push({
            id: `${classId}_${roll}_${ph.phase}_${sb.subject}`,
            schoolId: 'school',
            studentId: `${classId}_${roll}`,
            classId,
            roll,
            phase: ph.phase,
            subject: sb.subject,
            scores
          })
        }
      }
    }
  }
  return records
}

function main() {
  const wb = XLSX.readFile(XLSX_PATH)
  const { school, gradingScale } = readSettings(wb)
  const { classes, students } = readClassesAndStudents(wb)
  const flnPhases = readFLNRubrics(wb)

  const seed = { school, gradingScale, classes, students, flnPhases }
  const outDir = resolve(ROOT, 'src/data')
  mkdirSync(outDir, { recursive: true })
  writeFileSync(resolve(outDir, 'seed.json'), JSON.stringify(seed, null, 2), 'utf8')

  console.log(`Seed written: ${students.length} students across ${classes.length} classes, ${flnPhases.length} FLN rubric records`)
  classes.forEach((c) =>
    console.log(
      `  class ${c.name}: ${students.filter((s) => s.classId === c.id).length} students, ${c.subjects.length} subjects`
    )
  )
}

main()
