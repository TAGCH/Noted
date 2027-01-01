//! แปลง HTML ของโน้ตเป็น PDF หรือรูป ด้วย WebView2 ที่แอปใช้อยู่แล้ว
//! ภาษาไทยจึงตัดคำและวางสระตรงกับเบราว์เซอร์ และข้อความใน PDF ยังค้นหาหรือคัดลอกได้

use tauri::AppHandle;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RenderFormat {
    Pdf,
    Jpeg,
    Png,
}

/// ใช้เฉพาะตอนเรนเดอร์ ไฟล์ .html ที่ส่งออกไม่มีส่วนนี้
const RENDER_CSS: &str = "<style>html{background:#fff}body{box-sizing:border-box;margin:0 auto;max-width:none;padding:40px;overflow-wrap:break-word}td,th{overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow:visible}pre code{white-space:inherit}@media print{body{padding:0}h1,h2,h3,h4,h5,h6{break-after:avoid}img,tr,blockquote{break-inside:avoid}img{max-height:250mm}thead{display:table-header-group}}</style></head>";

fn with_render_css(html: &str) -> String {
    html.replacen("</head>", RENDER_CSS, 1)
}

#[cfg(windows)]
pub async fn render(app: AppHandle, html: String, format: RenderFormat) -> Result<Vec<u8>, String> {
    tauri::async_runtime::spawn_blocking(move || webview::render(&app, &with_render_css(&html), format))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(not(windows))]
pub async fn render(_app: AppHandle, _html: String, _format: RenderFormat) -> Result<Vec<u8>, String> {
    Err("ส่งออก PDF และรูปได้เฉพาะบน Windows".into())
}

#[cfg(windows)]
mod webview {
    use super::RenderFormat;
    use base64::Engine;
    use serde_json::{json, Value};
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::mpsc;
    use std::time::Duration;
    use tauri::{AppHandle, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
    use webview2_com::{CallDevToolsProtocolMethodCompletedHandler, CoTaskMemPWSTR};

    const PAGE_WIDTH: u32 = 840;
    /// Chromium วาดภาพเดียวได้สูงสุดราว 16384 พิกเซล เกินนี้ภาพจะซ้ำหรือว่าง
    const MAX_IMAGE_PX: f64 = 16_000.0;
    const STEP_TIMEOUT: Duration = Duration::from_secs(60);

    static NEXT_ID: AtomicU32 = AtomicU32::new(0);

    /// ปิดหน้าต่างซ่อนเสมอ แม้ออกกลางทางเพราะผิดพลาด
    struct HiddenPage(WebviewWindow);

    impl Drop for HiddenPage {
        fn drop(&mut self) {
            let _ = self.0.destroy();
        }
    }

    impl HiddenPage {
        fn open(app: &AppHandle) -> Result<Self, String> {
            let label = format!("export-{}", NEXT_ID.fetch_add(1, Ordering::Relaxed));
            let blank = "about:blank".parse().map_err(|_| fail("about:blank"))?;
            // label นี้ไม่อยู่ใน capabilities หน้านี้จึงเรียกคำสั่งของแอปไม่ได้
            WebviewWindowBuilder::new(app, label, WebviewUrl::External(blank))
                .visible(false)
                .focused(false)
                .skip_taskbar(true)
                .inner_size(f64::from(PAGE_WIDTH), 800.0)
                .build()
                .map(Self)
                .map_err(fail)
        }

        fn call(&self, method: &'static str, params: Value) -> Result<Value, String> {
            let (tx, rx) = mpsc::channel::<Result<String, String>>();
            let params = params.to_string();
            self.0
                .with_webview(move |webview| {
                    let on_error = tx.clone();
                    let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |status, body| {
                        let _ = tx.send(status.map(|_| body).map_err(|e| e.to_string()));
                        Ok(())
                    }));
                    let method = CoTaskMemPWSTR::from(method);
                    let params = CoTaskMemPWSTR::from(params.as_str());
                    let sent = unsafe {
                        webview.controller().CoreWebView2().and_then(|core| {
                            core.CallDevToolsProtocolMethod(
                                *method.as_ref().as_pcwstr(),
                                *params.as_ref().as_pcwstr(),
                                &handler,
                            )
                        })
                    };
                    if let Err(e) = sent {
                        let _ = on_error.send(Err(e.to_string()));
                    }
                })
                .map_err(fail)?;
            let body = rx.recv_timeout(STEP_TIMEOUT).map_err(fail)?.map_err(fail)?;
            serde_json::from_str(&body).map_err(fail)
        }

