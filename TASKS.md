# Shared Agent Coordination (3 Terminals - e-ed)

## Subject Queue (Ordered Top to Bottom)
- List: 0228, MC38, M208, 0220, M122, 0125, 0130
*(หรือดึงรายวิชาทั้งหมดจากหน้าเว็บแล้วเรียงตามลำดับที่แสดงจากบนลงล่าง)*

## Terminal 1 (Code & 403 Fixer)
- **Status:** แก้ HTTP 403 lesson completion เสร็จและ live-verify แล้ว — upstream `/heartbeat` ไม่บังคับ dwell/session-open ต่อบทเรียน (ทดสอบ isolated + frontend sequence + rapid-fire 12 โพสต์ ล้วน HTTP 200); 403 ในเบราว์เซอร์น่าจะเป็น account-level pacing ภายใต้ batch ต่อเนื่อง; แก้ไข: (1) `services/edClient.js` ส่งต่อข้อความ upstream จริงจาก `body.error||body.message` (เดิมทิ้งข้อความ เหลือ bare 403), (2) `public/app.js` lesson 403 → `needsReview` ให้ batch cooldown 30→60→120s ทำงาน (เดิม swallow error), (3) `routes/sync.js` log สถานะ+ข้อความ; ทดสอบ `624733` ผ่าน local route → HTTP 200 `success:true` 0×403, regression tests (`test-lesson-403-msg.js`, `test-lesson-419.js`) ผ่าน, server restart แล้ว (PID 41256)
- **Allowed Files:** `services/*`, `routes/*`, `public/*`

## Terminal 2 (Quiz Solver — TOP TO BOTTOM ⬇️)
- **Direction:** ทำจากวิชาแรก (บนสุด) ไล่ลงล่าง (`0228 -> MC38 -> ...`)
- **Current Course / ItemID:** 0125 (courseid 4926) / 625205
- **Completed ItemIDs:** 901985, 852281, 905645, 905649, 905653, 905657, 905661, 905665, 905669, 905673, 843257, 843273, 843289, 843301, 845169, 845173, 845177, 852313, 845181, 845189, 852317, 845185, 859649, 624025, 649653, 624781, 624837, 624789, 624813, 649713, 624665, 624993, 649749, 624697
- **Deferred (<100%):** 852285 (M122 Post U1, 74/75 = 99%, 2 attempts - Phase 2 retry; hypothesis: equipment 179922 key unsettled), 852289 (M122 Pre U2, 74/75 = 99% - Phase 2 retry), 852293 (M122 Post U2, 74/75 = 99% - Phase 2 retry; 180011 hypothesis ruled out), 852297 (M122 Pre U3, 74/75 = 99% - Phase 2 retry), 852301 (M122 Post U3, 74/75 = 99% - Phase 2 retry), 624817 (0125 Post U2, 9/10 = 90%, 2 attempts - Phase 2 retry; 917969 flip ruled out), 625017 (0125 Post U3, 3/10 = 30%, 2 attempts - Phase 2 retry; client-verified semantic selections all 10 both attempts, server key differs on 7)

## Terminal 3 (Quiz Solver — BOTTOM TO TOP ⬆️)
- **Direction:** ทำจากวิชาสุดท้าย (ล่างสุด) ไล่ขึ้นบน (`0130 -> 0125 -> ...`)
- **Current Course / ItemID:** 0125 (courseid 4926) / 624025 (หัวข้อแรก, lesson) — หมายเหตุ: บัญชีในแท็บเรายัง 0/21 บน 0125 ขณะที่ Terminal 2 อยู่บนบัญชี/เซสชันแยก จึงทำต่อในแท็บเราโดย dedupe ผ่าน DB เสมอ
- **Completed ItemIDs:** 954185, 954189, 954229, 954233, 954237, 954241, 954245, 954249, 954253, 954257, 954261, 954265, 954269, 954273, 954277, 954281 (0130 = 100% แล้ว)