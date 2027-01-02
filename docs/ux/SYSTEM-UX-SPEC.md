# Flagship UX System Specification: IA, Interaction, States & Motion

**Project**: students-tracker (Bejkhonda Government Primary School)  
**Role**: Principal UX & Interaction/Motion Designer  
**Target Environment**: Primary school teachers in rural Bangladesh; rapid one-handed data entry between classes; 360px–412px Android mobile viewports; intermittent 2G/3G connectivity or complete offline operation; bright outdoor sunlight.  
**Adheres to**: The Flagship Design Constitution, ADR 0001, ADR 0003, ADR 0004 & WCAG 2.2 AAA Standards.

---

## 1. Information Architecture & Navigation System

### 1.1 Responsive Navigation Architecture

```mermaid
flowchart TD
    subgraph Mobile["Mobile Viewport (<= 600px) — Bottom Navigation (5 items)"]
        M1["1. ড্যাশবোর্ড (/app)"]
        M2["2. তালিকা (/app/roster)"]
        M3["3. নম্বর এন্ট্রি (/app/data-entry)"]
        M4["4. ফলাফল (/app/report-card)"]
        M5["5. আরও (#more Drawer)"]
    end

    subgraph MoreDrawer["Level 4 Bottom Sheet (#more)"]
        D1["FLN ককপিট (/app/fln)"]
        D2["স্কিল-গ্যাপ হিটম্যাপ (/app/skill-gap)"]
        D3["MTR ট্র্যাকিং (/app/mtr)"]
        D4["QR আইডি প্রিন্ট (/app/qr-ids)"]
        D5["ইমপোর্ট ও ব্যাকআপ (/app/import)"]
        D6["বিদ্যালয় সেটিংস (/app/settings)"]
    end

    subgraph Desktop["Desktop Viewport (>= 1024px) — Fixed Left Rail (260px)"]
        DK1["দৈনন্দিন কাজ: ড্যাশবোর্ড | শ্রেণি তালিকা | নম্বর এন্ট্রি | ফলাফল"]
        DK2["মূল্যায়ন: FLN ককপিট | স্কিল-গ্যাপ | MTR ট্র্যাকিং"]
        DK3["সিস্টেম: QR আইডি | ডাটা ব্যাকআপ | বিদ্যালয় সেটিংস"]
        DK4["স্টোরেজ মিটার ও অফলাইন ব্যাজ (Fixed Footer)"]
    end

    M5 --> MoreDrawer
```

### 1.2 Mobile Bottom Navigation Specification (`<= 600px` to `< 1024px`)

Strictly adheres to the **5-item cognitive limit** on mobile. Every touch target enforces `min-height: 48px; min-width: 48px;` (`--touch-target-ideal: 48px`).

| Slot | Route | Label (Bengali) | Label (English) | Icon Token | Active State Styling | Tap Target Size |
|:---:|:---|:---|:---|:---|:---|:---:|
| **1** | `/app` | ড্যাশবোর্ড | Dashboard | `DashboardIcon` | `text-accent font-bold` + 3px top indicator | `64px × 56px` |
| **2** | `/app/roster` | তালিকা | Roster | `RosterIcon` | `text-accent font-bold` + 3px top indicator | `64px × 56px` |
| **3** | `/app/data-entry`| নম্বর এন্ট্রি | Data Entry | `DataEntryIcon` | `text-accent font-bold` + 3px top indicator | `64px × 56px` |
| **4** | `/app/report-card`| ফলাফল | Report Cards | `ReportCardIcon` | `text-accent font-bold` + 3px top indicator | `64px × 56px` |
| **5** | `#more` | আরও | More | `MoreIcon` | Opens Level 4 Bottom Sheet | `64px × 56px` |

- **Container Tokens**: `background: var(--color-surface); height: 60px; border-top: 1px solid var(--color-border); box-shadow: var(--elevation-3); z-index: 30; padding-bottom: env(safe-area-inset-bottom, 0px);`.
- **Text Labels**: `font-size: var(--font-size-caption)` (`12px`), tabular numerals, line height 1.2.

### 1.3 Desktop Sidebar Specification (`>= 1024px`)

- **Geometry**: Fixed left rail, `width: 260px; height: 100vh; position: fixed; left: 0; top: 0; z-index: 20;`.
- **Elevation**: Level 1 elevation (`background: var(--color-surface); border-right: 1px solid var(--color-border)`).
- **Grouped Taxonomy**:
  1. **দৈনন্দিন কাজ (Daily Operations)**:
     - ড্যাশবোর্ড (`/app`)
     - শ্রেণি তালিকা ও শিক্ষার্থী (`/app/roster`)
     - দ্রুত নম্বর এন্ট্রি ককপিট (`/app/data-entry`)
     - শিক্ষার্থী ফলাফল ও প্রগ্রেস রিপোর্ট (`/app/report-card`)
     - শিক্ষার্থী অনুসন্ধান (`/app/search`)
  2. **মূল্যায়ন ও নিবিড় শিক্ষা (Assessment & FLN)**:
     - FLN মূল্যায়ন কমান্ড সেন্টার (`/app/fln`)
     - স্কিল-গ্যাপ হিটম্যাপ (`/app/skill-gap`)
     - MTR অগ্রগতি ট্র্যাকিং (`/app/mtr`)
  3. **সিস্টেম ও ডাটা নিরাপত্তা (System & Safety)**:
     - QR আইডি কার্ড শিট প্রিন্ট (`/app/qr-ids`)
     - ব্যাকআপ, রিস্টোর ও ইমপোর্ট (`/app/import`)
     - বিদ্যালয় ও গ্রেডিং সেটিংস (`/app/settings`)
     - অ্যাডমিন ড্যাশবোর্ড (`/app/admin`)
