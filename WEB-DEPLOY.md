# AeroMed Mission — เปิดใช้งานเป็นเว็บไซต์

โปรเจกต์นี้เป็น Static Web App / PWA จึงนำขึ้น HTTPS hosting ได้โดยไม่ต้องมี Web Server ของตัวเอง ส่วนฐานข้อมูล บัญชีผู้ใช้ และไฟล์ PDF/รูปภาพใช้ Supabase เป็น backend กลาง

## โครงสร้างการใช้งาน

ผู้ใช้เปิด URL เดียว เช่น `https://aeromed.example.go.th` จากคอมพิวเตอร์ โทรศัพท์ หรือแท็บเล็ต จากนั้นเข้าสู่ระบบด้วยบัญชีของตน ข้อมูลภารกิจ บุคลากร และเอกสาร จะซิงค์กับ Workspace ของหน่วยงาน

## 1. เตรียม Supabase

1. สร้าง Supabase project
2. เปิด SQL Editor และรัน `supabase-schema.sql` ทั้งไฟล์
3. ไปที่ Authentication > URL Configuration
4. ตั้ง Site URL เป็น URL เว็บไซต์จริง เช่น `https://aeromed.example.go.th`
5. เพิ่ม Redirect URL ของเว็บไซต์จริง เช่น `https://aeromed.example.go.th/**`
6. ใช้เฉพาะ Publishable/Anon key เท่านั้น ห้ามใช้ `service_role` ในเว็บ

## 2. ตั้งค่าเว็บ

แก้ `cloud-config.js`

```js
window.AEROMED_CLOUD = {
  enabled: true,
  url: 'https://PROJECT.supabase.co',
  anonKey: 'PUBLISHABLE_OR_ANON_KEY',
  pollIntervalMs: 15000
};
```

จากนั้นแก้ `config.js` หากต้องการเปลี่ยนชื่อหน่วยงานหรือแผนกเริ่มต้น

## 3. Deploy

### Vercel

สร้าง Static Site/Project แล้วอัปโหลดโฟลเดอร์ `AeroMed-Mission` เป็น root directory โปรเจกต์นี้มี `vercel.json` ให้แล้ว ไม่ต้อง build

### Netlify

Deploy โฟลเดอร์ `AeroMed-Mission` โดยตรง โปรเจกต์นี้มี `netlify.toml` ให้แล้ว ไม่ต้อง build

### Web Server ของหน่วยงาน

อัปโหลดไฟล์ทั้งหมดไปยัง document root ของ HTTPS server เช่น Nginx, Apache หรือ IIS ต้องให้ `index.html`, `sw.js`, `manifest.webmanifest` และโฟลเดอร์ `icons/` อยู่ภายใต้ origin เดียวกัน

## 4. Custom Domain

เมื่อตั้งโดเมนจริงแล้ว ให้กลับไปแก้ Site URL / Redirect URL ใน Supabase ให้ตรงกับโดเมนนั้น หากเปลี่ยนโดเมนแต่ไม่แก้ Supabase ผู้ใช้อาจ Login/ยืนยันบัญชีแล้ว redirect ผิดหน้า

## 5. ทดสอบก่อนใช้จริง

- เปิดเว็บจากคอมและมือถือด้วย URL เดียวกัน
- สมัครและ Login
- สร้าง Workspace และเข้าร่วมจากอีกบัญชีหนึ่ง
- เพิ่มภารกิจและตรวจว่าอีกอุปกรณ์เห็นข้อมูล
- แนบ PDF/รูปภาพ และทดสอบถ่ายภาพจากโทรศัพท์ ตรวจว่าอีกอุปกรณ์เปิดได้
- ปิดอินเทอร์เน็ตชั่วคราวและเปิดเว็บที่เคยเปิดแล้ว เพื่อตรวจ PWA cache
- กลับมาออนไลน์และตรวจการซิงค์
- ทดสอบ Logout/Login และสิทธิ์ข้าม Workspace

## หมายเหตุด้านความปลอดภัย

- ใช้ HTTPS เสมอในระบบจริง
- ไม่เก็บ `service_role` key หรือรหัสผ่านฐานข้อมูลในไฟล์เว็บ
- PDF/รูปภาพใน Cloud bucket ถูกออกแบบให้เป็น Private และอาศัย RLS/Workspace membership
- ควรเปิดใช้ MFA/นโยบายรหัสผ่านขององค์กรหากนำไปใช้กับข้อมูลภายในหน่วยงาน
- หากเป็นระบบราชการจริง ควรตรวจข้อกำหนดการจัดเก็บข้อมูลของหน่วยงานก่อนนำขึ้น public cloud

## อัปเกรดเป็น v1.4
หากใช้ Supabase เดิมจาก v1.3 ให้เปิด SQL Editor แล้วรัน `supabase-schema.sql` ของ v1.4 ซ้ำอีกครั้ง เพื่อเพิ่ม RPC สำหรับเปลี่ยนชื่อหน่วยงาน โดยข้อมูลเดิมไม่ถูกลบ
