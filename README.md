# AeroMed Mission

**ระบบบริหารกำลังพลและภารกิจเวชศาสตร์การบิน** แบบ PWA / Offline-first รองรับคอมพิวเตอร์ แท็บเล็ต และโทรศัพท์

## ความสามารถ

- Dashboard สรุปกำลังพล ภารกิจปัจจุบัน ผู้ปฏิบัติงาน และผู้พร้อมใช้งาน
- จัดชุดภารกิจ พร้อมตรวจวันภารกิจทับซ้อนอัตโนมัติ
- บันทึกช่วงไม่พร้อมปฏิบัติภารกิจของบุคลากร
- ประวัติภารกิจ ค้นหา กรอง และพิมพ์/PDF
- สมัครใช้งาน / เข้าสู่ระบบด้วยอีเมลและรหัสผ่าน
- สร้างพื้นที่หน่วยงาน หรือเข้าร่วมด้วยรหัสหน่วยงาน
- Cloud sync ข้ามอุปกรณ์ พร้อม local cache และ conflict merge
- PWA ติดตั้งบนหน้าจอหลักและใช้งานต่อเมื่ออินเทอร์เน็ตหลุด
- สำรอง/นำเข้าข้อมูล JSON

## เปิดใช้งานแบบ Local

ห้ามเปิด `index.html` ด้วย `file://` หากต้องการ PWA ให้เปิดผ่าน HTTP server

```bash
python -m http.server 8080
```

แล้วเปิด `http://localhost:8080`

## เปิด Cloud Sync

1. สร้าง Supabase project
2. เปิด SQL Editor และรันไฟล์ `supabase-schema.sql` ทั้งไฟล์
3. ไปที่ Authentication > URL Configuration แล้วตั้ง Site URL/Redirect URL เป็นโดเมนที่ใช้เปิด AeroMed Mission
4. หากต้องการสมัครแล้วเข้าได้ทันที ให้ปิด Confirm email; หากเปิด Confirm email ผู้ใช้ต้องยืนยันอีเมลก่อนเข้าสู่ระบบ
5. แก้ `cloud-config.js`

```js
window.AEROMED_CLOUD = {
  enabled: true,
  url: 'https://PROJECT.supabase.co',
  anonKey: 'PUBLISHABLE_OR_ANON_KEY',
  pollIntervalMs: 15000
};
```

> ใช้เฉพาะ Publishable/Anon key ในเว็บ **ห้ามใส่ service_role key**

6. อัปโหลดโฟลเดอร์นี้ขึ้น Static HTTPS hosting
7. อุปกรณ์ทุกเครื่องเปิด URL เดียวกัน แล้ว Login ด้วยบัญชีของตน
8. ผู้ใช้คนแรกเลือก **สร้างหน่วยงานใหม่** ระบบจะแสดงรหัสหน่วยงานในเมนูบัญชี
9. ผู้ใช้คนอื่นสมัคร/เข้าสู่ระบบ แล้วเลือก **เข้าร่วมหน่วยงานเดิม** ด้วยรหัสดังกล่าว

## โครงสร้างข้อมูลและสิทธิ์

- Admin: ผู้สร้างพื้นที่หน่วยงาน
- Editor: ผู้เข้าร่วมด้วยรหัสหน่วยงาน
- Viewer: schema รองรับ แต่ UI รุ่นนี้ยังไม่มีหน้าจอเปลี่ยนสิทธิ์
- RLS จำกัดการอ่าน/แก้ไขข้อมูลเฉพาะสมาชิกของ workspace
- ข้อมูล Cloud เก็บเป็น workspace state พร้อม version สำหรับ optimistic concurrency

## ไฟล์สำคัญ

- `index.html` — หน้าหลัก / Login / Register
- `app.js` — งานภารกิจ กำลังพล UI และ local cache
- `cloud.js` — Auth, Workspace, Sync และ conflict handling
- `cloud-config.js` — ตั้งค่า Supabase
- `supabase-schema.sql` — ตาราง RPC และ RLS
- `manifest.webmanifest`, `sw.js` — PWA / Offline cache
- `test.mjs` — ชุดทดสอบ logic เดิม

## การย้ายข้อมูลจากเวอร์ชันเดิม

หากเครื่องเดิมมีข้อมูลอยู่แล้ว เมื่อสร้าง Cloud workspace ใหม่ที่ยังว่าง โปรแกรมจะใช้ข้อมูล Local ของเครื่องเป็นชุดเริ่มต้นและส่งขึ้น Cloud อัตโนมัติ ควรสำรอง JSON ก่อนเริ่มเชื่อม Cloud ครั้งแรก