- **Persistent Storage Footer**:
  - IndexedDB Quota Meter: `navigator.storage.estimate()` bar (`height: 6px; border-radius: 9999px`).
  - Offline / Online Telemetry Pill: `১০০% অফলাইন প্রস্তুত • মেমরি: ১২.৪ MB ব্যবহৃত`.

### 1.4 Consistent Back Navigation & History Contract

To prevent disorienting teacher context loss during rapid entry:
1. **Modal / Sheet Interception**:
   - Opening any bottom sheet or modal pushes a dummy history state: `history.pushState({ modal: true }, "")`.
   - Pressing the Android hardware back button or swipe-back dismisses the modal **without** navigating away from the underlying roster or entry console.
2. **Hierarchical Route Back Button**:
   - Sub-views display a persistent top-left chevron: `← [পূর্ববর্তী পাতা]`.
   - `/app/roster?classId=3&roll=14` back button navigates up to `/app/roster?classId=3`, preserving class, term, and filter state.
3. **Deep Links Schema**:
   All core operational states are completely bookmarkable and shareable:
   - `/app/roster?classId=:classId&term=:term&section=:sec&roll=:roll`
   - `/app/data-entry?classId=:classId&subject=:subject&term=:term`
   - `/app/fln-entry?classId=:classId&subject=:subject&phase=:phase`
   - `/app/report-card?classId=:classId&term=:term&roll=:roll`
   - `/app/settings#sync-status` | `/app/settings#backup`
4. **Preserved Scroll & State Restoration**:
   - `sessionStorage` records scroll offset and active filter selections per route key (`scroll:/app/roster?classId=3`).
   - Returning from a student edit modal restores exact vertical scroll position without page jump.
   - Form field drafts autosave every 500ms to `localStorage` (`draft:student-new`). Refreshing or switching apps never loses entered text.

---

## 2. Screen State Matrix & Exact Bilingual Microcopy

Every operational screen supports all **8 standard lifecycle states**. Below is the exhaustive specification and bilingual copy:

### 2.1 State Matrix Specifications

| State ID | State Condition | Visual & Ergonomic Layout | Bangla Microcopy (Hind Siliguri) | English Microcopy | Primary Action CTA | Secondary Action CTA |
|:---:|:---|:---|:---|:---|:---|:---|
| **ST-01** | **Empty State** | Centered illustration, subtle border, Level 1 card | এই শ্রেণিতে এখনো কোনো শিক্ষার্থী যুক্ত করা হয়নি। | No students registered in this class yet. | + নতুন শিক্ষার্থী যোগ করুন<br>(+ Add Student) | এক্সেল থেকে ইমপোর্ট করুন<br>(Import from Excel) |
| **ST-02** | **Loading (Skeleton)** | Zero-CLS animated skeleton matching exact card/table geometry | তথ্য লোড হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন… | Loading school records, please wait… | — (Non-interactive) | — |
| **ST-03** | **Partial State** | Warning badge in header, missing mark cells flagged | ৩য় শ্রেণির ৩০ জনের মধ্যে ১৮ জনের নম্বর এন্ট্রি সম্পন্ন হয়েছে (১২ জন বাকি)। | 18 of 30 students recorded (12 remaining). | বাকিদের নম্বর দিন<br>(Complete Pending) | ড্রাফট সংরক্ষণ<br>(Save Draft) |
| **ST-04** | **Error State** | Danger border, clear error explanation, Level 2 card | ডেটা লোড বা সংরক্ষণে সমস্যা হয়েছে। মেমরি চেক করুন। | Failed to read or save data. Check storage quota. | পুনরায় চেষ্টা করুন<br>(Retry Action) | ডায়াগনস্টিক রিপোর্ট<br>(View Diagnostics) |
| **ST-05** | **Offline State** | Top amber banner, 100% active inputs, no blocking | ইন্টারনেট সংযোগ নেই — ডেটা লোকাল মেমরিতে সুরক্ষিত থাকছে। | You are offline. Data is safely saved to device memory. | বুঝতে পেরেছি<br>(Dismiss Banner) | সিঙ্ক স্ট্যাটাস দেখুন<br>(View Sync Health) |
| **ST-06** | **Syncing State** | Subtle breathing icon in header, progress pill | পরিবর্তনগুলো ব্যাকগ্রাউন্ডে ক্লাউডের সাথে সমন্বয় হচ্ছে… | Syncing changes with school database in background… | ব্যাকগ্রাউন্ডে রাখুন<br>(Run in Background) | বিস্তারিত<br>(View Queue) |
| **ST-07** | **Conflict State** | Side-by-side 3-way diff comparison card | অন্য শিক্ষকের পরিবর্তনের সাথে অমিল পাওয়া গেছে। কোন তথ্যটি রাখবেন? | Conflict detected with another teacher's edits. Select version to keep. | আমার পরিবর্তন রাখুন<br>(Keep My Version) | সার্ভারের তথ্য রাখুন<br>(Keep Remote) |
| **ST-08** | **Permission Denied** | Shield icon, disabled controls, explanation banner | আপনার অ্যাকাউন্টে এই তথ্য পরিবর্তন করার অনুমতি নেই (শুধুমাত্র দর্শনযোগ্য)। | You have view-only access. Mark editing requires teacher role. | অনুমতির আবেদন করুন<br>(Request Access) | ড্যাশবোর্ডে ফিরুন<br>(Back to Dashboard) |

