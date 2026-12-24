// Packs src/ into one file inside the app. An update is another file like it (see pages.rs).
use std::{env, fs, io::Write, path::Path};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};

fn add(zip: &mut ZipWriter<fs::File>, root: &Path, folder: &Path) {
    let mut entries: Vec<_> = fs::read_dir(folder).unwrap().map(|entry| entry.unwrap().path()).collect();
    entries.sort();
    for path in entries {
        if path.is_dir() {
            add(zip, root, &path);
            continue;
        }
        let name = path.strip_prefix(root).unwrap().to_str().unwrap().replace('\\', "/");
        // Pictures are compressed already.
        let packed = matches!(path.extension().and_then(|end| end.to_str()), Some("html" | "css" | "js"));
        let method = if packed { CompressionMethod::Deflated } else { CompressionMethod::Stored };
        zip.start_file(name, SimpleFileOptions::default().compression_method(method)).unwrap();
        zip.write_all(&fs::read(&path).unwrap()).unwrap();
    }
}

fn main() {
    let src = Path::new("../src");
    println!("cargo:rerun-if-changed=../src");
    println!("cargo:rerun-if-changed=../package.json");
    assert!(src.join("js/players-worker.js").exists(), "Run `npm run bundle` first");
    let file = Path::new(&env::var("OUT_DIR").unwrap()).join("pages.zip");
    let mut zip = ZipWriter::new(fs::File::create(file).unwrap());
    add(&mut zip, src, src);
    zip.finish().unwrap();

    let package: serde_json::Value = serde_json::from_slice(&fs::read("../package.json").unwrap()).unwrap();
    println!("cargo:rustc-env=PLANNER_NATIVE={}", package["native"].as_u64().unwrap());
    tauri_build::build()
}
