use std::path::PathBuf;
use tauri::Manager;

/// Cho phep app doc file trong thu muc du lieu (sach, audio, library.json).
#[tauri::command]
fn allow_data_dir(app: tauri::AppHandle, path: String) -> Result<bool, String> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Ok(false);
    }
    app.asset_protocol_scope()
        .allow_directory(&p, true)
        .map_err(|e| e.to_string())?;
    Ok(p.join("_nef_data").join("library.json").is_file())
}

/// Kiem tra file con ton tai khong (de bao "chua co").
#[tauri::command]
fn file_exists(path: String) -> bool {
    PathBuf::from(path).exists()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![allow_data_dir, file_exists])
        .run(tauri::generate_context!())
        .expect("error while running NewEnglishFile Study App");
}
