//! Tauri commands for the notes folder. Every path is checked to stay inside the chosen folder.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::notes_fs::{self, FileEntry};
use crate::sources;

pub struct NotesState {
    folder: Mutex<PathBuf>,
    config_path: PathBuf,
    config: Mutex<HashMap<String, String>>,
}

impl NotesState {
    pub fn load(app: &AppHandle) -> Self {
        let config_dir = app.path().app_config_dir().unwrap_or_else(|_| std::env::temp_dir().join("hexnote"));
        let _ = std::fs::create_dir_all(&config_dir);
        let config_path = config_dir.join("config.json");
        let config: HashMap<String, String> = std::fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let folder = config
            .get("folder")
            .map(PathBuf::from)
            .unwrap_or_else(|| dirs::document_dir().unwrap_or_else(std::env::temp_dir).join("Hexnote"));
        let _ = std::fs::create_dir_all(&folder);
        Self { folder: Mutex::new(folder), config_path, config: Mutex::new(config) }
    }

    fn folder(&self) -> PathBuf {
        self.folder.lock().unwrap().clone()
    }

    fn save_config(&self, config: &HashMap<String, String>) -> Result<(), String> {
        let text = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
        let dir = self.config_path.parent().ok_or("no config folder")?;
        let name = self.config_path.file_name().ok_or("no config file")?.to_string_lossy().to_string();
        let tmp = dir.join(format!(".{name}.tmp"));
        std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, &self.config_path).map_err(|e| e.to_string())
    }
}

fn checked(name: &str) -> Result<&str, String> {
    if notes_fs::valid_name(name) { Ok(name) } else { Err(format!("Not a valid note name: {name}")) }
}

#[derive(serde::Serialize)]
pub struct Listing {
    files: Vec<FileEntry>,
    skipped: Vec<String>,
}

#[tauri::command]
pub fn notes_list(state: State<NotesState>) -> Result<Listing, String> {
    let dir = state.folder();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let (files, skipped) = notes_fs::list(&dir).map_err(|e| e.to_string())?;
    Ok(Listing { files, skipped })
}

#[tauri::command]
pub fn notes_write(state: State<NotesState>, name: String, text: String) -> Result<u64, String> {
    notes_fs::write_atomic(&state.folder(), checked(&name)?, &text).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn notes_rename(state: State<NotesState>, from: String, to: String) -> Result<(), String> {
    let dir = state.folder();
    let (from, to) = (dir.join(checked(&from)?), dir.join(checked(&to)?));
    if to.exists() {
        return Err("A note with that name already exists".into());
    }
    std::fs::rename(from, to).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn notes_trash(state: State<NotesState>, name: String) -> Result<(), String> {
    trash::delete(state.folder().join(checked(&name)?)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn notes_folder(state: State<NotesState>) -> String {
    state.folder().to_string_lossy().to_string()
}

/// Opens the system folder picker. Async so the dialog doesn't block the main thread.
#[tauri::command]
pub async fn notes_pick_folder(app: AppHandle, state: State<'_, NotesState>) -> Result<Option<String>, String> {
    let Some(picked) = app.dialog().file().set_title("Choose your notes folder").blocking_pick_folder() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    *state.folder.lock().unwrap() = path.clone();
    let mut config = state.config.lock().unwrap();
    config.insert("folder".into(), path.to_string_lossy().to_string());
    state.save_config(&config)?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn notes_reveal(state: State<NotesState>) -> Result<(), String> {
    let dir = state.folder();
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(target_os = "windows")]
    let program = "explorer";
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let program = "xdg-open";
    std::process::Command::new(program).arg(dir).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn config_get(state: State<NotesState>, key: String) -> Option<String> {
    state.config.lock().unwrap().get(&key).cloned()
}

#[tauri::command]
pub fn config_set(state: State<NotesState>, key: String, value: String) -> Result<(), String> {
    if key == "folder" {
        return Err("Use the folder picker to change the notes folder".into());
    }
    let mut config = state.config.lock().unwrap();
    config.insert(key, value);
    state.save_config(&config)
}

fn checked_source(name: &str) -> Result<&str, String> {
    if sources::valid_source_name(name) { Ok(name) } else { Err(format!("Not a valid source name: {name}")) }
}

/// Keeps a copy of an imported chapter. The bytes are the raw request body; the name is in `x-name`.
#[tauri::command]
pub async fn source_save(state: State<'_, NotesState>, request: Request<'_>) -> Result<(), String> {
    let name = request
        .headers()
        .get("x-name")
        .ok_or("missing x-name")?
        .to_str()
        .map_err(|e| e.to_string())?
        .to_string();
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected file bytes".into()) };
    sources::save(&state.folder(), checked_source(&name)?, bytes).map_err(|e| e.to_string())
}

/// The bytes of a kept chapter, or the error "missing" when it's gone.
#[tauri::command]
pub async fn source_read(state: State<'_, NotesState>, name: String) -> Result<Response, String> {
    match sources::read(&state.folder(), checked_source(&name)?) {
        Ok(bytes) => Ok(Response::new(bytes)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err("missing".into()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod ipc_tests {
    use super::*;
    use tauri::ipc::CallbackFn;
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
    use tauri::webview::InvokeRequest;

    fn request(cmd: &str, body: InvokeBody, name: Option<&str>) -> InvokeRequest {
        let mut headers = tauri::http::HeaderMap::new();
        if let Some(n) = name {
            headers.insert("x-name", n.parse().unwrap());
        }
        InvokeRequest {
            cmd: cmd.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: "tauri://localhost".parse().unwrap(),
            body,
            headers,
            invoke_key: INVOKE_KEY.to_string(),
        }
    }

    #[test]
    fn saves_raw_bytes_sent_from_the_page_and_reads_them_back() {
        let dir = tempfile::tempdir().unwrap();
        let state = NotesState {
            folder: Mutex::new(dir.path().to_path_buf()),
            config_path: dir.path().join("config.json"),
            config: Mutex::new(HashMap::new()),
        };
        let app = mock_builder()
            .manage(state)
            .invoke_handler(tauri::generate_handler![source_save, source_read])
            .build(mock_context(noop_assets()))
            .unwrap();
        let webview = tauri::WebviewWindowBuilder::new(&app, "main", Default::default()).build().unwrap();

        let bytes = b"%PDF-1.7 chapter".to_vec();
        let saved = get_ipc_response(&webview, request("source_save", InvokeBody::Raw(bytes.clone()), Some("a5106bd1646c1e86.pdf")));
        assert!(saved.is_ok(), "{saved:?}");
        assert_eq!(std::fs::read(dir.path().join(".sources/a5106bd1646c1e86.pdf")).unwrap(), bytes);

        let bad = get_ipc_response(&webview, request("source_save", InvokeBody::Raw(bytes), Some("../escape.pdf")));
        assert!(bad.is_err());

        let read = get_ipc_response(&webview, request("source_read", InvokeBody::Json(serde_json::json!({ "name": "a5106bd1646c1e86.pdf" })), None));
        assert!(read.is_ok(), "{read:?}");
        let missing = get_ipc_response(&webview, request("source_read", InvokeBody::Json(serde_json::json!({ "name": "0000000000000000.pdf" })), None));
        assert_eq!(missing.unwrap_err(), serde_json::json!("missing"));
    }
}
