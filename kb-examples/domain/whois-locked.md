---
title: "โดเมนย้ายไม่ได้ / Status clientTransferProhibited"
category: "domain"
tags: ["domain", "whois", "transfer", "lock"]
related: ["dns-not-propagating"]
updated: "2026-09-03"
---

## อาการ
ขอย้าย registrar ไม่ผ่าน หรือได้ EPP แล้วแต่ติด lock

## สาเหตุที่พบบ่อย
Domain lock, อายุจดยังไม่ครบ 60 วัน, อีเมลผู้จดไม่ยืนยัน

## วิธีตรวจ
อ่าน status ใน WHOIS และวันจด/วันย้ายล่าสุด

## วิธีแก้
1. ปิด registrar lock
2. ขอ EPP ใหม่หลังปลดล็อก
3. ถ้าติด 60-day lock ต้องรอ

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- WHOIS: `clientTransferProhibited`
