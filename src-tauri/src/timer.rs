// The timer overlay: a small window that stays on top of the game. src/js/timer.js runs the timer itself.
use crate::{window, Folder};
use serde_json::json;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State};

pub const LABEL: &str = "timer";
const POSITION: &str = "timer-position.json";
const SIZE: LogicalSize<f64> = LogicalSize::new(268.0, 116.0);

#[derive(Default)]
pub struct Timer {
    open: AtomicBool,
}

fn position(app: &AppHandle) -> Option<PhysicalPosition<i32>> {
    if let Some(saved) = app.state::<Folder>().read_json(POSITION) {
        let (x, y) = (saved["x"].as_f64()?, saved["y"].as_f64()?);
        // The screen it was on can be gone by now.
        let visible = app.available_monitors().ok()?.iter().any(|screen| {
            let (at, size, scale) = (screen.position(), screen.size(), screen.scale_factor());
            let middle = (x + SIZE.width * scale / 2.0, y + SIZE.height * scale / 2.0);
            middle.0 > at.x.into()
                && middle.0 < f64::from(at.x) + f64::from(size.width)
                && middle.1 > at.y.into()
                && middle.1 < f64::from(at.y) + f64::from(size.height)
        });
        if visible {
            return Some(PhysicalPosition::new(x as i32, y as i32));
        }
    }
    let screen = app.primary_monitor().ok()??;
    let (area, scale) = (screen.work_area(), screen.scale_factor());
    Some(PhysicalPosition::new(
        area.position.x + area.size.width as i32 - ((SIZE.width + 24.0) * scale) as i32,
        area.position.y + (24.0 * scale) as i32,
    ))
}

fn report(app: &AppHandle) {
    let _ = app.emit_to(window::LABEL, "timer-open", app.state::<Timer>().open.load(Ordering::Relaxed));
}

pub fn save_position(app: &AppHandle) {
    if let Some(at) = app.get_webview_window(LABEL).and_then(|window| window.outer_position().ok()) {
        app.state::<Folder>().write_json(POSITION, &json!({ "x": at.x, "y": at.y }));
    }
}

pub fn closed(app: &AppHandle) {
    app.state::<Timer>().open.store(false, Ordering::Relaxed);
    if let Some(planner) = window::planner(app) {
        prioritize(&planner, false);
    }
    report(app);
}

#[tauri::command]
pub fn timer_open(timer: State<Timer>) -> bool {
    timer.open.load(Ordering::Relaxed)
}

// async, because on Windows a command that is not can't open a window.
#[tauri::command]
pub async fn timer_toggle(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(LABEL) {
        return window.close().map_err(|error| error.to_string());
    }
    if app.state::<Timer>().open.swap(true, Ordering::Relaxed) {
        return Ok(()); // A second click while it opens.
    }
    let built = window::builder(&app, LABEL, "timer.html")
        .title("SkyBlock Planner Timer")
        .inner_size(SIZE.width, SIZE.height)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .focused(false)
        .focusable(false) // Clicks and scrolling reach the timer, but the game keeps the keyboard.
        .on_page_load(|window, load| {
            if load.event() == tauri::webview::PageLoadEvent::Finished {
                if let Some(at) = position(window.app_handle()) {
                    let _ = window.set_position(at);
                }
                let _ = window.show();
                prioritize(&window, true);
            }
        })
        .build();
    if let Err(error) = built {
        app.state::<Timer>().open.store(false, Ordering::Relaxed);
        return Err(error.to_string());
    }
    report(&app);
    Ok(())
}

/// Windows favours the program in front, so the processes that draw the timer get a higher priority.
#[cfg(windows)]
fn prioritize(window: &tauri::WebviewWindow, high: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment8, ICoreWebView2ProcessInfoCollection};
    use windows::{
        core::Interface,
        Win32::{
            Foundation::CloseHandle,
            System::Threading::{OpenProcess, SetPriorityClass, ABOVE_NORMAL_PRIORITY_CLASS, NORMAL_PRIORITY_CLASS, PROCESS_SET_INFORMATION},
        },
    };
    let class = if high { ABOVE_NORMAL_PRIORITY_CLASS } else { NORMAL_PRIORITY_CLASS };
    let _ = window.with_webview(move |webview| unsafe {
        let set = |pid: u32| -> windows::core::Result<()> {
            let process = OpenProcess(PROCESS_SET_INFORMATION, false, pid)?;
            let result = SetPriorityClass(process, class);
            CloseHandle(process)?;
            result
        };
        let run = || -> windows::core::Result<()> {
            set(std::process::id())?;
            let processes: ICoreWebView2ProcessInfoCollection = webview.environment().cast::<ICoreWebView2Environment8>()?.GetProcessInfos()?;
            let mut count = 0;
            processes.Count(&mut count)?;
            for i in 0..count {
                let mut pid = 0;
                processes.GetValueAtIndex(i)?.ProcessId(&mut pid)?;
                let _ = set(pid as u32); // One of them can have ended meanwhile.
            }
            Ok(())
        };
        if let Err(error) = run() {
            eprintln!("Priority not changed: {error}");
        }
    });
}

#[cfg(not(windows))]
fn prioritize(_: &tauri::WebviewWindow, _: bool) {}
