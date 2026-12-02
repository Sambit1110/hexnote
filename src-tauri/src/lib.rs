mod notes;
mod notes_fs;
mod sources;

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};

/// Set once the app has decided to exit, so the final `exit` isn't intercepted again.
static QUITTING: AtomicBool = AtomicBool::new(false);

/// Called by the window after it has saved its last changes.
#[tauri::command]
fn quit_app(app: AppHandle) {
    QUITTING.store(true, Ordering::SeqCst);
    app.exit(0);
}

/// Ask the window to save, then quit. If it doesn't answer within two seconds, quit anyway.
fn request_quit(app: &AppHandle) {
    if app.emit("quit-requested", ()).is_err() {
        QUITTING.store(true, Ordering::SeqCst);
        app.exit(0);
        return;
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(2));
        QUITTING.store(true, Ordering::SeqCst);
        handle.exit(0);
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            quit_app,
            notes::notes_list,
            notes::notes_write,
            notes::notes_rename,
            notes::notes_trash,
            notes::notes_folder,
            notes::notes_pick_folder,
            notes::notes_reveal,
            notes::config_get,
            notes::config_set,
            notes::source_save,
            notes::source_read,
        ]);

    // macOS app menu. The stock Quit item ends the process without warning the window,
    // so ⌘Q here is our own item that saves first. Edit keeps copy, paste and undo working.
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(|handle| {
            let app_menu = Submenu::with_items(handle, "Hexnote", true, &[
                &PredefinedMenuItem::about(handle, Some("About Hexnote"), None)?,
                &PredefinedMenuItem::separator(handle)?,
                &PredefinedMenuItem::hide(handle, None)?,
                &PredefinedMenuItem::hide_others(handle, None)?,
                &PredefinedMenuItem::show_all(handle, None)?,
                &PredefinedMenuItem::separator(handle)?,
                &MenuItem::with_id(handle, "app-quit", "Quit Hexnote", true, Some("CmdOrCtrl+Q"))?,
            ])?;
            let edit_menu = Submenu::with_items(handle, "Edit", true, &[
                &PredefinedMenuItem::undo(handle, None)?,
                &PredefinedMenuItem::redo(handle, None)?,
                &PredefinedMenuItem::separator(handle)?,
                &PredefinedMenuItem::cut(handle, None)?,
                &PredefinedMenuItem::copy(handle, None)?,
                &PredefinedMenuItem::paste(handle, None)?,
                &PredefinedMenuItem::select_all(handle, None)?,
            ])?;
            let window_menu = Submenu::with_items(handle, "Window", true, &[
                // our own Minimize with no shortcut: ⌘M belongs to the map
                &MenuItem::with_id(handle, "minimize", "Minimize", true, None::<&str>)?,
                &PredefinedMenuItem::close_window(handle, None)?,
            ])?;
            Menu::with_items(handle, &[&app_menu, &edit_menu, &window_menu])
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "app-quit" => request_quit(app),
            "minimize" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.minimize();
                }
            }
            _ => {}
        });

    let app = builder
        .setup(|app| {
            app.manage(notes::NotesState::load(app.handle()));
            Ok(())
        })
        // Closing the window saves first, then quits.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && !QUITTING.load(Ordering::SeqCst) {
                    api.prevent_close();
                    request_quit(window.app_handle());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Hexnote");

    app.run(|app, event| {
        // Anything else asking the app to exit: save first.
        if let tauri::RunEvent::ExitRequested { api, .. } = event {
            if !QUITTING.load(Ordering::SeqCst) {
                api.prevent_exit();
                request_quit(app);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    /// ⌘M opens Hexnote's map. A macOS menu item bound to ⌘M (the stock Minimize, or anything
    /// using CmdOrCtrl+M) would swallow the key before the window ever sees it.
    #[test]
    fn menu_leaves_cmd_m_for_the_map() {
        let src = include_str!("lib.rs");
        let menu = &src[src.find("let app_menu").unwrap()..src.find("Menu::with_items(handle, &[&app_menu").unwrap()];
        assert!(!menu.contains("PredefinedMenuItem::minimize"), "Minimize takes ⌘M on macOS");
        assert!(!menu.contains("\"CmdOrCtrl+M\""), "a menu item takes ⌘M");
    }
}
