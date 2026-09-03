---
title: "Plugin WordPress ชนกัน"
category: "wordpress"
tags: ["wordpress", "plugin"]
related: ["white-screen-of-death"]
updated: "2026-09-03"
---

## อาการ
ฟีเจอร์หาย หรือ admin ช้าผิดปกติหลังติดตั้ง/อัปเดต plugin

## สาเหตุที่พบบ่อย
Plugin สองตัว hook จุดเดียวกัน หรือ PHP ไม่รองรับ

## วิธีตรวจ
ปิด plugin ทีละตัว แล้วทดสอบเคสเดิมอีกครั้ง

## วิธีแก้
1. คงไว้เฉพาะ plugin ที่จำเป็น
2. อัปเดต plugin และ WordPress ให้ชุดเดียวกัน
3. ล้าง cache ของ cache/security plugin

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `wp plugin list` (ถ้ามี WP-CLI)