---

## 3. Offline UX Contract & 6s Undo Architecture

### 3.1 The Three Immutable Offline Laws

1. **Zero Network Gatekeeping**: `await db.students.put(...)` is strictly local IndexedDB (sub-5ms). The UI **never** awaits HTTP requests to acknowledge teacher input.
2. **Transparent 3-Tier Telemetry**:
   - **Tier 1 (Device Saved)**: Instant tactile checkmark on cell/card: `"লোকাল মেমরিতে সংরক্ষিত"` (`CheckCircleIcon`).
   - **Tier 2 (Sync Status)**: Ambient header icon: `"সিঙ্কড"` (Cloud-check) vs `"সিঙ্ক অপেক্ষমাণ"` (Cloud-arrow with badge count).
   - **Tier 3 (Failure & Outbox)**: Actionable retry panel: `"২টি এন্ট্রি সিঙ্ক হতে ব্যর্থ হয়েছে — [পুনরায় পাঠান]"` with manual retry button.
3. **Optimistic Mutations with 6s Undo Toast**:
   - Any destructive action (clearing marks, deleting a student, resetting exam weights) applies immediately in the UI.
   - A floating Level 5 toast appears at the bottom screen center with a 6-second shrinking progress bar and a 48px tap target:
     `"রোল ০৫-এর নম্বর মুছে ফেলা হয়েছে [পূর্বাবস্থায় আনুন (৬ সে)]"`.
   - Tapping "পূর্বাবস্থায় আনুন" (Undo) restores the mutation snapshot from memory/Dexie within 150ms.

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Teacher (One-Handed)
    participant UI as Client UI View
    participant Dexie as Local IndexedDB
    participant Toast as Level 5 Undo Toast
    participant Outbox as Sync Outbox Queue

    Teacher->>UI: Taps "নম্বর মুছুন" (Clear Marks)
    UI->>UI: Optimistically removes marks from table
    UI->>Dexie: Writes rollback snapshot to memory
    UI->>Toast: Spawns 6s Persistent Undo Toast
    Note over Toast: 6.0s shrinking amber progress line
    alt Teacher taps Undo within 6.0s
        Teacher->>Toast: Taps "পূর্বাবস্থায় আনুন" (Undo) [48px CTA]
        Toast->>Dexie: Restores snapshot
        Dexie->>UI: Emits restored records
        UI->>Teacher: Table repopulated with green flash
    else 6.0s Timer Expires
        Toast->>Outbox: Commits deletion permanently to Outbox table
        Toast->>UI: Fades out toast (--duration-normal: 150ms)
    end
```

---

## 4. Form & Input Interaction Specifications

### 4.1 Input Ergonomics & Keyboard Mapping

| Field Type | HTML Attributes & Mode | Bengali Numeral Handling | EnterKeyHint | Autocomplete | Validation Event | Error Trigger & Message |
|:---|:---|:---|:---|:---|:---|:---|
| **Student Roll** | `type="text"`<br>`inputmode="numeric"`<br>`pattern="[0-9০-৯]*"` | `bnToEn()` automatic normalizer converts `০১-৯৯` | `enterkeyhint="next"` | `off` | `onBlur` | Empty or duplicate roll:<br>`"এই রোলের শিক্ষার্থী ইতোমধ্যে বিদ্যমান"` |
| **Bangla Name** | `type="text"`<br>`spellcheck="false"` | Trims trailing spaces, preserves conjuncts (`ক্ষ, জ্ঞ`) | `enterkeyhint="next"` | `off` | `onBlur` | Less than 2 characters:<br>`"শিক্ষার্থীর পুরো নাম বাংলায় লিখুন"` |
| **Subject Mark** | `type="text"`<br>`inputmode="decimal"`<br>`class="tabular-nums"` | Supports Bengali digits `০-৯` and decimal points | `enterkeyhint="next"`<br>(auto-advances row) | `off` | `onBlur` | Greater than subject max (e.g. >50):<br>`"নম্বর পূর্ণমানের (৫০) বেশি হতে পারে না"` |
| **Guardian Phone** | `type="tel"`<br>`inputmode="tel"`<br>`placeholder="01XXXXXXXXX"` | Auto-formats to `01XXX-XXXXXX` | `enterkeyhint="done"` | `tel` | `onBlur` | Invalid BD prefix (not 013-019) or != 11 digits:<br>`"সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন"` |

### 4.2 Large Numeric Stepper Specification (One-Thumb Mark Entry)

For mobile viewports where typing on virtual keyboards covers 50% of the screen, mark inputs provide a large touch stepper mode:

```
+-----------------------------------------------------------+
| [ - 1 ]        [      ৪২      ]        [ + 1 ]            |
| (48x48px)      |  (Tabular)   |        (48x48px)          |
| Level 2        |  Full Mark: 50|        Level 2            |
+-----------------------------------------------------------+
  Long press: -5                         Long press: +5
