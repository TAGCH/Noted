---
title: "โฮสต์เต็ม / อัปโหลดไม่ได้"
category: "hosting"
tags: ["hosting", "disk", "inode"]
related: []
updated: "2026-09-03"
---

## อาการ
อัปโหลดสื่อไม่ได้, เมลค้าง, หรือ error เรื่อง disk/quota

## สาเหตุที่พบบ่อย
โควต้าเต็ม, inode เต็มจากแคช/backup, log โต

## วิธีตรวจ
ดู usage ทั้ง disk และ inode ในแผงโฮสต์

## วิธีแก้
ลบ backup/แคชเก่า หมุนเวียน log หรือเพิ่มแพ็กเกจ

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `du -h --max-depth=2`
