// Pop-ups for upcoming events: a small window in the corner that stays on top of the game.
// Windows holds back its own notifications while a game runs in fullscreen, so these don't use them.
// src/js/notifications.js decides when to show one, src/js/notification.js draws them.
use crate::window;
use serde::{Deserialize, Serialize};
use std::{sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, WebviewWindow};

const LABEL: &str = "notifications";
const WIDTH: f64 = 340.0;
const ROW: f64 = 76.0; // The height of one pop-up with its gap, as in src/css/notification.css.
const MAX: usize = 5;
const SHOWN: Duration = Duration::from_secs(5);

#[derive(Deserialize)]
pub struct Event {
    title: String,
    text: String,
}

#[derive(Clone, Serialize)]
pub struct Note {
    id: u64,
    title: String,
    text: String,
    sound: bool,
}

#[derive(Default)]
pub struct Notes {
    list: Mutex<Vec<Note>>,
    last_id: Mutex<u64>,
    update: tokio::sync::Mutex<()>, // One change of the window at a time.
}

fn place(window: &WebviewWindow, rows: usize) -> tauri::Result<()> {
    let height = rows as f64 * ROW;
    window.set_size(LogicalSize::new(WIDTH, height))?;
    if let Some(screen) = window.primary_monitor()? {
        let (area, scale) = (screen.work_area(), screen.scale_factor());
        window.set_position(PhysicalPosition::new(
            area.position.x + area.size.width as i32 - ((WIDTH + 16.0) * scale) as i32,
            area.position.y + area.size.height as i32 - ((height + 8.0) * scale) as i32,
        ))?;
    }
    Ok(())
}

async fn update(app: &AppHandle) -> tauri::Result<()> {
    let notes = app.state::<Notes>();
    let _guard = notes.update.lock().await;
    let list = notes.list.lock().unwrap().clone();
    match app.get_webview_window(LABEL) {
        Some(window) if list.is_empty() => window.destroy(),
        Some(window) => {
            place(&window, list.len())?;
            window.emit("notifications-current", list)
        }
        None if list.is_empty() => Ok(()),
        None => {
            let window = window::builder(app, LABEL, "notification.html")
                .title("SkyBlock Planner Notifications")
                .inner_size(WIDTH, ROW)
                .decorations(false)
                .shadow(false)
                .resizable(false)
                .maximizable(false)
                .skip_taskbar(true)
                .always_on_top(true)
                .focused(false)
                .focusable(false) // The game keeps the keyboard.
                .on_page_load(|window, load| {
                    if load.event() == tauri::webview::PageLoadEvent::Finished {
                        let _ = window.show();
                    }
                })
                .build()?;
            place(&window, list.len())
        }
    }
}

async fn dismiss(app: &AppHandle, ids: &[u64]) {
    let changed = {
        let notes = app.state::<Notes>();
        let mut list = notes.list.lock().unwrap();
        let before = list.len();
        list.retain(|note| !ids.contains(&note.id));
        list.len() != before
    };
    if changed {
        if let Err(error) = update(app).await {
            eprintln!("Pop-up: {error}");
        }
    }
}

#[tauri::command]
pub async fn notifications_show(app: AppHandle, notes: Vec<Event>, sound: bool) -> Result<(), String> {
    if notes.is_empty() {
        return Ok(());
    }
    let added: Vec<u64> = {
        let state = app.state::<Notes>();
        let (mut list, mut last) = (state.list.lock().unwrap(), state.last_id.lock().unwrap());
        let ids = notes.into_iter().enumerate().map(|(i, Event { title, text })| {
            *last += 1;
            list.push(Note { id: *last, title, text, sound: sound && i == 0 }); // One sound for all that arrive together.
            *last
        });
        let ids = ids.collect();
        let extra = list.len().saturating_sub(MAX);
        list.drain(..extra);
        ids
    };
    let later = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SHOWN).await;
        dismiss(&later, &added).await;
    });
    update(&app).await.map_err(|error| error.to_string())
}

#[tauri::command]
pub fn notifications_current(notes: State<Notes>) -> Vec<Note> {
    notes.list.lock().unwrap().clone()
}

#[tauri::command]
pub async fn notifications_dismiss(app: AppHandle, id: u64) {
    dismiss(&app, &[id]).await;
}
