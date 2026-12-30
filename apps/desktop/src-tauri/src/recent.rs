//! The folders of the recent projects (docs/adr/0085). The page asks for a project by its ID and
//! never gives a path to open: a flaw in it cannot reach a folder the user never picked.

use std::{
    collections::BTreeMap,
    fs,
    path::{Component, Path, PathBuf},
    sync::{Mutex, PoisonError},
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_fs::FsExt;

/// Paths by project ID, in a file of the app's own folder.
type Paths = BTreeMap<String, String>;

/// Held while the file is read and written, so that no change is lost.
#[derive(Default)]
pub struct RecentFile(Mutex<()>);

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    let folder = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    Ok(folder.join("recent-projects.json"))
}

/// A file that is missing or damaged gives no project: the user picks them again.
fn read(file: &Path) -> Paths {
    fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

/// Written apart, then moved: a crash never leaves half a file.
fn write(file: &Path, paths: &Paths) -> Result<(), String> {
    let text = serde_json::to_vec_pretty(paths).map_err(|error| error.to_string())?;
    let temporary = file.with_extension("tmp");
    let written = file
        .parent()
        .map_or(Ok(()), fs::create_dir_all)
        .and_then(|()| fs::write(&temporary, text))
        .and_then(|()| fs::rename(&temporary, file));
    written.map_err(|error| error.to_string())
}

/// Remembers where a project is. Refuses a folder the user did not pick since the app started,
/// or that this app did not open from its own list.
#[tauri::command(async)]
pub fn remember_project(
    app: AppHandle,
    lock: State<'_, RecentFile>,
    id: String,
    path: String,
) -> Result<(), String> {
    let folder = Path::new(&path);
    let is_plain =
        folder.is_absolute() && !folder.components().any(|part| part == Component::ParentDir);
    if !is_plain || !folder.is_dir() || !app.fs_scope().is_allowed(folder) {
        return Err("Fennec may not remember this folder: the user did not pick it".into());
    }
    let _guard = lock.0.lock().unwrap_or_else(PoisonError::into_inner);
    let file = file(&app)?;
    let mut paths = read(&file);
    paths.insert(id, path);
    write(&file, &paths)
}

/// The folder of a project, while it still holds one.
fn folder_of(app: &AppHandle, lock: &RecentFile, id: &str) -> Result<Option<String>, String> {
    let _guard = lock.0.lock().unwrap_or_else(PoisonError::into_inner);
    let path = read(&file(app)?).remove(id);
    Ok(path.filter(|path| Path::new(path).join("fennec.json").is_file()))
}

/// Gives the page access to the folder of a project, and its path. Nothing when it is gone.
#[tauri::command(async)]
pub fn find_project(
    app: AppHandle,
    lock: State<'_, RecentFile>,
    id: String,
) -> Result<Option<String>, String> {
    let found = folder_of(&app, &lock, &id)?;
    if let Some(path) = &found {
        app.fs_scope()
            .allow_directory(path, true)
            .map_err(|error| error.to_string())?;
    }
    Ok(found)
}

/// Shows the folder of a project in the file manager of the system.
#[tauri::command(async)]
pub fn show_project(app: AppHandle, lock: State<'_, RecentFile>, id: String) -> Result<(), String> {
    match folder_of(&app, &lock, &id)? {
        Some(path) => crate::pages::open_folder(Path::new(&path)),
        None => Err("The folder of this project is not there anymore".into()),
    }
}

/// Moves the folder of a project to the trash, with everything in it, then forgets it. The page
/// asks the user first. Refuses a folder that now holds another project.
#[tauri::command(async)]
pub fn delete_project(
    app: AppHandle,
    lock: State<'_, RecentFile>,
    id: String,
) -> Result<(), String> {
    let path =
        folder_of(&app, &lock, &id)?.ok_or("The folder of this project is not there anymore")?;
    if project_id(Path::new(&path)).as_deref() != Some(id.as_str()) {
        return Err(format!(
            "{path} holds another project: its ID is not the same"
        ));
    }
    move_to_trash(Path::new(&path))?;
    forget_project(app, lock, id)
}

/// The ID in the `fennec.json` of a folder.
fn project_id(folder: &Path) -> Option<String> {
    let bytes = fs::read(folder.join("fennec.json")).ok()?;
    let manifest: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    Some(manifest.get("id")?.as_str()?.to_owned())
}

fn move_to_trash(folder: &Path) -> Result<(), String> {
    #[allow(unused_mut, reason = "only macOS changes it")]
    let mut context = trash::TrashContext::default();
    // Not through the Finder, which asks the user for one more permission.
    #[cfg(target_os = "macos")]
    trash::macos::TrashContextExtMacos::set_delete_method(
        &mut context,
        trash::macos::DeleteMethod::NsFileManager,
    );
    context
        .delete(folder)
        .map_err(|error| format!("The system cannot move it to the trash: {error}"))
}

/// Forgets where a project is. Its files stay.
#[tauri::command(async)]
pub fn forget_project(
    app: AppHandle,
    lock: State<'_, RecentFile>,
    id: String,
) -> Result<(), String> {
    let _guard = lock.0.lock().unwrap_or_else(PoisonError::into_inner);
    let file = file(&app)?;
    let mut paths = read(&file);
    match paths.remove(&id) {
        Some(_) => write(&file, &paths),
        None => Ok(()),
    }
}
