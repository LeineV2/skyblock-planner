// Serves the planner's pages to its windows, from the pack inside the app or from a newer one that updater.rs downloaded.
use crate::{import, players, updater::Updater};
use bytes::Bytes;
use memmap2::Mmap;
use std::{
    fs::File,
    io::{Cursor, Read},
    path::Path,
};
use tauri::{
    http::{header, Request, Response, StatusCode},
    AppHandle, Manager,
};
use zip::ZipArchive;

// Saved progress (localStorage) belongs to this address. Changing it would make users lose their data.
pub const SCHEME: &str = "app";
pub const ORIGIN: &str = if cfg!(windows) { "https://app.localhost" } else { "app://localhost" };

pub const BUILT_IN: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/pages.zip"));

/// Cheap to clone: the copies share the data.
#[derive(Clone)]
pub struct Pages(ZipArchive<Cursor<Bytes>>);

impl Pages {
    pub fn built_in() -> Self {
        Self::open(Bytes::from_static(BUILT_IN)).expect("The app has no pages")
    }

    pub fn open(data: Bytes) -> Result<Self, String> {
        let pages = Self(ZipArchive::new(Cursor::new(data)).map_err(|error| error.to_string())?);
        pages.read("index.html").ok_or("There is no index.html")?;
        Ok(pages)
    }

    /// Reads the parts of the file that are needed when they are needed, so it doesn't take up memory as a whole.
    pub fn open_file(file: &Path) -> Result<Self, String> {
        let file = File::open(file).map_err(|error| error.to_string())?;
        // Safety: only updater.rs touches these files, and it never changes one, it only adds and removes them.
        let data = unsafe { Mmap::map(&file) }.map_err(|error| error.to_string())?;
        Self::open(Bytes::from_owner(data))
    }

    fn read(&self, name: &str) -> Option<Vec<u8>> {
        let mut archive = self.0.clone();
        let mut file = archive.by_name(name).ok()?;
        let mut data = Vec::with_capacity(file.size() as usize);
        file.read_to_end(&mut data).ok()?;
        Some(data)
    }
}

pub fn url(page: &str) -> tauri::WebviewUrl {
    tauri::WebviewUrl::CustomProtocol(format!("{SCHEME}://localhost/{page}").parse().unwrap())
}

fn kind(name: &str) -> &'static str {
    match name.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "json" => "application/json",
        "png" => "image/png",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "webp" => "image/webp",
        _ => "application/octet-stream",
    }
}

pub fn response(status: u16, kind: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(StatusCode::from_u16(status).unwrap_or(StatusCode::BAD_GATEWAY))
        .header(header::CONTENT_TYPE, kind)
        .header(header::CACHE_CONTROL, "no-store") // An update replaces the files under the same names.
        .body(body)
        .unwrap()
}

pub async fn answer(app: &AppHandle, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = request.uri().path().trim_start_matches('/').to_string();
    match path.as_str() {
        "native/start.js" => return response(200, kind("js"), import::script(app).into_bytes()),
        "native/config" => return response(200, kind("json"), players::config().into_bytes()),
        "native/fetch" => return players::fetch(app, request.uri().query().unwrap_or_default()).await,
        _ => {}
    }
    let pages = app.state::<Updater>().pages();
    let file = tauri::async_runtime::spawn_blocking(move || pages.read(&path).map(|data| (kind(&path), data))).await;
    match file {
        Ok(Some((kind, data))) => response(200, kind, data),
        _ => response(404, "text/plain", b"Not found".to_vec()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_app_has_its_pages_and_refuses_a_broken_pack() {
        let pages = Pages::built_in();
        assert!(pages.read("js/planner.js").is_some_and(|data| data.len() > 100_000));
        assert!(pages.read("js/missing.js").is_none());
        assert!(Pages::open(Bytes::from_static(b"not an update")).is_err());
    }
}
