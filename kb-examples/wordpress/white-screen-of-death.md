---
title: "WordPress ขาวทั้งหน้า (White Screen of Death)"
category: "wordpress"
tags: ["wordpress", "php", "plugin", "memory"]
related: ["plugin-conflict"]
updated: "2026-09-03"
---

## อาการ
เปิดเว็บแล้วได้หน้าว่างสีขาว ไม่มีข้อความ error หรือเข้า wp-admin ไม่ได้

## สาเหตุที่พบบ่อย
- Plugin หรือ theme PHP fatal error
- memory_limit ต่ำเกินไป
- ไฟล์ wp-config.php / .htaccess เสียหายหลังอัปเดต

## วิธีตรวจ
1. เปิด `WP_DEBUG` ชั่วคราวใน `wp-config.php`
2. ดู `wp-content/debug.log` และ error log ของ PHP/hosting
3. เปลี่ยนชื่อโฟลเดอร์ `wp-content/plugins` เป็น `plugins-off`

## วิธีแก้
1. เปิด plugin ทีละตัวจนเจอตัวที่พัง
2. สลับเป็น theme ค่าเริ่มต้นถ้ายังขาว
3. เพิ่ม `memory_limit` แล้วรีเฟรช
4. กู้ `.htaccess` โดยบันทึก permalink ใหม่

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- ดู PHP error บนเซิร์ฟเวอร์ / hosting panel
