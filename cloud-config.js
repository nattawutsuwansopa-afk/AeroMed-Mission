// AeroMed Mission Cloud Configuration
// 1) สร้าง Supabase project
// 2) รันไฟล์ supabase-schema.sql ใน SQL Editor
// 3) ใส่ Project URL และ Publishable/Anon key ด้านล่าง แล้วเปลี่ยน enabled เป็น true
window.AEROMED_CLOUD = {
  enabled: false,
  url: 'https://YOUR_PROJECT.supabase.co',
  anonKey: 'YOUR_SUPABASE_ANON_KEY',
  pollIntervalMs: 15000
};
