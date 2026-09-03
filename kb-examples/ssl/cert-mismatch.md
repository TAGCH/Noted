---
title: "ใบ SSL ไม่ตรงโดเมน (Name mismatch)"
category: "ssl"
tags: ["ssl", "https", "nginx", "apache"]
related: ["dns-not-propagating"]
updated: "2026-09-03"
---

## อาการ
NET::ERR_CERT_COMMON_NAME_INVALID หรือใบเป็นของโดเมนอื่น

## สาเหตุที่พบบ่อย
vhost ชี้ใบเก่า, DNS ยังชี้ IP คนละเครื่อง, ออกใบแค่ apex แต่เข้า www

## วิธีตรวจ
เทียบโดเมนกับ SAN ของใบ, เช็ค DNS กับ IP, ดู certificate ใน vhost

## วิธีแก้
ออกใบ SAN ให้ครบ apex+www ติดตั้งใน vhost ที่ถูก แล้วรีโหลด nginx/apache

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `openssl s_client -servername example.com -connect example.com:443`
