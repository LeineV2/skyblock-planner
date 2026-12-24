// The app around the planner's pages in ../../src: its windows, its files, its updates and its connection to Hypixel.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod import;
mod key;
mod notifications;
mod pages;
mod players;
mod timer;
mod updater;
mod window;

use std::{env, fs, path::PathBuf};
use tauri::{Manager, RunEvent, WindowEvent};

/// Where the app keeps its files.
pub struct Folder(pub PathBuf);

impl Folder {
    pub fn file(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }
    pub fn read_json(&self, name: &str) -> Option<serde_json::Value> {
        serde_json::from_slice(&fs::read(self.file(name)).ok()?).ok()
    }
    pub fn write_json(&self, name: &str, value: &serde_json::Value) {
        if let Err(error) = fs::write(self.file(name), value.to_string()) {
            eprintln!("{name} not saved: {error}");
        }
    }
}

fn argument(name: &str) -> Option<String> {
    env::args().find_map(|argument| argument.strip_prefix(name).map(String::from))
}

fn main() {
    // For scripts/make-update.js: an update is made of exactly the pages inside this app.
    if let Some(file) = argument("--export-pages=") {
        fs::write(file, pages::BUILT_IN).expect("The pages were not written");
        return;
    }

    let own_folder = argument("--user-data-dir=").map(PathBuf::from); // Used by the tests.
    let mut builder = tauri::Builder::default();
    if own_folder.is_none() {
        // Must be the first plugin.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| window::focus(app)));
    }
    builder
        .plugin(tauri_plugin_opener::init())
        .register_asynchronous_uri_scheme_protocol(pages::SCHEME, |context, request, responder| {
            let app = context.app_handle().clone();
            tauri::async_runtime::spawn(async move { responder.respond(pages::answer(&app, request).await) });
        })
        .invoke_handler(tauri::generate_handler![
            import::import_done,
            key::player_has_key,
            key::player_save_key,
            key::player_remove_key,
            notifications::notifications_show,
            notifications::notifications_current,
            notifications::notifications_dismiss,
            timer::timer_open,
            timer::timer_toggle,
            updater::update_state,
            updater::update_install,
            updater::update_channel,
            window::window_glass,
            window::window_minimize,
            window::window_maximize,
            window::window_close,
            window::window_drag,
        ])
        .setup(move |app| {
            let old = import::old_folder(own_folder.is_some());
            let folder = Folder(own_folder.map_or_else(|| app.path().app_local_data_dir(), Ok)?);
            fs::create_dir_all(&folder.0)?;
            app.manage(import::start(&folder, old));
            app.manage(key::Key::default());
            app.manage(updater::start(&folder, app.package_info().version.to_string()));
            app.manage(folder);
            app.manage(timer::Timer::default());
            app.manage(notifications::Notes::default());
            window::open(app.handle())?;
            updater::check_in_background(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("The planner did not start")
        .run(|app, event| {
            let RunEvent::WindowEvent { label, event, .. } = event else { return };
            match (label.as_str(), event) {
                // The other windows belong to the planner and would otherwise keep the app running.
                (window::LABEL, WindowEvent::Destroyed) => app.exit(0),
                (window::LABEL, WindowEvent::Focused(focused)) if std::env::var_os("MEASURE_LOW").is_some() => window::save_memory(app, !focused),
                (window::LABEL, WindowEvent::Resized(_)) => window::report(app),
                (timer::LABEL, WindowEvent::CloseRequested { .. }) => timer::save_position(app),
                (timer::LABEL, WindowEvent::Destroyed) => timer::closed(app),
                _ => {}
            }
        });
}
