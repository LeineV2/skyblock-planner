// Downloads new versions of the planner. An update is usually one data file with the pages, which the app loads
// instead of its own. No installer and no new program runs, so Windows has nothing to block or ask about.
// Only a change of the app itself needs a new program: the installer on Windows, which then runs without any
// questions, or the new AppImage on Linux, which takes the place of the old one.
use crate::{pages::Pages, players, window, Folder};
use base64::Engine;
use bytes::Bytes;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha512};
use std::{cmp::Ordering, env, fs, path::PathBuf, process::Command, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

const RELEASES: &str = "https://github.com/verplent/skyblock-planner/releases/";
const SETTINGS: &str = "update-settings.json";
/// "native" in package.json. The pages of an update only fit an app with the same number.
const NATIVE: &str = env!("PLANNER_NATIVE");

// GitHub only hands out the files of an Actions run to people who are signed in, so build.yml also
// puts the newest build in a pre-release that anyone can download.
fn channel_paths(channel: &str) -> (&'static str, &'static str) {
    match channel {
        "actions" => ("download/actions-build/", "tag/actions-build"),
        _ => ("latest/download/", "latest"),
    }
}

type Version = [u64; 3];

fn parse(text: &str) -> Option<Version> {
    let parts: Vec<u64> = text.split('.').map(|part| part.parse().ok()).collect::<Option<_>>()?;
    parts.try_into().ok()
}

fn compare(a: &str, b: &str) -> Ordering {
    parse(a).cmp(&parse(b))
}

/// What the update button shows. src/js/updates.js has a text for every status.
#[derive(Clone, Serialize)]
pub struct Status {
    status: &'static str, // off, idle, checking, latest, downloading, ready, installer or error
    current: String,
    channel: String,
    version: Option<String>,
    progress: u64,
    back: bool,
}

#[derive(Deserialize)]
struct Latest {
    version: String,
    #[serde(default)]
    native: u64,
    #[serde(flatten)]
    pages: Package,
    installer: Option<Package>,
    appimage: Option<Package>, // Added once Linux is built too, which is a few minutes later.
}

#[derive(Clone, Deserialize)]
struct Package {
    file: String,
    size: u64,
    sha512: String,
}

pub struct Updater {
    installed: String,
    status: Mutex<Status>,
    pages: Mutex<Pages>,
    /// Set if the version that is ready changes the app itself.
    program: Mutex<Option<Package>>,
    running: tokio::sync::Mutex<()>,
}

impl Updater {
    pub fn pages(&self) -> Pages {
        self.pages.lock().unwrap().clone()
    }
    pub fn version(&self) -> String {
        self.status.lock().unwrap().current.clone()
    }
    fn status(&self) -> Status {
        self.status.lock().unwrap().clone()
    }
}

/// Running from source never updates, unless a test names an update server.
fn enabled() -> bool {
    !cfg!(debug_assertions) || env::var_os("PLANNER_UPDATE_URL").is_some()
}

fn pack(folder: &Folder, version: &str) -> PathBuf {
    folder.file("updates").join(format!("{version}.pages"))
}

/// The downloaded versions, the newest first.
fn downloaded(folder: &Folder) -> Vec<String> {
    let files = fs::read_dir(folder.file("updates")).into_iter().flatten().flatten();
    let mut versions: Vec<String> = files
        .filter_map(|file| Some(file.file_name().to_str()?.strip_suffix(".pages")?.to_string()))
        .filter(|version| parse(version).is_some())
        .collect();
    versions.sort_by(|a, b| compare(b, a));
    versions
}

fn load(folder: &Folder, installed: &str, version: &str) -> Result<Pages, String> {
    if version == installed {
        return Ok(Pages::built_in());
    }
    let file = pack(folder, version);
    let pages = Pages::open_file(&file);
    if pages.is_err() {
        let _ = fs::remove_file(file);
    }
    pages
}

/// Loads the newest version on this PC: the installed one, or a newer one that was downloaded.
pub fn start(folder: &Folder, installed: String) -> Updater {
    let settings = folder.read_json(SETTINGS).unwrap_or_default();
    let mut current = installed.clone();
    let mut pages = Pages::built_in();
    if enabled() {
        let mut versions = downloaded(folder);
        versions.retain(|version| compare(version, &installed).is_gt());
        // A version that the user went back from does not start again.
        let back = &settings["back"];
        if let (Some(from), Some(to)) = (back["from"].as_str(), back["to"].as_str()) {
            if versions.first().is_some_and(|first| first == from) && (to == installed || pack(folder, to).exists()) {
                versions.retain(|version| compare(version, to).is_le());
            }
        }
        for version in versions {
            match load(folder, &installed, &version) {
                Ok(found) => {
                    (current, pages) = (version, found);
                    break;
                }
                Err(error) => eprintln!("Version {version} does not start: {error}"),
            }
        }
        remove_others(folder, &current);
    }
    let channel = if settings["channel"] == "actions" { "actions" } else { "releases" };
    let status = Status {
        status: if enabled() { "idle" } else { "off" },
        current,
        channel: channel.into(),
        version: None,
        progress: 0,
        back: false,
    };
    Updater { installed, status: Mutex::new(status), pages: Mutex::new(pages), program: Default::default(), running: Default::default() }
}

/// Everything but the version in use. Windows keeps a file that is still being read; the next start removes it.
fn remove_others(folder: &Folder, keep: &str) {
    for file in fs::read_dir(folder.file("updates")).into_iter().flatten().flatten() {
        if file.path() != pack(folder, keep) {
            let _ = fs::remove_file(file.path());
        }
    }
}

fn set(app: &AppHandle, change: impl FnOnce(&mut Status)) {
    let status = {
        let updater = app.state::<Updater>();
        let mut status = updater.status.lock().unwrap();
        change(&mut status);
        status.clone()
    };
    let _ = app.emit_to(window::LABEL, "update-state", status);
}

fn write_settings(app: &AppHandle, change: Value) {
    let folder = app.state::<Folder>();
    let mut settings = folder.read_json(SETTINGS).filter(Value::is_object).unwrap_or_else(|| json!({}));
    for (name, value) in change.as_object().unwrap() {
        settings[name] = value.clone();
    }
    folder.write_json(SETTINGS, &settings);
}

async fn fetch(app: &AppHandle, file: &str) -> Result<reqwest::Response, String> {
    let feeds = env::var("PLANNER_UPDATE_URL").unwrap_or_else(|_| RELEASES.into());
    let (feed, _) = channel_paths(&app.state::<Updater>().status().channel);
    let answer = players::client().get(format!("{feeds}{feed}{file}")).send().await;
    answer.and_then(|answer| answer.error_for_status()).map_err(|error| error.to_string())
}

async fn download(app: &AppHandle, package: &Package) -> Result<Bytes, String> {
    let mut parts = fetch(app, &package.file).await?.bytes_stream();
    let mut data = Vec::with_capacity(package.size.min(100_000_000) as usize);
    while let Some(part) = parts.next().await {
        data.extend_from_slice(&part.map_err(|error| error.to_string())?);
        let progress = (data.len() as u64 * 100 / package.size.max(1)).min(100);
        if progress != app.state::<Updater>().status().progress {
            set(app, |status| status.progress = progress);
        }
    }
    let hash = base64::engine::general_purpose::STANDARD.encode(Sha512::digest(&data));
    if hash != package.sha512 {
        return Err("The download is damaged".into());
    }
    Ok(data.into())
}

async fn check(app: &AppHandle) -> Result<(), String> {
    set(app, |status| status.status = "checking");
    let latest: Latest = fetch(app, "update.json").await?.json().await.map_err(|error| error.to_string())?;
    let files = [Some(&latest.pages), latest.installer.as_ref(), latest.appimage.as_ref()];
    if parse(&latest.version).is_none() || files.iter().flatten().any(|package| package.file.contains(['/', '\\'])) {
        return Err("update.json is not valid".into());
    }
    let updater = app.state::<Updater>();
    let folder = app.state::<Folder>();
    let Status { current, channel, .. } = updater.status();
    // Someone who leaves the Actions builds goes back to the latest release, which can be older.
    let back = channel == "releases" && compare(&current, &latest.version).is_gt();
    // Builds the user no longer wants, downloaded but never started. The next start would run them.
    for version in downloaded(&folder) {
        if version != current && compare(&version, &latest.version).is_gt() {
            let _ = fs::remove_file(pack(&folder, &version));
        }
    }
    if !back && !compare(&latest.version, &current).is_gt() {
        set(app, |status| status.status = "latest");
        return Ok(());
    }
    // After going back, start() skips the newer version that is still there.
    let settings = json!({ "back": if back { json!({ "from": current, "to": latest.version }) } else { Value::Null } });
    // A change of the app itself is part of the .exe, so that rare update does need the installer. So does
    // going back to before the installed version.
    if latest.native.to_string() != NATIVE || compare(&updater.installed, &latest.version).is_gt() {
        let appimage = env::var_os("APPIMAGE").is_some();
        if appimage && latest.appimage.is_none() {
            set(app, |status| status.status = "latest"); // It is not out for Linux yet.
            return Ok(());
        }
        // If it was installed before and this is still the old version, something on this PC stops it. The user can
        // then download it from the browser.
        let tried = folder.read_json(SETTINGS).is_some_and(|settings| settings["tried"] == latest.version.as_str());
        let program = if cfg!(windows) { latest.installer } else { latest.appimage.filter(|_| appimage) };
        let program = program.filter(|_| !tried);
        let ready = if program.is_some() { "ready" } else { "installer" };
        *updater.program.lock().unwrap() = program;
        write_settings(app, settings);
        set(app, |status| (status.status, status.version, status.back) = (ready, Some(latest.version), back));
        return Ok(());
    }
    *updater.program.lock().unwrap() = None;
    let file = pack(&folder, &latest.version);
    if latest.version != updater.installed && !file.exists() {
        let version = latest.version.clone();
        set(app, |status| (status.status, status.version, status.progress) = ("downloading", Some(version), 0));
        let data = download(app, &latest.pages).await?;
        Pages::open(data.clone())?;
        let save = || -> std::io::Result<()> {
            fs::create_dir_all(folder.file("updates"))?;
            // Renamed only once complete, so that start() never sees half a file.
            fs::write(file.with_extension("part"), &data)?;
            fs::rename(file.with_extension("part"), &file)
        };
        save().map_err(|error| error.to_string())?;
    }
    write_settings(app, settings);
    set(app, |status| (status.status, status.version, status.back) = ("ready", Some(latest.version), back));
    Ok(())
}

async fn run(app: &AppHandle) {
    let updater = app.state::<Updater>();
    let Ok(_guard) = updater.running.try_lock() else {
        drop(updater.running.lock().await); // The check that is running already will do.
        return;
    };
    if let Err(error) = check(app).await {
        eprintln!("Update failed: {error}");
        set(app, |status| status.status = "error");
    }
}

pub fn check_in_background(app: &AppHandle) {
    if enabled() {
        let app = app.clone();
        tauri::async_runtime::spawn(async move { run(&app).await });
    }
}

#[tauri::command]
pub fn update_state(updater: State<Updater>) -> Status {
    updater.status()
}

/// Runs the installer, which waits for the app to close and then starts the new version.
#[cfg(windows)]
fn replace_program(app: &AppHandle, data: &[u8]) -> std::io::Result<()> {
    let folder = app.state::<Folder>().file("updates"); // The next start empties it.
    let file = folder.join("setup.exe");
    fs::create_dir_all(&folder)?;
    fs::write(&file, data)?;
    let mut installer = Command::new(file);
    installer.args(["/S", "/UPDATE", "/R"]);
    if env::args().len() > 1 {
        installer.arg("/ARGS").args(env::args().skip(1)); // Start it again in the same way. Has to be the last one.
    }
    installer.spawn().map(drop)
}

/// Puts the new AppImage in the place of this one, and starts it once the app is closed.
#[cfg(not(windows))]
fn replace_program(_: &AppHandle, data: &[u8]) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let file = PathBuf::from(env::var_os("APPIMAGE").ok_or(std::io::ErrorKind::NotFound)?);
    let part = file.with_extension("part");
    fs::write(&part, data)?;
    fs::set_permissions(&part, fs::Permissions::from_mode(0o755))?;
    fs::rename(&part, &file)?;
    // Only one planner can run at a time, so the new one has to wait for the end of this one.
    // install-linux.sh can start the app through a file of its own, which then runs it on the system's WebKit.
    let again = env::var_os("PLANNER_LAUNCHER").map_or(file, PathBuf::from);
    let mut start = Command::new("sh");
    start.args(["-c", r#"while kill -0 "$0" 2>/dev/null; do sleep 0.1; done; exec "$@""#, &std::process::id().to_string()]);
    start.arg(again).args(env::args().skip(1));
    for name in ["APPIMAGE", "APPDIR", "ARGV0", "OWD", "PLANNER_LAUNCHER"] {
        start.env_remove(name); // These describe the old AppImage.
    }
    start.spawn().map(drop)
}

async fn install_program(app: &AppHandle, package: &Package, version: &str) -> Result<(), String> {
    set(app, |status| (status.status, status.progress) = ("downloading", 0));
    let data = download(app, package).await?;
    write_settings(app, json!({ "tried": version }));
    replace_program(app, &data).map_err(|error| error.to_string())?;
    // Closed like the user would do it, so that everything is saved.
    if let Some(planner) = window::planner(app) {
        let _ = planner.close();
    }
    Ok(())
}

/// One click takes the user all the way to the newest version. If only the pages change, the window just loads them.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    if !enabled() {
        return Ok(());
    }
    let updater = app.state::<Updater>();
    if updater.status().status != "ready" {
        run(&app).await;
    }
    let status = updater.status();
    if status.status == "installer" {
        let page = format!("{RELEASES}{}", channel_paths(&status.channel).1);
        return app.opener().open_url(page, None::<&str>).map_err(|error| error.to_string());
    }
    let (Some(version), "ready") = (status.version, status.status) else { return Ok(()) };
    let program = updater.program.lock().unwrap().clone();
    if let Some(package) = program {
        let _guard = updater.running.lock().await;
        if let Err(error) = install_program(&app, &package, &version).await {
            eprintln!("The new version is not installed: {error}");
            set(&app, |status| status.status = "installer");
        }
        return Ok(());
    }
    let folder = app.state::<Folder>();
    match load(&folder, &updater.installed, &version) {
        Ok(pages) => *updater.pages.lock().unwrap() = pages,
        Err(error) => {
            eprintln!("Version {version} does not start: {error}");
            set(&app, |status| status.status = "error");
            return Ok(());
        }
    }
    if !status.back {
        remove_others(&folder, &version); // Going back keeps the newer one, which start() then skips.
    }
    {
        let mut status = updater.status.lock().unwrap();
        (status.current, status.status, status.back) = (version.clone(), "idle", false);
    }
    for window in app.webview_windows().values() {
        let _ = window.reload();
    }
    if let Some(planner) = window::planner(&app) {
        let _ = planner.set_title(&window::title(&version));
    }
    check_in_background(&app);
    Ok(())
}

#[tauri::command]
pub async fn update_channel(app: AppHandle, channel: String) {
    if !enabled() || !["releases", "actions"].contains(&channel.as_str()) {
        return;
    }
    write_settings(&app, json!({ "channel": channel, "back": null }));
    // A check that is still running belongs to the old choice.
    drop(app.state::<Updater>().running.lock().await);
    set(&app, |status| status.channel = channel);
    run(&app).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_are_compared_by_number() {
        assert!(compare("9.0.10", "9.0.9").is_gt());
        assert!(compare("9.1.0", "9.0.99").is_gt());
        assert!(parse("9.0").is_none() && parse("9.0.x").is_none());
    }
}
