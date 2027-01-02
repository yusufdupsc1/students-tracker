# Operational Runbook & Incident Response (RUNBOOK.md)

**Document Version:** 1.3.1  
**System:** Bejkhonda GPS Students Tracker PWA  
**Audience:** School Administrators, Headteachers, Technical Support  

---

## 1. Routine Operational Maintenance

### 1.1 The 7-Day Encrypted Backup Rule (সাপ্তাহিক ব্যাকআপ নিয়ম)
- **Schedule**: Every Thursday afternoon at the end of the school week.
- **Procedure**:
  1. Navigate to **সেটিংস (Settings)** or **ইমপোর্ট ও ব্যাকআপ (Import & Backup)**.
  2. Click **এনক্রিপ্ট করা ব্যাকআপ (Encrypted Backup)**.
  3. Enter a strong school passphrase.
  4. Save the generated `.enc.json` file directly to an administrative USB flash drive.
  5. Store the USB drive in the school office safe.

---

## 2. Incident Recovery Procedures

### 2.1 Accidental Overwrite / Bad Import Rollback
*Scenario:* A teacher accidentally imported an incorrect spreadsheet or deleted a student row.
- **Step 1:** Navigate immediately to **ইমপোর্ট ও ব্যাকআপ (Import & Backup)**.
- **Step 2:** Under **সাম্প্রতিক স্ন্যাপশট (Recent Snapshots)**, identify the automatic snapshot created prior to the operation.
- **Step 3:** Click **পুনরুদ্ধার করুন (Restore)**. The database will roll back to the exact pre-operation state in <1 second.

### 2.2 Device Loss or Hardware Failure
*Scenario:* The school laptop or tablet is lost, stolen, or damaged.
- **Step 1:** Open a modern web browser on the replacement computer.
- **Step 2:** Navigate to the production URL (`https://students-tracker-gps.vercel.app`).
- **Step 3:** Sign up as the school administrator.
- **Step 4:** Navigate to **ইমপোর্ট ও ব্যাকআপ (Import & Backup)** → **ব্যাকআপ রিস্টোর (Restore)**.
- **Step 5:** Upload the latest weekly `.enc.json` file from the administrative USB drive and enter the passphrase.
- **Step 6:** All classes, students, marks, and historical MTR records are instantly recovered.

---

## 3. Emergency Factory Reset (জরুরি রিসেট)

If local browser storage becomes corrupted due to unauthorized browser extensions or failed experimental settings:
1. Navigate to **সেটিংস (Settings)** → **ফ্যাক্টরি রিসেট (Factory Reset)**.
2. Click **আগে ব্যাকআপ ডাউনলোড করুন (Download Backup First)** to preserve current state.
3. Confirm the double-confirmation prompt: type the confirmation text and submit.
4. The application clears IndexedDB and restarts with a freshly seeded NCTB primary curriculum structure.
