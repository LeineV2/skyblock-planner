// The connection to Mojang, Hypixel and the price list for players-worker/index.js, which does the rest.
// The worker can't ask them itself: they don't answer web pages, and it must not know the API key.
use crate::{key::Key, pages, Folder};
use serde_json::json;
use std::{env, sync::OnceLock, time::Duration};
use tauri::{http::Response, AppHandle, Manager, Url};

const HOSTS: [&str; 5] = ["api.mojang.com", "sessionserver.mojang.com", "hypixel.odtheking.com", "api.hypixel.net", "raw.githubusercontent.com"];

/// The planner's own server (see server/), like https://name.vercel.app. Empty: there is none.
const SERVER: &str = "";

fn server() -> Option<Url> {
    env::var("PLANNER_PLAYER_SERVER").unwrap_or_else(|_| SERVER.into()).parse().ok()
}

pub fn config() -> String {
    let wait: u64 = env::var("PLANNER_PROXY_WAIT").ok().and_then(|text| text.parse().ok()).unwrap_or(15_000);
    json!({ "server": server(), "proxyWait": wait }).to_string()
}

pub fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent("SkyBlock-Planner")
            .connect_timeout(Duration::from_secs(20))
            .build()
            .expect("No network client")
    })
}

pub async fn request(address: &str, key: Option<&str>) -> Result<reqwest::Response, String> {
    let url: Url = address.parse().map_err(|_| "Not an address")?;
    let host = url.host_str().unwrap_or_default();
    let own = server().is_some_and(|server| server.origin() == url.origin());
    if !own && (url.scheme() != "https" || !HOSTS.contains(&host)) {
        return Err(format!("{host} is not allowed"));
    }
    let target = match env::var("PLANNER_PLAYERS_URL") {
        // Stands in for every host in the tests.
        Ok(test) if !own => format!("{test}{host}{}{}", url.path(), url.query().map(|query| format!("?{query}")).unwrap_or_default()),
        _ => url.to_string(),
    };
    let mut request = client().get(target).timeout(Duration::from_secs(25));
    if let Some(key) = key {
        request = request.header("API-Key", key);
    }
    request.send().await.map_err(|error| error.to_string())
}

/// GET /native/fetch?url=…: the answer of that address. 401: it needs a key and there is none. 504: no connection.
pub async fn fetch(app: &AppHandle, query: &str) -> Response<Vec<u8>> {
    let failed = |status, text: &str| pages::response(status, "text/plain", text.as_bytes().to_vec());
    let address = Url::parse(&format!("x:/?{query}")).ok().and_then(|url| url.query_pairs().find(|(name, _)| name == "url").map(|(_, value)| value.into_owned()));
    let Some(address) = address else { return failed(400, "No address") };
    let locked = address.starts_with("https://api.hypixel.net/") && !address.starts_with("https://api.hypixel.net/v2/resources/");
    let key = if locked { app.state::<Key>().get(&app.state::<Folder>()) } else { None };
    if locked && key.is_none() {
        return failed(401, "No key");
    }
    let answer = match request(&address, key.as_deref()).await {
        Ok(answer) => answer,
        Err(error) => return failed(504, &error),
    };
    let status = answer.status().as_u16();
    match answer.bytes().await {
        Ok(body) => pages::response(status, "application/json", body.into()),
        Err(error) => failed(504, &error.to_string()),
    }
}
