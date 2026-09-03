---
title: "DNS ยังไม่ Propagate / ชี้โดเมนไม่ขึ้น"
category: "domain"
tags: ["dns", "domain", "a-record", "nameserver"]
related: ["whois-locked"]
updated: "2026-09-03"
---

## อาการ
เปิดโดเมนแล้วยังโชว์หน้าเก่า, NXDOMAIN, หรือชี้ IP ผิด ทั้งที่แก้ DNS แล้ว

## สาเหตุที่พบบ่อย
แก้โซนผิดชุด (nameserver ไม่ตรง) / TTL ยังไม่หมด / ไม่ครบ www กับ apex

## วิธีตรวจ
1. เช็ค nameserver จาก WHOIS
2. ตรวจ A / CNAME / NS จากหลาย resolver
3. เทียบ apex กับ www

## วิธีแก้
1. แก้ record ที่โซนของ nameserver ที่ WHOIS ชี้เท่านั้น
2. รอตาม TTL
3. อย่าใส่ CNAME ที่ apex ถ้าผู้ให้บริการไม่รองรับ ALIAS

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `dig NS example.com +short`
- `dig A example.com`
