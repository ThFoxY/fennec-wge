//! The Fennec desktop app (docs/adr/0012, docs/adr/0068): the web editor in a window. All of
//! its logic is in `apps/editor`; the plugins give it the folder picker and the files of the
//! folder picked. The app keeps the paths of recent projects itself (docs/adr/0085).

// A release build must not open a console window beside the app on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod pages;
mod recent;

#[cfg(target_os = "macos")]
use tauri::{
    AppHandle, Manager,
    menu::{Menu, MenuItem, MenuItemKind},
};
use tauri::{
    Wry,
    plugin::{self, TauriPlugin},
};

#[cfg(target_os = "macos")]
const QUIT: &str = "quit";

/// Tauri's menu, with a Quit item that closes the window, so that the page can ask about
/// unsaved changes. Tauri's own item ends the app at once.
#[cfg(target_os = "macos")]
fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(fennec)) = menu.items()?.first() {
        // Quit is the last item of the app's own menu.
        if let Some(last) = fennec.items()?.len().checked_sub(1) {
            fennec.remove_at(last)?;
        }
        let quit = MenuItem::with_id(app, QUIT, "Quit Fennec", true, Some("Cmd+Q"))?;
        fennec.append(&quit)?;
    }
    Ok(menu)
}

/// Keeps the window on the editor: a link, a dropped file or a flaw in the page cannot open
/// anything else in it.
fn own_pages() -> TauriPlugin<Wry> {
    plugin::Builder::new("own-pages")
        .on_navigation(|_, url| match (url.scheme(), url.host_str()) {
            ("tauri", _) | ("http", Some("tauri.localhost")) => true,
            ("http", Some("127.0.0.1")) => tauri::is_dev(),
            _ => false,
        })
        .build()
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu).on_menu_event(|app, event| {
        if event.id() == QUIT
            && let Some(window) = app.get_webview_window("main")
        {
            // An error means that the window is already closing.
            let _ = window.close();
        }
    });
    builder
        .plugin(own_pages())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(recent::RecentFile::default())
        .invoke_handler(tauri::generate_handler![
            pages::open_page,
            recent::delete_project,
            recent::find_project,
            recent::forget_project,
            recent::remember_project,
            recent::show_project,
        ])
        .run(tauri::generate_context!())
        .expect("the Fennec window could not be opened");
}
