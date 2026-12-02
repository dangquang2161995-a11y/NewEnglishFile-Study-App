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

fn user_dir(root: &str) -> PathBuf {
    PathBuf::from(root).join("_nef_data").join("user")
}

fn safe_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name.contains("..") || name.contains('/') || name.contains('\\') {
        return Err("ten file khong hop le".into());
    }
    Ok(())
}

/// Doc file du lieu nguoi dung (_nef_data/user/<name>). Khong co thi tra ve None.
#[tauri::command]
fn read_user_file(root: String, name: String) -> Result<Option<String>, String> {
    safe_name(&name)?;
    let p = user_dir(&root).join(&name);
    if !p.is_file() {
        return Ok(None);
    }
    std::fs::read_to_string(&p).map(Some).map_err(|e| e.to_string())
}

/// Ghi file du lieu nguoi dung an toan: ghi file tam roi doi ten, giu 1 ban sao luu .bak.
#[tauri::command]
fn write_user_file(root: String, name: String, content: String) -> Result<(), String> {
    safe_name(&name)?;
    let dir = user_dir(&root);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let p = dir.join(&name);
    let tmp = dir.join(format!("{}.tmp", name));
    std::fs::write(&tmp, content.as_bytes()).map_err(|e| e.to_string())?;
    if p.is_file() {
        let _ = std::fs::copy(&p, dir.join(format!("{}.bak", name)));
    }
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())?;
    Ok(())
}

/// Ghi file nhi phan (ban thu am) vao _nef_data/user/<name>.
#[tauri::command]
fn write_user_bytes(root: String, name: String, data: Vec<u8>) -> Result<(), String> {
    safe_name(&name)?;
    let dir = user_dir(&root);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(&name), data).map_err(|e| e.to_string())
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
        .invoke_handler(tauri::generate_handler![allow_data_dir, file_exists, read_user_file, write_user_file, write_user_bytes])
        .run(tauri::generate_context!())
        .expect("error while running NewEnglishFile Study App");
}