        fn eval(&self, expression: &str) -> Result<Value, String> {
            let out = self.call(
                "Runtime.evaluate",
                json!({ "expression": expression, "awaitPromise": true, "returnByValue": true }),
            )?;
            Ok(out["result"]["value"].clone())
        }

        fn set_viewport(&self, height: u32, scale: f64) -> Result<(), String> {
            self.call(
                "Emulation.setDeviceMetricsOverride",
                json!({ "width": PAGE_WIDTH, "height": height, "deviceScaleFactor": scale, "mobile": false }),
            )
            .map(|_| ())
        }
    }

    pub fn render(app: &AppHandle, html: &str, format: RenderFormat) -> Result<Vec<u8>, String> {
        let page = HiddenPage::open(app)?;
        let tree = page.call("Page.getFrameTree", json!({}))?;
        let frame = tree["frameTree"]["frame"]["id"].clone();
        // ใส่เนื้อหาตรงเข้าหน้า about:blank จึงไม่มีไฟล์ชั่วคราว และโน้ตอ้างไฟล์ file:// ในเครื่องไม่ได้
        page.call("Page.setDocumentContent", json!({ "frameId": frame, "html": html }))?;
        // รูปจากเน็ตที่โหลดไม่ขึ้นต้องไม่ทำให้ค้าง
        page.eval(
            "Promise.race([Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.complete || new Promise((r) => { i.onload = i.onerror = r; }))]), new Promise((r) => setTimeout(r, 15000))]).then(() => true)",
        )?;

        let result = match format {
            RenderFormat::Pdf => page.call(
                "Page.printToPDF",
                json!({
                    "paperWidth": 8.27, "paperHeight": 11.69,
                    "marginTop": 0.7, "marginBottom": 0.7, "marginLeft": 0.7, "marginRight": 0.7,
                    "printBackground": true,
                }),
            )?,
            RenderFormat::Jpeg | RenderFormat::Png => {
                page.set_viewport(800, 1.0)?;
                let height = page
                    .eval("Math.ceil(document.body.getBoundingClientRect().height)")?
                    .as_f64()
                    .ok_or_else(|| fail("height"))?
                    .max(1.0);
                if height > MAX_IMAGE_PX {
                    return Err("โน้ตยาวเกินกว่าจะเป็นรูปเดียว ให้ส่งออกเป็น PDF แทน".into());
                }
                page.set_viewport(height as u32, (MAX_IMAGE_PX / height).min(2.0))?;
                let mut params = json!({
                    "format": if format == RenderFormat::Jpeg { "jpeg" } else { "png" },
                    "captureBeyondViewport": true,
                    "clip": { "x": 0, "y": 0, "width": PAGE_WIDTH, "height": height, "scale": 1 },
                });
                if format == RenderFormat::Jpeg {
                    params["quality"] = json!(92);
                }
                page.call("Page.captureScreenshot", params)?
            }
        };
        let data = result["data"].as_str().ok_or_else(|| fail("data"))?;
        base64::engine::general_purpose::STANDARD.decode(data).map_err(fail)
    }

    fn fail(e: impl std::fmt::Display) -> String {
        format!("สร้างไฟล์ไม่สำเร็จ: {e}")
    }
}
