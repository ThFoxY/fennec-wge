//! The Fennec desktop app (docs/adr/0012, docs/adr/0068): the web editor in a window. All of
//! its logic is in `apps/editor`; the plugins give it the folder picker and the files of the
//! folder picked.

// A release build must not open a console window beside the app on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .run(tauri::generate_context!())
        .expect("the Fennec window could not be opened");
}