```

- **Tap Target**: `min-width: 48px; min-height: 48px;` (`var(--touch-target-ideal)`).
- **Haptic Feedback**: Standard subtle vibration on tap (`navigator.vibrate(10)`).
- **Boundary Clamping**: Decrement disabled at 0; increment disabled at subject full mark (e.g. 50 or 100).

### 4.3 Destructive Action Confirmations (Explicit Context Contract)

The system **never** presents ambiguous alerts like *"Are you sure?"*. Destructive actions require unambiguous confirmation naming the specific entity:

> **Modal Title**: শিক্ষার্থী ও সকল ফলাফল স্থায়ীভাবে মুছে ফেলা  
> **Body Copy**: আপনি কি নিশ্চিত যে আপনি **শ্রেণি ৩, রোল ০৫ (সুমাইয়া আক্তার)**-এর সকল বার্ষিক নম্বর ও তথ্য স্থায়ীভাবে মুছে ফেলতে চান? এই কাজটি বাতিল করা যাবে না।  
> **Safety Guard**: শিক্ষককে নিশ্চিতকরণ বাটনে ২ সেকেন্ড চাপ দিয়ে ধরে রাখতে হবে (`[ ২ সে. চেপে ধরে রাখুন ]`) অথবা রোল নম্বর `"০৫"` লিখে নিশ্চিত করতে হবে।

---

## 5. Motion Design System & Motion Inventory Table

All animations strictly use the Flagship motion tokens defined in `src/styles/tokens.css`.

### 5.1 Motion Tokens & Animation Curves

- `--duration-fast`: `90ms` (Micro hover states, icon changes, button active taps)
- `--duration-normal`: `150ms` (Dropdown menus, toast appearance, row highlight transitions)
- `--duration-slow`: `220ms` (Bottom sheet slide-up, dialog entrance, navigation transitions)
- `--duration-deliberate`: `320ms` (Large screen layout switches, full-page transitions)
- `--ease-standard`: `cubic-bezier(0.2, 0, 0, 1)` (General movement)
- `--ease-emphasized`: `cubic-bezier(0.2, 0, 0, 1)` (Attention-drawing elements)
- `--ease-decelerate`: `cubic-bezier(0, 0, 0.2, 1)` (Entering viewport elements)
- `--ease-accelerate`: `cubic-bezier(0.4, 0, 1, 1)` (Exiting elements)

### 5.2 Motion Inventory Table

| UI Element / Interaction | Animated Properties | Motion Token Duration | Easing Curve | Keyframe / Transition Behavior | Reduced Motion Alternative (`prefers-reduced-motion`) |
|:---|:---|:---:|:---:|:---|:---|
| **Mobile Bottom Sheet Entrance** | `transform: translateY()`, `opacity` | `--duration-slow` (220ms) | `--ease-decelerate` | `from: translateY(100%) opacity(0)`<br>`to: translateY(0) opacity(1)` | Instantaneous visibility toggle (`opacity: 1; transform: none;`) |
| **Mobile Bottom Sheet Dismiss** | `transform: translateY()`, `opacity` | `--duration-normal` (150ms) | `--ease-accelerate` | `from: translateY(0) opacity(1)`<br>`to: translateY(100%) opacity(0)` | Instantaneous hide |
| **Dialog Modal Scale-In** | `transform: scale()`, `opacity` | `--duration-slow` (220ms) | `--ease-emphasized` | `from: scale(0.96) opacity(0)`<br>`to: scale(1) opacity(1)` | Direct fade: `opacity: 0 -> 1` (0ms) |
| **List Row Reorder (FLIP)** | `transform: translateY()` | `--duration-normal` (150ms) | `--ease-standard` | First-Last-Invert-Play smooth interpolation | Instant swap without transition |
| **Undo Toast Slide-Up** | `transform: translateY()`, `opacity` | `--duration-normal` (150ms) | `--ease-decelerate` | `from: translateY(20px) opacity(0)`<br>`to: translateY(0) opacity(1)` | Static display at viewport bottom |
| **Undo Progress Shrink Bar** | `transform: scaleX()` | `6000ms` (Fixed timer) | `linear` | `from: scaleX(1)`<br>`to: scaleX(0)` (`transform-origin: left`) | Text countdown timer: `(৬ সে... ৫ সে...)` |
| **Skeleton Shimmer** | `background-position` | `1500ms` (Infinite loop) | `linear` | `linear-gradient(90deg, oklch(94%...) 0%, oklch(98%...) 50%, oklch(94%...) 100%)` | Static solid tint (`oklch(94% 0.005 150)`) |
| **Sync Pulse Breathing Dot** | `transform: scale()`, `opacity` | `1200ms` (Infinite loop) | `easeInOut` | `scale(0.8) opacity(0.6) -> scale(1.2) opacity(1.0)` | Static amber/green dot with text label |

---

## 6. Heuristic Evaluation (Nielsen 10) & Usability Testing Protocol

### 6.1 Heuristic Review Findings (Nielsen's 10 Principles)

| Nielsen Heuristic | Severity | Observed Issue / Vulnerability | Root Cause | Flagship UX Remedy |
|:---|:---:|:---|:---|:---|
| **H1: Visibility of System Status** | **P1** | In poor 2G connectivity, teachers were unsure if entered marks were saved or waiting for internet. | Lack of explicit local persistence badge on individual input cells. | Added micro-check icon (`CheckCircleIcon`) on blur + top offline indicator banner. |
| **H2: Match Real World & System** | **P2** | English numerals (`0-9`) rendered inside Bengali text sentences (`রোল 5 এর নম্বর 45`). | Raw database strings unmapped to Bengali numeral glyphs (`০-৯`). | Integrated `toBn()` and `bnNumerals.ts` across all rolls, marks, and dates. |
| **H3: User Control & Freedom** | **P0** | Accidental tap on "Clear Marks" instantly wiped cell data with no recovery option. | Missing rollback buffer and undo action. | Built 6s Level 5 Floating Undo Toast with Dexie rollback snapshot. |
| **H4: Consistency & Standards** | **P2** | Mobile modal dialogs clipped horizontally on 360px phones while desktop used centered modals. | Rigid fixed-width modal styling (`w-[500px]`). | Implemented responsive Bottom Sheet for `<=600px` and Centered Dialog for `>600px`. |
| **H5: Error Prevention** | **P1** | Teachers accidentally typed marks > 50 (e.g. typing 55 instead of 45). | No immediate client-side boundary clamping. | Added inline range check on keystroke with visual red border and auto-clamp warning. |
| **H6: Recognition rather than Recall** | **P2** | In FLN rubric entry, teachers had to memorize what "Band B" represented. | Only cryptic codes `[A] [B] [C] [D]` displayed. | Expanded pills with explicit descriptions: `[খ - বিকাশমান (শব্দ ভেঙে পড়তে পারে)]`. |
| **H7: Flexibility & Efficiency** | **P1** | Entering attendance for 30 students required 30 consecutive individual clicks. | Lack of batch operations. | Added "Mark All Present" (সবাই উপস্থিত) reducing taps from 30 to 3. |
| **H8: Aesthetic & Minimalist Design** | **P3** | Competing green gradients and decorative card shadows reduced contrast under sunlight. | Non-standard CSS utility classes. | Stripped decorative styling; strictly locked to OKLCH Level 0–5 elevation tokens. |
| **H9: Help Recognize & Recover** | **P1** | File import errors reported cryptic JSON parse errors (`Unexpected token at pos 44`). | Raw developer exception leaks. | Replaced with friendly Bengali guidance: `"এক্সেল ফাইলের ৩ নম্বর লাইনে রোল নম্বর অনুপস্থিত"`. |
| **H10: Help & Documentation** | **P2** | Teachers did not know how to generate encrypted backup files. | Hidden settings menu without contextual guidance. | Added step-by-step illustrated backup guide in `/app/settings#backup`. |

