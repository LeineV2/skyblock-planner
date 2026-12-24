// Takes over what the planner saved while it ran on Electron, up to version 9.0: the progress and settings of
// the page (localStorage), the update channel, the window and timer settings, and the Hypixel API key.
// It happens once, at the first start. The old files stay as they are.
use crate::{key, Folder};
use rusty_leveldb::{LdbIterator, Options, DB};
use serde_json::{json, Map, Value};
use std::{env, fs, path::{Path, PathBuf}, sync::OnceLock, thread::JoinHandle, sync::Mutex};
use tauri::{AppHandle, Manager, State};

const DONE: &str = "imported";

type Found = Option<Map<String, Value>>;

pub struct Import {
    reading: Mutex<Option<JoinHandle<Found>>>,
    found: OnceLock<Found>,
}

/// The tests name their own folder and start without any old data, unless they name that too.
pub fn old_folder(test: bool) -> Option<PathBuf> {
    if let Some(folder) = env::var_os("PLANNER_OLD_DATA") {
        return Some(folder.into());
    }
    if test {
        return None;
    }
    let base = if cfg!(windows) {
        PathBuf::from(env::var_os("APPDATA")?)
    } else {
        env::var_os("XDG_CONFIG_HOME").map_or_else(|| Some(PathBuf::from(env::var_os("HOME")?).join(".config")), |dir| Some(dir.into()))?
    };
    // The Linux AppImage of the Electron version kept its data under the product name.
    let names: &[&str] = if cfg!(windows) { &["skyblock-planner"] } else { &["skyblock-planner", "SkyBlock Planner"] };
    names.iter().map(|name| base.join(name)).find(|folder| folder.is_dir()).or_else(|| Some(base.join(names[0])))
}

pub fn start(folder: &Folder, old: Option<PathBuf>) -> Import {
    let old = old.filter(|old| old.is_dir() && !folder.file(DONE).exists());
    let reading = old.map(|old| {
        for name in ["update-settings.json", "window-settings.json", "timer-position.json"] {
            if !folder.file(name).exists() {
                let _ = fs::copy(old.join(name), folder.file(name));
            }
        }
        if !folder.file(key::FILE).exists() {
            if let Some(found) = electron_key(&old) {
                key::save(folder, &found);
            }
        }
        let copy = folder.file("import");
        std::thread::spawn(move || {
            let read = page_data(&old.join("Local Storage").join("leveldb"), &copy);
            let _ = fs::remove_dir_all(&copy);
            read.map_err(|error| eprintln!("Import: {error}")).ok()
        })
    });
    Import { reading: Mutex::new(reading), found: OnceLock::new() }
}

/// The first script of every page. src/js/native.js puts the old data in place before any other script reads it.
pub fn script(app: &AppHandle) -> String {
    let import = app.state::<Import>();
    let found = import.found.get_or_init(|| import.reading.lock().unwrap().take()?.join().ok().flatten());
    let found = found.as_ref().filter(|_| !app.state::<Folder>().file(DONE).exists());
    let platform = if cfg!(windows) { "win32" } else { std::env::consts::OS };
    format!("window.plannerStart = {};", json!({ "platform": platform, "import": found }))
}

#[tauri::command]
pub fn import_done(folder: State<Folder>) {
    if let Err(error) = fs::write(folder.file(DONE), "") {
        eprintln!("Import: {error}");
    }
}

/// Chromium keeps localStorage in a LevelDB, with "_<address>\0<name>" as the keys.
fn page_data(from: &Path, copy: &Path) -> Result<Map<String, Value>, Box<dyn std::error::Error>> {
    // A copy, because opening the database changes its files, and the old app can still be running.
    let _ = fs::remove_dir_all(copy);
    fs::create_dir_all(copy)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        if entry.file_name() != "LOCK" {
            fs::copy(entry.path(), copy.join(entry.file_name()))?;
        }
    }
    let mut database = DB::open(copy, Options { create_if_missing: false, ..Options::default() })?;
    let mut entries = database.new_iter()?;
    let mut found = Map::new();
    while let Some((name, value)) = entries.next() {
        let Some(name) = name.strip_prefix(b"_app://planner\0").and_then(text) else { continue };
        found.insert(name, text(&value).ok_or("A value is not text")?.into());
    }
    Ok(found)
}

