# Deploy Checklist

1. ตั้งค่า `config.js` ชื่อหน่วย/แผนก
2. รัน `supabase-schema.sql`
3. ตั้งค่า `cloud-config.js` และเปิด `enabled: true`
4. ทดสอบสมัคร > Login > สร้าง workspace > เพิ่มบุคลากร > เพิ่มภารกิจ
5. เปิดอีกอุปกรณ์ Login > เข้าร่วม workspace > ตรวจว่าข้อมูลซิงค์
6. ทดสอบ Offline โดยปิดอินเทอร์เน็ต แก้ข้อมูล แล้วเปิดอินเทอร์เน็ตกลับ
7. เปิดผ่าน HTTPS เพื่อให้ Service Worker/PWA ทำงานเต็มรูปแบบ
8. อย่าเก็บ service_role key ไว้ในไฟล์เว็บ
