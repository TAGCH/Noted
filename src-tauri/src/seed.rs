pub const SUPPORT_TEMPLATE: &str = r#"## อาการ


## สาเหตุที่พบบ่อย


## วิธีตรวจ


## วิธีแก้


## คำสั่ง / ลิงก์ที่เกี่ยวข้อง

"#;

pub struct SampleNote {
    pub category: &'static str,
    pub slug: &'static str,
    pub title: &'static str,
    pub tags: &'static [&'static str],
    pub related: &'static [&'static str],
    pub body: &'static str,
}

pub fn samples() -> Vec<SampleNote> {
    vec![
        SampleNote {
            category: "wordpress",
            slug: "white-screen-of-death",
            title: "WordPress ขาวทั้งหน้า (White Screen of Death)",
            tags: &["wordpress", "php", "plugin", "memory"],
            related: &["plugin-conflict"],
            body: r#"## อาการ
เปิดเว็บแล้วได้หน้าว่างสีขาว ไม่มีข้อความ error หรือเข้า wp-admin ไม่ได้

## สาเหตุที่พบบ่อย
- Plugin หรือ theme PHP fatal error
- memory_limit ต่ำเกินไป
- ไฟล์ wp-config.php / .htaccess เสียหายหลังอัปเดต

## วิธีตรวจ
1. เปิด `WP_DEBUG` ชั่วคราวใน `wp-config.php`
2. ดู `wp-content/debug.log` และ error log ของ PHP/hosting
3. เปลี่ยนชื่อโฟลเดอร์ `wp-content/plugins` เป็น `plugins-off` เพื่อตัด plugin ทั้งชุด

## วิธีแก้
1. ถ้าหน้ากลับมา ให้เปิด plugin ทีละตัวจนเจอตัวที่พัง แล้วอัปเดตหรือปิดตัวนั้น
2. ถ้ายังขาวอยู่ ให้สลับเป็น theme ค่าเริ่มต้น (เช่น Twenty Twenty-Four)
3. เพิ่ม `memory_limit` (เช่น 256M) แล้วรีเฟรช
4. กู้ `.htaccess` โดยบันทึก permalink ใหม่ใน wp-admin

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- ดู PHP error บนเซิร์ฟเวอร์ / hosting panel
- บทความที่เกี่ยวข้อง: plugin conflict
"#,
        },
        SampleNote {
            category: "wordpress",
            slug: "plugin-conflict",
            title: "Plugin WordPress ชนกัน",
            tags: &["wordpress", "plugin"],
            related: &["white-screen-of-death"],
            body: r#"## อาการ
ฟีเจอร์หาย, ปุ่มไม่ทำงาน, หรือ admin ช้าผิดปกติหลังติดตั้ง/อัปเดต plugin

## สาเหตุที่พบบ่อย
Plugin สองตัว hook จุดเดียวกัน หรือเวอร์ชัน PHP ไม่รองรับ

## วิธีตรวจ
ปิด plugin ทีละตัว (หรือใช้ Health Check / troubleshooting mode) แล้วทดสอบเคสเดิมอีกครั้ง

## วิธีแก้
1. คงไว้เฉพาะ plugin ที่จำเป็นต่อเคส
2. อัปเดต plugin และ WordPress ให้ชุดเดียวกัน
3. ถ้าเป็น cache/security plugin ให้ล้าง cache และอนุญาต path ของ REST API

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `wp plugin list` (ถ้ามี WP-CLI)
"#,
        },
        SampleNote {
            category: "domain",
            slug: "dns-not-propagating",
            title: "DNS ยังไม่ Propagate / ชี้โดเมนไม่ขึ้น",
            tags: &["dns", "domain", "a-record", "nameserver"],
            related: &["whois-locked"],
            body: r#"## อาการ
เปิดเว็บด้วยโดเมนแล้วยังโชว์หน้าเก่า, NXDOMAIN, หรือชี้ IP ผิด ทั้งที่แก้ DNS แล้ว

## สาเหตุที่พบบ่อย
- แก้ที่ DNS zone ผิดชุด (ยังใช้ nameserver เจ้าเดิม)
- TTL ยังไม่หมด
- แก้ A/CNAME ไม่ครบ www และ apex

## วิธีตรวจ
1. เช็ค nameserver จริงจาก WHOIS ว่าตรงกับที่กำลังแก้โซน
2. ตรวจ A / CNAME / NS ด้วย lookup จากหลาย resolver
3. เทียบ apex (`example.com`) กับ `www`

## วิธีแก้
1. แก้ record ที่โซนของ nameserver ที่ WHOIS ชี้เท่านั้น
2. รอตาม TTL (บ่อยครั้ง 5 นาที–24 ชั่วโมง)
3. อย่าใส่ CNAME ที่ apex ถ้า DNS ของผู้ให้บริการไม่รองรับ ALIAS/ANAME

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `dig NS example.com +short`
- `dig A example.com`
- `dig A www.example.com`
"#,
        },
        SampleNote {
            category: "domain",
            slug: "whois-locked",
            title: "โดเมนย้ายไม่ได้ / Status clientTransferProhibited",
            tags: &["domain", "whois", "transfer", "lock"],
            related: &["dns-not-propagating"],
            body: r#"## อาการ
ขอย้าย registrar ไม่ผ่าน หรือได้รหัส EPP แล้วแต่ติด lock

## สาเหตุที่พบบ่อย
- Domain lock / clientTransferProhibited
- อายุจดยังไม่ครบ 60 วันหลังจดหรือหลังย้าย
- อีเมลผู้จดไม่ยืนยัน

## วิธีตรวจ
อ่าน status ใน WHOIS และเช็ควันจด/วันย้ายล่าสุด

## วิธีแก้
1. ปิด registrar lock ที่แผงผู้ให้บริการ
2. ขอ EPP/Auth code ใหม่หลังปลดล็อก
3. ถ้าติด 60-day lock ต้องรอตามนโยบาย ICANN/ผู้ให้บริการ

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- WHOIS status: `clientTransferProhibited`, `clientUpdateProhibited`
"#,
        },
        SampleNote {
            category: "email",
            slug: "spf-fail",
            title: "เมลเข้า Spam / SPF fail",
            tags: &["email", "spf", "dns", "smtp"],
            related: &[],
            body: r#"## อาการ
เมลจากโดเมนลูกค้าตก Spam หรือถูกปฏิเสธ โดย header ระบุ SPF fail / permerror

## สาเหตุที่พบบ่อย
- TXT SPF มากกว่า 1 รายการ
- ส่งจาก IP/โฮสต์ที่ไม่ได้ใส่ใน SPF (เช่น SMTP ของเว็บ, สำนักงาน, ESP)
- include ซ้อนจนเกิน lookup limit (10)

## วิธีตรวจ
1. ดู TXT ของ apex ว่ามี SPF กี่ record
2. เทียบ IP ที่ส่งจริงใน header `Received` กับกลไกใน SPF
3. ตรวจ DMARC ว่า policy เป็น quarantine/reject หรือยัง

## วิธีแก้
1. รวมเป็น SPF เดียว เช่น `v=spf1 include:_spf.google.com include:spf.protection.outlook.com ~all`
2. เพิ่ม `ip4:` ของ SMTP ที่ใช้จริง
3. ลด include ที่ไม่ใช้แล้ว แล้วส่งเมลทดสอบใหม่

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `dig TXT example.com +short`
"#,
        },
        SampleNote {
            category: "ssl",
            slug: "cert-mismatch",
            title: "ใบ SSL ไม่ตรงโดเมน (Name mismatch)",
            tags: &["ssl", "https", "nginx", "apache"],
            related: &["dns-not-propagating"],
            body: r#"## อาการ
เบราว์เซอร์ขึ้น NET::ERR_CERT_COMMON_NAME_INVALID หรือใบรับรองเป็นของโดเมนอื่น

## สาเหตุที่พบบ่อย
- vhost ชี้ใบของโดเมนเก่า
- เปิด HTTPS ทั้งที่ DNS ยังชี้ IP เครื่องอื่น
- ออกใบแค่ apex แต่เข้าผ่าน www (หรือกลับกัน)

## วิธีตรวจ
1. เทียบโดเมนบนแถบที่อยู่กับ SAN ของใบ
2. เช็คว่า DNS ชี้ IP ของเครื่องที่ติดตั้งใบนี้
3. ดู vhost/server_name และไฟล์ certificate ที่โหลดจริง

## วิธีแก้
1. ออกใบใหม่ให้ครบทั้ง apex และ www (SAN)
2. ติดตั้งใบใน vhost ที่ถูกต้อง แล้วรีโหลด nginx/apache
3. รอ DNS ชี้ IP ใหม่ก่อนบังคับ HTTPS

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- `echo | openssl s_client -servername example.com -connect example.com:443 2>/dev/null | openssl x509 -noout -subject -ext subjectAltName`
"#,
        },
        SampleNote {
            category: "hosting",
            slug: "disk-quota-full",
            title: "โฮสต์เต็ม / อัปโหลดไม่ได้",
            tags: &["hosting", "disk", "inode"],
            related: &[],
            body: r#"## อาการ
อัปโหลดสื่อใน WordPress ไม่ได้, เมลค้าง, หรือเว็บ error เรื่อง disk/quota

## สาเหตุที่พบบ่อย
- โควต้าพื้นที่เต็ม
- inode เต็มจากไฟล์แคช/backup จำนวนมาก
- log โตไม่หมุนเวียน

## วิธีตรวจ
ดู usage ในแผงโฮสต์ ทั้ง disk และ inode แล้วหาโฟลเดอร์ใหญ่ใน `wp-content/uploads`, backup, cache

## วิธีแก้
1. ลบ backup เก่าและแคช plugin
2. หมุนเวียน/ลบ access log ที่โต
3. เพิ่มแพ็กเกจถ้าใช้งานจริงเกินโควต้า

## คำสั่ง / ลิงก์ที่เกี่ยวข้อง
- ใน SSH (ถ้ามี): `du -h --max-depth=2`
"#,
        },
    ]
}
