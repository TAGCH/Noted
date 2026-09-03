---
title: "เมลเข้า Spam / SPF fail"
category: "email"
tags: ["email", "spf", "dns", "smtp"]
related: []
updated: "2026-09-03"
---

## อาการ
เมลตก Spam หรือถูกปฏิเสธ โดย header ระบุ SPF fail / permerror

## สาเหตุที่พบบ่อย
TXT SPF เกิน 1 รายการ, ส่งจาก IP ที่ไม่ได้ใส่ใน SPF, include เกิน lookup limit

## วิธีตรวจ
ดู TXT ของ apex, เทียบ IP ใน header Received กับ SPF, ดู DMARC policy

## วิธีแก้
รวมเป็น SPF เดียว เพิ่ม `ip4:` ของ SMTP ที่ใช้จริง ลด include ที่ไม่ใช้

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `dig TXT example.com +short`