### 6.2 Usability Testing Protocol (3–5 Real Bangladeshi Primary Teachers)

#### Participant Profile
- **Target Users**: 3–5 Primary School Teachers from Government Primary Schools (GPS) in Manikganj / Narsingdi / Madaripur.
- **Hardware Profile**: Low-end personal Android smartphones (Walton Primo, Symphony, Samsung Galaxy A03, Android 10–12, 2GB–3GB RAM, 360px–412px screen).
- **Environment**: Bright natural daylight (simulating school veranda); intermittent 2G connection.

#### Test Protocol Script (Bilingual: English + Bengali)

```
[INTRO - BENGALI]
"আসসালামু আলাইকুম স্যার/ম্যাম। আমাদের নতুন 'বেজখণ্ড শিক্ষার্থী ট্র্যাকার' অ্যাপটি পরীক্ষা করতে আমাদের সাহায্য করার জন্য ধন্যবাদ। 
এখানে আপনার কোনো পরীক্ষা নেওয়া হচ্ছে না, বরং আমরা দেখছি আমাদের অ্যাপটি শিক্ষকদের ব্যবহারের জন্য কতটা সহজ হয়েছে। 
আপনি যেভাবে স্বাভাবিক কাজ করেন সেভাবেই করবেন এবং কোনো কিছু বুঝতে অসুবিধা হলে উচ্চস্বরে বলবেন।"

[TASK SCENARIOS]
```

