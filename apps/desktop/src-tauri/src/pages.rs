//! What opens outside the window: the pages of Fennec on the web, in the user's browser, and the
//! folder of a project. The page gives a name, never an address or a path.

use std::{path::Path, process::Command};

/// The program that opens an address or a folder as a double click does.
fn opener() -> Command {
    Command::new(if cfg!(windows) {
        "explorer"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    })
}

/// Its exit code says nothing: Explorer gives 1 when it opens what it was asked.
fn run(command: &mut Command) -> Result<(), String> {
    let mut child = command
        .spawn()
        .map_err(|error| format!("The system cannot open it: {error}"))?;
    let _ = child.wait();
    Ok(())
}

/// Opens a folder. Given as the current one: Explorer reads commas in a path its own way.
pub fn open_folder(folder: &Path) -> Result<(), String> {
    run(opener().current_dir(folder).arg("."))
}

/// Opens a page Fennec knows.
#[tauri::command(async)]
pub fn open_page(page: &str) -> Result<(), String> {
    let address = match page {
        "documentation" => "https://thfoxy.github.io/fennec-wge/",
        "help" => "https://github.com/ThFoxY/fennec-wge/discussions",
        "source" => "https://github.com/ThFoxY/fennec-wge",
        _ => return Err("Fennec does not know this page".into()),
    };
    run(opener().arg(address))
}
