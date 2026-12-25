// The planner's own window. It can always be see-through, but only the Glass theme makes use of that:
// the other themes draw their own background and keep the title bar of Windows.
use crate::{argument, pages, updater::Updater, Folder};
use serde_json::json;
use tauri::{webview::NewWindowResponse, window::Color, AppHandle, Emitter, Manager, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

pub const LABEL: &str = "planner";
const SETTINGS: &str = "window-settings.json";

// A focused game can take the whole graphics card, and the timer overlay would then only be redrawn every few
// seconds. Drawing on the processor keeps it going, and leaves the graphics card to the game. Windows also slows
// down windows that are covered or not in use. Pop-ups play a sound without a click before it.
// JavaScript that is optimized for size needs a fifth less memory for the whole app.
// The first line is what Tauri sets by itself. All windows share one browser, so they need the same arguments.
const BROWSER: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
    --disable-gpu --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \
    --disable-background-timer-throttling --autoplay-policy=no-user-gesture-required \
    --js-flags=--optimize-for-size";

/// What every window of the app has in common.
pub fn builder<'a>(app: &'a AppHandle, label: &str, page: &str) -> WebviewWindowBuilder<'a, tauri::Wry, AppHandle> {
    let opener = app.clone();
    // For the tests, which look into the pages through this port. Telling WebView2 through the environment did not
    // open it on GitHub.
    let port = argument("--remote-debugging-port=").map(|port| format!(" --remote-debugging-port={port}"));
    WebviewWindowBuilder::new(app, label, pages::url(page))
        .use_https_scheme(true)
        .data_directory(app.state::<Folder>().file("webview"))
        .additional_browser_args(&format!("{BROWSER}{}", port.unwrap_or_default()))
        .transparent(true)
        .background_color(Color(0, 0, 0, 0)) // Otherwise Windows fills a see-through window with white.
        .visible(false) // Shown once the page is there.
        // Links open in the normal browser; the windows themselves only ever show the planner.
        .on_navigation(|url| url.as_str().starts_with(&format!("{}/", pages::ORIGIN)))
        .on_new_window(move |url, _| {
            if url.scheme() == "https" {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        })
}

pub fn title(version: &str) -> String {
    format!("SkyBlock Planner {version}")
}

pub fn open(app: &AppHandle) -> tauri::Result<()> {
    let glass = app.state::<Folder>().read_json(SETTINGS).is_some_and(|saved| saved["glass"] == true);
    builder(app, LABEL, "index.html")
        .title(title(&app.state::<Updater>().version()))
        .inner_size(1400.0, 900.0)
        .min_inner_size(480.0, 500.0)
        .center()
        .decorations(!glass)
        .on_page_load(|window, load| {
            if load.event() == tauri::webview::PageLoadEvent::Finished {
                let _ = window.show();
                report(window.app_handle());
            }
        })
        .build()?;
    Ok(())
}

pub fn planner(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(LABEL)
}

pub fn focus(app: &AppHandle) {
    if let Some(window) = planner(app) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Tells the page whether the window is maximized, for the buttons that Glass draws itself.
pub fn report(app: &AppHandle) {
    if let Some(window) = planner(app) {
        let _ = window.emit("window-maximized", window.is_maximized().unwrap_or(false));
    }
}

/// Lets WebView2 give memory back while the user is in another program, usually the game.
#[cfg(windows)]
pub fn save_memory(app: &AppHandle, on: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows::core::Interface;
    let Some(window) = planner(app) else { return };
    let _ = window.with_webview(move |webview| unsafe {
        let level = if on { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
        let set = || webview.controller().CoreWebView2()?.cast::<ICoreWebView2_19>()?.SetMemoryUsageTargetLevel(level);
        if let Err(error) = set() {
            eprintln!("Memory level not changed: {error}");
        }
    });
}

#[cfg(not(windows))]
pub fn save_memory(_: &AppHandle, _: bool) {}

/// Blurs what is behind the window, like frosted glass, and rounds its corners. Windows has no documented way to do
/// this that also works while another window is in use, but its own taskbar and many apps rely on this one.
#[cfg(windows)]
fn blur(window: &WebviewWindow, on: bool) {
    use std::ffi::c_void;
    use windows::{
        core::{s, BOOL},
        Win32::{
            Foundation::HWND,
            Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DEFAULT, DWMWCP_ROUND},
            System::LibraryLoader::{GetModuleHandleA, GetProcAddress},
        },
    };
    #[repr(C)]
    struct Accent {
        state: u32,
        flags: u32,
        color: u32,
        animation: u32,
    }
    #[repr(C)]
    struct Attribute {
        kind: u32,
        data: *mut c_void,
        size: usize,
    }
    let Ok(hwnd) = window.hwnd() else { return };
    let (mut state, mut flags, mut color) = (if on { 4 } else { 0 }, 0, 0x01000000);
    if let Ok(test) = std::env::var("MEASURE_ACCENT") {
        let parts: Vec<u32> = test.split(',').map(|part| u32::from_str_radix(part, 16).unwrap()).collect();
        if on {
            (state, flags, color) = (parts[0], parts[1], parts[2]);
        }
    }
    let mut accent = Accent { state, flags, color, animation: 0 };
    let mut attribute = Attribute { kind: 19, data: (&raw mut accent).cast(), size: size_of::<Accent>() };
    unsafe {
        let set = GetModuleHandleA(s!("user32.dll")).ok().and_then(|user| GetProcAddress(user, s!("SetWindowCompositionAttribute")));
        if let Some(set) = set {
            let set: unsafe extern "system" fn(HWND, *mut Attribute) -> BOOL = std::mem::transmute(set);
            let _ = set(hwnd, &mut attribute);
        }
        let corners = if on { DWMWCP_ROUND } else { DWMWCP_DEFAULT };
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, (&raw const corners).cast(), size_of_val(&corners) as u32);
    }
}

#[cfg(not(windows))]
fn blur(_: &WebviewWindow, _: bool) {}

#[tauri::command]
pub fn window_glass(app: AppHandle, window: WebviewWindow, on: bool) {
    blur(&window, on);
    if window.label() != LABEL || window.is_decorated().is_ok_and(|decorated| decorated != on) {
        return;
    }
    let _ = window.set_decorations(!on);
    app.state::<Folder>().write_json(SETTINGS, &json!({ "glass": on }));
}

#[tauri::command]
pub fn window_minimize(window: WebviewWindow) {
    let _ = window.minimize();
}

#[tauri::command]
pub fn window_maximize(window: WebviewWindow) {
    let _ = if window.is_maximized().unwrap_or(false) { window.unmaximize() } else { window.maximize() };
}

#[tauri::command]
pub fn window_close(window: WebviewWindow) {
    let _ = window.close();
}

#[tauri::command]
pub fn window_drag(window: WebviewWindow) {
    let _ = window.start_dragging();
}