| Task # | Scenario & Instructions (Bengali) | English Description | Success Criteria | Max Allowed Time | Target TCR |
|:---:|:---|:---|:---|:---:|:---:|
| **Task 1** | *"ঘণ্টা পড়েছে। ৩য় শ্রেণির ৩০ জন শিক্ষার্থীর আজকের উপস্থিতি রেকর্ড করুন। কেবল রোল ৭ এবং ১৯ অনুপস্থিত।"* | Record daily attendance for Class 3 (30 students). Rolls 07 and 19 absent. | Attendance saved with 28 present, 2 absent. Taps ≤ 6. | **15 seconds** | 100% |
| **Task 2** | *"একজন নতুন ছাত্রী ভর্তি হয়েছে। ৩য় শ্রেণিতে 'সুমাইয়া আক্তার', অভিভাবক ফোন '01712345678' নামে যুক্ত করুন।"* | Add new female student "Sumaiya Akter" with guardian phone. | Student registered with next roll. No validation errors. | **20 seconds** | 100% |
| **Task 3** | *"প্রধান শিক্ষক জানতে চাইলেন রোল ১৪ তাহমিনার ১ম প্রান্তিকের গণিত নম্বর কত। দ্রুত খুঁজে বের করুন।"* | Find Roll 14 Tahmina's Term 1 Math score using Search. | Found and displayed score within 5 seconds. | **5 seconds** | 100% |
| **Task 4** | *"৪র্থ শ্রেণির বাংলা খাতা মূল্যায়ন করছেন। রোল ০১ থেকে ০৫ পর্যন্ত নম্বর দিন (৪২, ৩৮, ৫০, ২৯, ৪৪)।"* | Enter Bangla marks for 5 students in sequence. | 5 marks entered accurately with auto-advance. | **12 seconds** | 100% |
| **Task 5** | *"ভুলবশত একটি নম্বর মুছে ফেলেছেন। ৬ সেকেন্ডের মধ্যে পূর্বাবস্থায় ফিরিয়ে আনুন।"* | Recover from accidental deletion using the 6s Undo toast. | Tapped Undo toast before expiration; data restored. | **4 seconds** | 100% |

---

## 7. Figma-Equivalent Visual Screen Specifications & Storybook Stories

All 6 key operational screens are backed by multi-viewport, high-DPI screenshots archived in `docs/design/screenshots/specs/` and synced directly with conversation artifacts.

---

### Spec 1: Dashboard (`/app/dashboard`)

#### Viewport Screenshot Visual References
- **360px Mobile (Light)**: `spec-dashboard-360-mobile-light.png`
- **360px Mobile (Dark)**: `spec-dashboard-360-mobile-dark.png`
- **768px Tablet (Light)**: `spec-dashboard-768-tablet-light.png`
- **1280px Desktop (Light)**: `spec-dashboard-1280-desktop-light.png`

```
+-----------------------------------------------------------+
| [বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়]    [২০২৬ শিক্ষাবর্ষ]   |  Header (360px)
|                                                           |
| +---------------------+   +---------------------+         |  Hero KPI Grid (2x2)
| | মোট শিক্ষার্থী      |   | আজকের উপস্থিতি      |         |  48px touch targets
| | ১০৬ জন             |   | ৯২.৪%               |         |  Tabular numerals
| +---------------------+   +---------------------+         |  Level 1 surface
|                                                           |
| +-------------------------------------------------------+ |  FLN Band Breakdown
| | প্রাথমিক পঠন দক্ষতা (FLN Reading Band Distribution)  | |  OKLCH semantic ramps
| | [দক্ষ: ৪২%] [সন্তোষজনক: ৩৮%] [রিমিডিয়াল: ২০%]       | |
| +-------------------------------------------------------+ |
+-----------------------------------------------------------+
```

#### Visual Redlines & Tokens
- **Canvas**: `var(--color-bg)` (`oklch(98.5% 0.004 150)` Light / `oklch(13% 0.012 150)` Dark)
- **KPI Card Surface**: `var(--color-surface-raised)` with `var(--shadow-xs)` and `border-radius: var(--radius-lg)` (12px).
- **Text Primary (KPI Numbers)**: `var(--font-size-h1)`, font weight 700, tabular numerals, `var(--color-text-primary)` (Contrast 18.75:1 AAA).
- **Padding & Grid**: Grid gap `8px` (`--space-8`), screen edge margins `16px` (`--space-16`).

#### Storybook Story Specification: Dashboard KPI Card
```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { KPICard } from "./KPICard";

const meta: Meta<typeof KPICard> = {
  title: "Dashboard/KPICard",
  component: KPICard,
  parameters: { layout: "centered" },
};
export default meta;

export const Default: StoryObj<typeof KPICard> = {
  args: {
    titleBn: "মোট শিক্ষার্থী",
    value: "১০৬",
    unitBn: "জন",
    trend: "+৩.২%",
    isPositive: true,
  },
};

export const LoadingSkeleton: StoryObj<typeof KPICard> = {
  args: { isLoading: true },
};

export const AtRiskWarning: StoryObj<typeof KPICard> = {
  args: {
    titleBn: "নিবিড় পরিচর্যা প্রয়োজন",
    value: "১৮",
    unitBn: "জন",
    trend: "রিমিডিয়াল গ্রুপ",
    variant: "warning",
  },
};
```

