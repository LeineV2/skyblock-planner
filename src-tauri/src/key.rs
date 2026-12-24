// The user's own Hypixel API key. It stays on this PC and is only sent to Hypixel. The pages never get to see it.
use crate::{players, Folder};
use serde_json::{json, Value};
use std::{fs, sync::Mutex};
use tauri::{AppHandle, Manager, State};

pub const FILE: &str = "hypixel-key";

/// None: not read yet.
#[derive(Default)]
pub struct Key(Mutex<Option<Option<String>>>);

impl Key {
    pub fn get(&self, folder: &Folder) -> Option<String> {
        let read = || String::from_utf8(unprotect(&fs::read(folder.file(FILE)).ok()?)?).ok();
        self.0.lock().unwrap().get_or_insert_with(read).clone()
    }
}

/// Only this Windows user can read what is encrypted here.
#[cfg(windows)]
pub fn protect(data: &[u8]) -> Option<Vec<u8>> {
    crypt(data, true)
}
#[cfg(windows)]
pub fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    crypt(data, false)
}
#[cfg(windows)]
fn crypt(data: &[u8], protect: bool) -> Option<Vec<u8>> {
    use windows::Win32::{
        Foundation::{LocalFree, HLOCAL},
        Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB},
    };
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if protect {
            CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output).ok()?;
        } else {
            CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output).ok()?;
        }
        let result = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(output.pbData.cast())));
        Some(result)
    }
}

// Elsewhere the file is only readable by the user, see save().
#[cfg(not(windows))]
pub fn protect(data: &[u8]) -> Option<Vec<u8>> {
    Some(data.to_vec())
}
#[cfg(not(windows))]
pub fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    Some(data.to_vec())
}

/// Without encryption nothing is written, and the key only lasts until the app closes.
pub fn save(folder: &Folder, key: &str) {
    let Some(data) = protect(key.as_bytes()) else { return };
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let written = options.open(folder.file(FILE)).and_then(|mut file| std::io::Write::write_all(&mut file, &data));
    if let Err(error) = written {
        eprintln!("The key was not saved: {error}");
    }
}

pub fn is_key(text: &str) -> bool {
    let parts: Vec<&str> = text.split('-').collect();
    parts.iter().map(|part| part.len()).eq([8, 4, 4, 4, 12]) && parts.iter().all(|part| part.bytes().all(|c| c.is_ascii_hexdigit()))
}

#[tauri::command]
pub fn player_has_key(key: State<Key>, folder: State<Folder>) -> Value {
    json!({ "saved": key.get(&folder).is_some(), "needed": false })
}

#[tauri::command]
pub async fn player_save_key(app: AppHandle, key: String) -> Result<(), &'static str> {
    let key = key.trim();
    if !is_key(key) {
        return Err("bad-key");
    }
    // Fails if Hypixel does not know the key.
    match players::request("https://api.hypixel.net/v2/counts", Some(key)).await.map(|answer| answer.status().as_u16()) {
        Err(_) => return Err("offline"),
        Ok(403) => return Err("bad-key"),
        Ok(429) => return Err("busy"),
        Ok(200..=299) => {}
        Ok(_) => return Err("hypixel-down"),
    }
    *app.state::<Key>().0.lock().unwrap() = Some(Some(key.to_string()));
    save(&app.state::<Folder>(), key);
    Ok(())
}

#[tauri::command]
pub fn player_remove_key(key: State<Key>, folder: State<Folder>) {
    *key.0.lock().unwrap() = Some(None);
    let _ = fs::remove_file(folder.file(FILE));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_protected_key_can_be_read_again() {
        let secret = protect(b"secret").unwrap();
        assert_eq!(unprotect(&secret).unwrap(), b"secret");
        assert_eq!(secret == b"secret", !cfg!(windows));
    }

    #[test]
    fn only_hypixel_keys_are_keys() {
        assert!(is_key("01234567-89ab-cdef-0123-456789abcdef"));
        assert!(!is_key("01234567-89ab-cdef-0123-456789abcdeg"));
        assert!(!is_key("0123456789abcdef0123456789abcdef"));
    }
}