/// The first byte says how the text is saved: 0 is UTF-16, 1 is Latin-1.
fn text(data: &[u8]) -> Option<String> {
    match data.split_first()? {
        (0, rest) => {
            let units: Vec<u16> = rest.chunks_exact(2).map(|pair| u16::from_le_bytes([pair[0], pair[1]])).collect();
            Some(String::from_utf16_lossy(&units))
        }
        (1, rest) => Some(rest.iter().map(|&byte| byte as char).collect()),
        _ => None,
    }
}

/// Electron encrypts with a key of its own, which Windows in turn keeps encrypted for the user.
#[cfg(windows)]
fn electron_key(old: &Path) -> Option<String> {
    use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit, Nonce};
    use base64::Engine;
    let state: Value = serde_json::from_slice(&fs::read(old.join("Local State")).ok()?).ok()?;
    let master = base64::engine::general_purpose::STANDARD.decode(state["os_crypt"]["encrypted_key"].as_str()?).ok()?;
    let master = key::unprotect(master.strip_prefix(b"DPAPI")?)?;
    let saved = fs::read(old.join(key::FILE)).ok()?;
    let (nonce, secret) = saved.strip_prefix(b"v10")?.split_at_checked(12)?;
    let text = Aes256Gcm::new_from_slice(&master).ok()?.decrypt(Nonce::from_slice(nonce), secret).ok()?;
    String::from_utf8(text).ok().filter(|text| key::is_key(text))
}
// There it depends on the desktop, so the key has to be entered again.
#[cfg(not(windows))]
fn electron_key(_: &Path) -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_progress_saved_by_electron_is_found() {
        let copy = env::temp_dir().join(format!("planner-import-{}", std::process::id()));
        let found = page_data(Path::new("../test/electron-profile/Local Storage/leveldb"), &copy).unwrap();
        let _ = fs::remove_dir_all(&copy);
        let state: Value = serde_json::from_str(found["verplent-mining-planner-v2"].as_str().unwrap()).unwrap();
        assert_eq!(state["pins"], json!(["Titanium Drill DR-X555"]));
        assert_eq!(state["note"], json!("Größe ✓")); // Not Latin-1, so saved in the other way.
        assert_eq!(found["verplent-mining-planner-theme-desktop"], json!("burgundy"));
    }

    #[cfg(windows)]
    #[test]
    fn the_key_saved_by_electron_is_found() {
        use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit, Nonce};
        use base64::Engine;
        let old = env::temp_dir().join(format!("planner-key-{}", std::process::id()));
        fs::create_dir_all(&old).unwrap();
        let (master, nonce, secret) = ([7u8; 32], [9u8; 12], "01234567-89ab-cdef-0123-456789abcdef");
        let kept = [b"DPAPI".to_vec(), key::protect(&master).unwrap()].concat();
        let kept = base64::engine::general_purpose::STANDARD.encode(kept);
        fs::write(old.join("Local State"), json!({ "os_crypt": { "encrypted_key": kept } }).to_string()).unwrap();
        let hidden = Aes256Gcm::new_from_slice(&master).unwrap().encrypt(Nonce::from_slice(&nonce), secret.as_bytes()).unwrap();
        fs::write(old.join(key::FILE), [b"v10".to_vec(), nonce.to_vec(), hidden].concat()).unwrap();
        assert_eq!(electron_key(&old).as_deref(), Some(secret));
        fs::remove_dir_all(&old).unwrap();
    }
}