---

### Spec 2: Student List / Class Roster (`/app/roster`)

#### Viewport Screenshot Visual References
- **360px Mobile (Light)**: `spec-student-list-360-mobile-light.png`
- **360px Mobile (Dark)**: `spec-student-list-360-mobile-dark.png`
- **768px Tablet (Light)**: `spec-student-list-768-tablet-light.png`
- **1280px Desktop (Light)**: `spec-student-list-1280-desktop-light.png`

```
+-----------------------------------------------------------+
| [ শ্রেণি নির্বাচন: শ্রেণি ৩ v ]   [ ১য় প্রান্তিক v ]     |  Filter Bar (48px)
|                                                           |
| +-------------------------------------------------------+ |  Student Row Card
| | রোল ০১   আব্দুল্লাহ আল নোমান              [উপস্থিত]   | |  min-height: 52px
| | গ্রাম: চর বেজখণ্ড • অভিভাবক: ০১৭XXXXXXXX               | |  line-height: 1.65
| +-------------------------------------------------------+ |  Hind Siliguri
| +-------------------------------------------------------+ |
| | রোল ০২   ফারহানা আক্তার                  [উপস্থিত]   | |
| | গ্রাম: পাচকানি • অভিভাবক: ০১৮XXXXXXXX                  | |
| +-------------------------------------------------------+ |
+-----------------------------------------------------------+
```

#### Visual Redlines & Tokens
- **Student Row Min-Height**: `52px` (guarantees thumb accessibility on 360px devices).
- **Bangla Conjunct Safety**: `line-height: var(--line-height-body-bangla)` (`1.65`) preventing ascender/descender clipping on complex ligatures (`ক্ষ`, `জ্ঞ`, `স্ট্র`).
- **Roll Badge**: `font-weight: 700; color: var(--color-accent); font-variant-numeric: tabular-nums;`.
- **Divider Hairline**: `1px solid var(--color-border-hairline)` (`oklch(92% 0.006 150)`).

#### Storybook Story Specification: StudentRosterRow
```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { StudentRosterRow } from "./StudentRosterRow";

const meta: Meta<typeof StudentRosterRow> = {
  title: "Roster/StudentRosterRow",
  component: StudentRosterRow,
};
export default meta;

export const PresentState: StoryObj<typeof StudentRosterRow> = {
  args: {
    roll: 1,
    nameBn: "আব্দুল্লাহ আল নোমান",
    villageBn: "চর বেজখণ্ড",
    phone: "01712-345678",
    attendanceStatus: "present",
  },
};

export const AbsentState: StoryObj<typeof StudentRosterRow> = {
  args: {
    roll: 7,
    nameBn: "সুমাইয়া আক্তার",
    villageBn: "পাচকানি",
    phone: "01823-998877",
    attendanceStatus: "absent",
  },
};
```

---

### Spec 3: Student Detail & Registration Modal (`StudentFormModal.tsx`)

#### Viewport Screenshot Visual References
- **360px Mobile (Light)**: `spec-student-detail-360-mobile-light.png`
- **360px Mobile (Dark)**: `spec-student-detail-360-mobile-dark.png`
- **768px Tablet (Light)**: `spec-student-detail-768-tablet-light.png`
- **1280px Desktop (Light)**: `spec-student-detail-1280-desktop-light.png`

```
Mobile Bottom Sheet (360px Viewport):
+-----------------------------------------------------------+
|                          [ === ]   (Drag Handle)          |
| নতুন শিক্ষার্থী নিবন্ধন                                [ x ] |  Title (18px bold)
|                                                           |
| শ্রেণি: শ্রেণি ৩                রোল: ৩১ (স্বয়ংক্রিয়)     |  Auto-prefilled
|                                                           |
| শিক্ষার্থীর নাম (বাংলায়)*                                  |  inputmode="text"
| [ সুমাইয়া আক্তার                                       ] |  min-height: 48px
|                                                           |
| লিঙ্গ:  ( * ) ছাত্রী   ( ) ছাত্র                           |  48px segmented pill
|                                                           |
| অভিভাবকের মোবাইল নম্বর*                                     |  inputmode="tel"
| [ 01712-345678                                         ] |  Numeric pad
|                                                           |
| +-------------------------------------------------------+ |  Sticky Bottom CTA
| |                 সংরক্ষণ ও নিশ্চিত করুন                  | |  48px CTA button
| +-------------------------------------------------------+ |  var(--color-accent)
+-----------------------------------------------------------+
```

#### Visual Redlines & Tokens
- **Mobile Sheet Geometry**: `position: fixed; bottom: 0; max-height: 92vh; border-radius: 24px 24px 0 0; background: var(--color-surface); box-shadow: var(--elevation-4);`.
- **Drag Handle**: Width `36px`, height `4px`, `border-radius: 9999px`, background `var(--color-border)`.
- **Input Fields**: `min-height: 48px; border-radius: var(--radius-md)` (8px); `border: 1px solid var(--color-border); padding: 12px 16px;`.
- **Sticky Save CTA**: Background `var(--color-accent)` (`oklch(44% 0.14 152)`), text `oklch(100% 0 0)`, `font-weight: 600`.

---

### Spec 4: Attendance & Rapid Marks Entry Console (`/app/data-entry`)

#### Viewport Screenshot Visual References
- **360px Mobile (Light)**: `spec-attendance-marks-360-mobile-light.png`
- **360px Mobile (Dark)**: `spec-attendance-marks-360-mobile-dark.png`
- **768px Tablet (Light)**: `spec-attendance-marks-768-tablet-light.png`
- **1280px Desktop (Light)**: `spec-attendance-marks-1280-desktop-light.png`

```
+-----------------------------------------------------------+
| ৩য় শ্রেণি • ১ম প্রান্তিক • বাংলা (পূর্ণমান: ৫০)           |  Header
|                                                           |
| রোল   নাম                 নম্বর (/৫০)    অবস্থা           |
| --------------------------------------------------------- |
| ০১    আসিফ রহমান          [   ৪২   ]     ✓ সংরক্ষিত       |  Green tick on blur
| ০২    ফারহানা আক্তার      [   ৩৮   ]     ✓ সংরক্ষিত       |
| ০৩    তানভীর আহমেদ        [   ৫২   ]     ! ৫০ এর বেশি!   |  Red danger outline
| ০৪    নাদিয়া সুলতানা     [        ]     অপেক্ষমাণ       |  Active focus ring
+-----------------------------------------------------------+
```

#### Visual Redlines & Tokens
- **Active Focus Ring**: `outline: 2px solid var(--color-focus-outline); outline-offset: 2px;`.
- **Error Cell**: Background `var(--color-danger-subtle)`, border `1px solid var(--color-danger)` (`oklch(52% 0.22 28)`), text `var(--color-danger)`.
- **Debounced Save Badge**: `font-size: var(--font-size-caption)` (`12px`), color `var(--color-success)`.

---

### Spec 5: Sync, Offline & Storage Health Console (`/app/settings#sync-status`)

#### Viewport Screenshot Visual References
- **360px Mobile (Light)**: `spec-sync-conflict-360-mobile-light.png`
- **360px Mobile (Dark)**: `spec-sync-conflict-360-mobile-dark.png`
- **768px Tablet (Light)**: `spec-sync-conflict-768-tablet-light.png`
- **1280px Desktop (Light)**: `spec-sync-conflict-1280-desktop-light.png`

```
+-----------------------------------------------------------+
| ডাটাবেস ও স্টোরেজ স্বাস্থ্য (Storage & Offline Health)     |
|                                                           |
| +-------------------------------------------------------+ |
| | লোকাল ডাটাবেস: IndexedDB (Dexie v6)                   | |  100% Offline
| | স্টোরেজ স্থিতি: ১২.৪ MB ব্যবহৃত (মোট কোটা: ১.২ GB)     | |  Storage estimate
| | [============---------------------------------------] | |  Meter bar
| +-------------------------------------------------------+ |
|                                                           |
| সিঙ্ক আউটবক্স কিউ: ০টি পরিবর্তন অপেক্ষমাণ (সম্পূর্ণ সিঙ্কড)|  CheckCircleIcon
| শেষ স্থানীয় ব্যাকআপ: আজ দুপুর ১২:৩০ মিনিটে             |  Freshness pill
+-----------------------------------------------------------+
```

---

### Spec 6: Settings Screen (`/app/settings`)

#### Viewport Screenshot Visual References
- **360px Mobile (Light)**: `spec-settings-360-mobile-light.png`
- **360px Mobile (Dark)**: `spec-settings-360-mobile-dark.png`
- **768px Tablet (Light)**: `spec-settings-768-tablet-light.png`
- **1280px Desktop (Light)**: `spec-settings-1280-desktop-light.png`

```
+-----------------------------------------------------------+
| বিদ্যালয় সেটিংস (School Settings)                       |
|                                                           |
| [ বিদ্যালয় পরিচিতি ]  [ ব্যাকআপ ও নিরাপত্তা ]  [ থিম ও ভিউ ] |  Tabs (48px)
|                                                           |
| ডিসপ্লে ডেনসিটি (ঘনত্ব মোড):                              |
| ( * ) স্বাভাবিক মোড (Comfortable)   ( ) কমপ্যাক্ট মোড     |  Segmented pill
|                                                           |
| থিম নির্বাচন:                                             |
| [ ☀️ ডে-লাইট ]     [ 🌙 ডার্ক ওলেড ]     [ ⚙️ সিস্টেম ]   |  48px buttons
|                                                           |
| পাসওয়ার্ড-সুরক্ষিত এনক্রিপ্টেড ব্যাকআপ:                     |
| [ AES-256 এনক্রিপ্টেড ব্যাকআপ ডাউনলোড করুন ]              |  Primary CTA
+-----------------------------------------------------------+
```
