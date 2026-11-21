mod menu;
mod workspace;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use menu::{
    apply_command_state, build_app_menu, document_window_titles, AppMenuHandles, CommandState,
    DocumentWindowTitle,
};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use uuid::Uuid;
use workspace::{Revision, Workspace};

const MAX_FILE_BYTES: u64 = 150 * 1024 * 1024;
static WINDOW_SEQ: AtomicU64 = AtomicU64::new(1);

struct StateInner {
    workspace: Workspace,
    project_paths: HashMap<String, PathBuf>,
    selected_paths: HashMap<String, PathBuf>,
    viewer_windows: HashSet<String>,
    read_only_windows: HashSet<String>,
    document_windows: HashSet<String>,
    help_windows: HashSet<String>,
    comment_windows: HashMap<String, String>,
    states: HashMap<String, CommandState>,
    text_editors: HashSet<String>,
    external_path: Option<PathBuf>,
    external_ready: HashSet<String>,
    external_target: Option<String>,
    window_titles: Vec<DocumentWindowTitle>,
    focused_window: Option<String>,
    quitting: bool,
    menu_handles: Option<AppMenuHandles<tauri::Wry>>,
    version: String,
    data_format_label: String,
}

pub struct AppState(Mutex<StateInner>);

#[derive(Serialize)]
struct ChosenFile {
    name: String,
    content: String,
    path: String,
}

#[derive(Serialize)]
#[serde(untagged)]
enum ReloadResult {
    Ok { name: String, content: String },
    Err { error: String },
}

#[derive(Serialize)]
#[serde(untagged)]
enum ExternalResult {
    Ok {
        name: String,
        content: String,
        path: String,
    },
    Err { error: String },
}

fn next_label(prefix: &str) -> String {
    let n = WINDOW_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{n}")
}

fn read_data_format_label(app: &AppHandle) -> String {
    let candidates = [
        app.path()
            .resource_dir()
            .ok()
            .map(|d| d.join("about.json")),
        Some(PathBuf::from("../dist/about.json")),
    ];
    for candidate in candidates.into_iter().flatten() {
        if let Ok(raw) = fs::read_to_string(&candidate) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(fmt) = json.get("dataFormat") {
                    let maj = fmt.get("formatVersion").and_then(|v| v.as_u64());
                    let min = fmt.get("subsetVersion").and_then(|v| v.as_u64());
                    if let (Some(maj), Some(min)) = (maj, min) {
                        return format!("データフォーマット v{maj}.{min}");
                    }
                }
            }
        }
    }
    "データフォーマット".to_string()
}

fn refresh_document_windows(app: &AppHandle, inner: &mut StateInner) {
    if inner.quitting {
        return;
    }
    let mut entries: Vec<(String, Option<String>, bool)> = inner
        .document_windows
        .iter()
        .map(|label| {
            let name = inner.states.get(label).and_then(|s| s.map_name.clone());
            let ro = inner.viewer_windows.contains(label) || inner.read_only_windows.contains(label);
            (label.clone(), name, ro)
        })
        .collect();
    entries.sort_by(|a, b| a.0.cmp(&b.0));

    let next = document_window_titles(&entries);
    if next == inner.window_titles {
        return;
    }
    inner.window_titles = next.clone();
    for item in &next {
        if let Some(win) = app.get_webview_window(&item.label) {
            let _ = win.set_title(&item.title);
        }
    }
    if let Ok((menu, handles)) = build_app_menu(app, &next, &inner.version, &inner.data_format_label)
    {
        let _ = app.set_menu(menu);
        inner.menu_handles = Some(handles);
        if let Some(focused) = inner.focused_window.clone() {
            apply_menu_for_window(inner, &focused);
        }
    }
}

fn apply_menu_for_window(inner: &StateInner, label: &str) {
    let Some(handles) = &inner.menu_handles else {
        return;
    };
    let is_help = inner.help_windows.contains(label);
    let is_standalone_viewer = inner.viewer_windows.contains(label);
    let is_read_only = inner.read_only_windows.contains(label);
    let has_path = inner.project_paths.contains_key(label);
    apply_command_state(
        handles,
        inner.states.get(label),
        is_help,
        is_standalone_viewer,
        is_read_only,
        has_path,
        inner.focused_window.as_deref(),
    );
}

fn create_document_window(app: &AppHandle, state: &AppState, read_only: bool) -> tauri::Result<String> {
    let label = next_label("doc");
    let url = if read_only {
        WebviewUrl::App("index.html?view=readonly".into())
    } else {
        WebviewUrl::App("index.html".into())
    };
    let title = if read_only {
        "StoryMapEditor — 閲覧専用"
    } else {
        "StoryMapEditor"
    };

    let win = WebviewWindowBuilder::new(app, &label, url)
        .title(title)
        .inner_size(1360.0, 900.0)
        .min_inner_size(960.0, 640.0)
        .build()?;

    {
        let mut inner = state.0.lock().unwrap();
        inner.document_windows.insert(label.clone());
        if read_only {
            inner.viewer_windows.insert(label.clone());
        }
        inner.focused_window = Some(label.clone());
        refresh_document_windows(app, &mut inner);
        apply_menu_for_window(&inner, &label);
    }

    let _ = win.set_focus();
    Ok(label)
}

fn open_help_window(app: &AppHandle, state: &AppState, page: &str) {
    let label = if page == "index.html" {
        "help-guide"
    } else {
        "help-licenses"
    };
    if let Some(existing) = app.get_webview_window(label) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return;
    }
    let title = if page == "index.html" {
        "操作ガイド — StoryMapEditor"
    } else {
        "ライセンス — StoryMapEditor"
    };
    let url = WebviewUrl::App(format!("help/{page}").into());
    if let Ok(win) = WebviewWindowBuilder::new(app, label, url)
        .title(title)
        .inner_size(1100.0, 820.0)
        .min_inner_size(640.0, 480.0)
        .build()
    {
        let mut inner = state.0.lock().unwrap();
        inner.help_windows.insert(label.to_string());
        inner.focused_window = Some(label.to_string());
        apply_menu_for_window(&inner, label);
        let _ = win.set_focus();
    }
}

fn dispatch_external(app: &AppHandle, state: &AppState) {
    let target_to_notify: Option<String>;
    let should_create_window: bool;

    {
        let mut inner = state.0.lock().unwrap();
        if inner.external_path.is_none() || inner.external_target.is_some() {
            return;
        }
        let candidate = inner
            .focused_window
            .as_ref()
            .filter(|l| inner.document_windows.contains(*l) && !inner.viewer_windows.contains(*l))
            .cloned()
            .or_else(|| {
                inner
                    .document_windows
                    .iter()
                    .find(|l| !inner.viewer_windows.contains(*l))
                    .cloned()
            });

        match candidate {
            None => {
                should_create_window = true;
                target_to_notify = None;
            }
            Some(id) => {
                should_create_window = false;
                if inner.external_ready.contains(&id) {
                    inner.external_target = Some(id.clone());
                    target_to_notify = Some(id);
                } else {
                    target_to_notify = None;
                }
            }
        }
    }

    if should_create_window {
        let _ = create_document_window(app, state, false);
        return;
    }

    if let Some(id) = target_to_notify {
        if let Some(win) = app.get_webview_window(&id) {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
            let _ = app.emit_to(&id, "external-open", ());
        }
    }
}

#[tauri::command]
fn workspace_create(window: WebviewWindow, state: State<AppState>) -> Result<String, String> {
    let mut inner = state.0.lock().unwrap();
    if !inner.document_windows.contains(window.label()) {
        return Err("作業領域の要求元が不正です。".to_string());
    }
    inner.workspace.create(window.label())
}

#[tauri::command]
fn workspace_read(
    window: WebviewWindow,
    state: State<AppState>,
    id: String,
    key: String,
) -> Result<Option<Revision>, String> {
    let inner = state.0.lock().unwrap();
    if !inner.document_windows.contains(window.label()) {
        return Err("作業領域の要求元が不正です。".to_string());
    }
    inner.workspace.read(window.label(), &id, &key)
}

#[tauri::command]
fn workspace_write(
    window: WebviewWindow,
    state: State<AppState>,
    id: String,
    key: String,
    expected: u64,
    content: String,
) -> Result<u64, String> {
    let mut inner = state.0.lock().unwrap();
    if !inner.document_windows.contains(window.label()) {
        return Err("作業領域の要求元が不正です。".to_string());
    }
    inner
        .workspace
        .write(window.label(), &id, &key, expected, content)
}

#[tauri::command]
fn workspace_discard(
    window: WebviewWindow,
    state: State<AppState>,
    id: String,
    key: String,
) -> Result<(), String> {
    let inner = state.0.lock().unwrap();
    if !inner.document_windows.contains(window.label()) {
        return Err("作業領域の要求元が不正です。".to_string());
    }
    inner.workspace.discard(window.label(), &id, &key)
}

#[tauri::command]
fn workspace_release(
    window: WebviewWindow,
    state: State<AppState>,
    id: String,
) -> Result<(), String> {
    let mut inner = state.0.lock().unwrap();
    if !inner.document_windows.contains(window.label()) {
        return Err("作業領域の要求元が不正です。".to_string());
    }
    inner.workspace.release(window.label(), &id)
}

#[tauri::command]
fn open_comments(app: AppHandle, window: WebviewWindow, state: State<AppState>, key: String) {
    let parent_label = window.label().to_string();
    let existing = {
        let inner = state.0.lock().unwrap();
        if !inner.document_windows.contains(&parent_label) {
            return;
        }
        inner.comment_windows.get(&parent_label).cloned()
    };

    if let Some(child_label) = existing {
        if let Some(win) = app.get_webview_window(&child_label) {
            let _ = win.show();
            let _ = win.set_focus();
            return;
        }
    }

    let child_label = next_label("comments");
    let url = WebviewUrl::App(format!("index.html?comments={key}").into());
    if WebviewWindowBuilder::new(&app, &child_label, url)
        .title("コメント一覧")
        .inner_size(540.0, 720.0)
        .min_inner_size(320.0, 320.0)
        .build()
        .is_ok()
    {
        let mut inner = state.0.lock().unwrap();
        inner.comment_windows.insert(parent_label, child_label);
    }
}

#[tauri::command]
fn set_command_state(
    app: AppHandle,
    window: WebviewWindow,
    state: State<AppState>,
    cmd_state: CommandState,
) {
    let label = window.label().to_string();
    let mut inner = state.0.lock().unwrap();
    if cmd_state.text_editing {
        inner.text_editors.insert(label.clone());
    } else {
        inner.text_editors.remove(&label);
    }
    inner.states.insert(label.clone(), cmd_state);
    refresh_document_windows(&app, &mut inner);
    if inner.focused_window.as_deref() == Some(label.as_str()) {
        apply_menu_for_window(&inner, &label);
    }
}

#[tauri::command]
async fn save_file(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    content: String,
    filename: String,
    format: String,
    project: Option<String>,
) -> Result<bool, String> {
    let label = window.label().to_string();
    let bytes = BASE64
        .decode(&content)
        .map_err(|_| "保存内容のデコードに失敗しました。".to_string())?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err("保存サイズが上限を超えています。".to_string());
    }
    if !matches!(format.as_str(), "smepkg" | "png" | "zip" | "smepalette") {
        return Err("未対応の保存形式です。".to_string());
    }

    let current = {
        let inner = state.0.lock().unwrap();
        if inner.viewer_windows.contains(&label) || inner.read_only_windows.contains(&label) {
            return Err("閲覧専用ウィンドウからは保存できません。".to_string());
        }
        inner.project_paths.get(&label).cloned()
    };

    let is_doc = format == "smepkg";
    let direct_path = if is_doc && project.as_deref() == Some("save") {
        current
            .as_ref()
            .filter(|p| {
                p.extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case(&format))
                    .unwrap_or(false)
            })
            .cloned()
    } else {
        None
    };

    let target_path = if let Some(p) = direct_path {
        p
    } else {
        let filter_name = match format.as_str() {
            "smepalette" => "StoryMapEditorパレット",
            "smepkg" => "StoryMapEditorデータ",
            "zip" => "詳細PNG（ZIP）",
            _ => "PNG画像",
        };
        let default_name = Path::new(&filename)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&filename);
        let mut builder = app
            .dialog()
            .file()
            .set_title(if project.as_deref() == Some("save-as") {
                "名前を付けて保存"
            } else {
                "保存先を選択"
            })
            .add_filter(filter_name, &[format.as_str()]);

        if project.is_some() {
            if let Some(cur) = &current {
                if let Some(dir) = cur.parent() {
                    builder = builder.set_directory(dir);
                }
                if let Some(name) = cur.file_name().and_then(|n| n.to_str()) {
                    builder = builder.set_file_name(name);
                }
            } else {
                builder = builder.set_file_name(default_name);
            }
        } else {
            builder = builder.set_file_name(default_name);
        }

        let Some(file_path) = builder.blocking_save_file() else {
            return Ok(false);
        };
        file_path
            .into_path()
            .map_err(|_| "保存先パスを取得できませんでした。".to_string())?
    };

    let parent = target_path
        .parent()
        .ok_or_else(|| "保存先ディレクトリが不正です。".to_string())?;
    let fname = target_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("output");
    let temp_path = parent.join(format!(".{fname}.{}.tmp", Uuid::new_v4()));

    let write_res = (|| -> std::io::Result<()> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        fs::rename(&temp_path, &target_path)?;
        Ok(())
    })();

    if let Err(e) = write_res {
        let _ = fs::remove_file(&temp_path);
        return Err(format!("ファイルの保存に失敗しました: {e}"));
    }

    if is_doc && project.is_some() {
        let mut inner = state.0.lock().unwrap();
        inner.project_paths.insert(label, target_path);
    }
    Ok(true)
}

#[tauri::command]
fn set_project_file(
    window: WebviewWindow,
    state: State<AppState>,
    path: Option<String>,
) -> Result<bool, String> {
    let label = window.label().to_string();
    let mut inner = state.0.lock().unwrap();
    match path {
        None => {
            inner.project_paths.remove(&label);
        }
        Some(ref p) if p.is_empty() => {
            inner.project_paths.remove(&label);
        }
        Some(p) if p.starts_with('/') => {
            inner.project_paths.insert(label.clone(), PathBuf::from(p));
        }
        _ => return Err("ファイルのパスが不正です。".to_string()),
    }
    Ok(inner.project_paths.contains_key(&label))
}

#[tauri::command]
async fn choose_project_file(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<Option<ChosenFile>, String> {
    let label = window.label().to_string();
    let current = {
        let mut inner = state.0.lock().unwrap();
        inner.selected_paths.remove(&label);
        inner.project_paths.get(&label).cloned()
    };

    let mut builder = app
        .dialog()
        .file()
        .set_title("マップを開く")
        .add_filter("StoryMapEditorデータ", &["smepkg"]);
    if let Some(dir) = current.as_ref().and_then(|p| p.parent()) {
        builder = builder.set_directory(dir);
    }

    let Some(file_path) = builder.blocking_pick_file() else {
        return Ok(None);
    };
    let path = file_path
        .into_path()
        .map_err(|_| "ファイルパスを取得できませんでした。".to_string())?;
    let meta = fs::metadata(&path).map_err(|_| "ファイル情報を取得できませんでした。".to_string())?;
    if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
        return Err("ファイルのサイズまたは種類が不正です。".to_string());
    }
    let bytes = fs::read(&path).map_err(|_| "ファイルを読み込めませんでした。".to_string())?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("map.smepkg")
        .to_string();
    let path_str = path.to_string_lossy().to_string();

    {
        let mut inner = state.0.lock().unwrap();
        inner.selected_paths.insert(label, path);
    }
    Ok(Some(ChosenFile {
        name,
        content: BASE64.encode(&bytes),
        path: path_str,
    }))
}

#[tauri::command]
fn accept_project_path(
    window: WebviewWindow,
    state: State<AppState>,
    path: String,
) -> Result<(), String> {
    let label = window.label().to_string();
    let mut inner = state.0.lock().unwrap();
    let expected = inner.selected_paths.get(&label).cloned();
    if expected.as_deref() != Some(Path::new(&path)) {
        return Err("ファイルの要求元が不正です。".to_string());
    }
    inner.project_paths.insert(label.clone(), PathBuf::from(path));
    inner.selected_paths.remove(&label);
    Ok(())
}

#[tauri::command]
fn set_read_only(
    app: AppHandle,
    window: WebviewWindow,
    state: State<AppState>,
    value: bool,
) -> Result<(), String> {
    let label = window.label().to_string();
    let mut inner = state.0.lock().unwrap();
    if inner.viewer_windows.contains(&label) && !value {
        return Err("閲覧専用ウィンドウは編集できません。".to_string());
    }
    if value {
        inner.read_only_windows.insert(label.clone());
    } else {
        inner.read_only_windows.remove(&label);
    }
    refresh_document_windows(&app, &mut inner);
    if inner.focused_window.as_deref() == Some(label.as_str()) {
        apply_menu_for_window(&inner, &label);
    }
    Ok(())
}

#[tauri::command]
fn reload_project_file(window: WebviewWindow, state: State<AppState>) -> Result<ReloadResult, String> {
    let label = window.label().to_string();
    let path = {
        let inner = state.0.lock().unwrap();
        if !inner.document_windows.contains(&label)
            || !(inner.viewer_windows.contains(&label) || inner.read_only_windows.contains(&label))
        {
            return Err("閲覧専用ウィンドウからのみ再読み込みできます。".to_string());
        }
        inner
            .project_paths
            .get(&label)
            .cloned()
            .ok_or_else(|| "再読み込みするファイルがありません。".to_string())?
    };

    match fs::metadata(&path) {
        Ok(meta) => {
            if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
                return Ok(ReloadResult::Err {
                    error: "ファイルのサイズまたは種類が不正です。".to_string(),
                });
            }
        }
        Err(e) => {
            let msg = match e.kind() {
                std::io::ErrorKind::NotFound => {
                    "再読み込み元のファイルが見つかりません。移動・削除されていないか確認してください。"
                }
                std::io::ErrorKind::PermissionDenied => {
                    "再読み込み元のファイルを開く権限がありません。アクセス権を確認してください。"
                }
                _ => "ファイルを再読み込みできませんでした。元ファイルの状態を確認してください。",
            };
            return Ok(ReloadResult::Err {
                error: msg.to_string(),
            });
        }
    }

    match fs::read(&path) {
        Ok(bytes) => {
            if bytes.len() as u64 > MAX_FILE_BYTES {
                return Ok(ReloadResult::Err {
                    error: "ファイルのサイズが上限を超えています。".to_string(),
                });
            }
            let name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("map.smepkg")
                .to_string();
            Ok(ReloadResult::Ok {
                name,
                content: BASE64.encode(&bytes),
            })
        }
        Err(_) => Ok(ReloadResult::Err {
            error: "ファイルを再読み込みできませんでした。元ファイルの状態を確認してください。".to_string(),
        }),
    }
}

#[tauri::command]
fn external_editor_ready(app: AppHandle, window: WebviewWindow, state: State<AppState>) {
    {
        let mut inner = state.0.lock().unwrap();
        if !inner.document_windows.contains(window.label()) {
            return;
        }
        inner.external_ready.insert(window.label().to_string());
    }
    dispatch_external(&app, &state);
}

#[tauri::command]
fn external_open_finished(window: WebviewWindow, state: State<AppState>) {
    let label = window.label().to_string();
    let mut inner = state.0.lock().unwrap();
    if inner.external_target.as_deref() != Some(label.as_str()) {
        return;
    }
    inner.external_path = None;
    inner.selected_paths.remove(&label);
    inner.external_target = None;
}

#[tauri::command]
fn take_external_file(window: WebviewWindow, state: State<AppState>) -> Result<ExternalResult, String> {
    let label = window.label().to_string();
    let path = {
        let inner = state.0.lock().unwrap();
        if inner.external_target.as_deref() != Some(label.as_str()) {
            return Err("ファイルの要求元が不正です。".to_string());
        }
        inner
            .external_path
            .clone()
            .ok_or_else(|| "指定ファイルがありません。".to_string())?
    };

    let ext_ok = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("smepkg"))
        .unwrap_or(false);
    let meta = match fs::metadata(&path) {
        Ok(m) if ext_ok && m.is_file() && m.len() <= MAX_FILE_BYTES => m,
        _ => {
            return Ok(ExternalResult::Err {
                error: "ファイルを開けませんでした。ファイルの状態とアクセス権を確認してください。"
                    .to_string(),
            })
        }
    };
    let _ = meta;
    let Ok(bytes) = fs::read(&path) else {
        return Ok(ExternalResult::Err {
            error: "ファイルを開けませんでした。ファイルの状態とアクセス権を確認してください。"
                .to_string(),
        });
    };
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("map.smepkg")
        .to_string();
    let path_str = path.to_string_lossy().to_string();

    {
        let mut inner = state.0.lock().unwrap();
        inner.selected_paths.insert(label, path);
    }
    Ok(ExternalResult::Ok {
        name,
        content: BASE64.encode(&bytes),
        path: path_str,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let workspace_root = std::env::temp_dir().join("jp.yubird.storymapeditor-workspace");
    let workspace = Workspace::new(workspace_root);
    workspace.sweep();

    let app_state = AppState(Mutex::new(StateInner {
        workspace,
        project_paths: HashMap::new(),
        selected_paths: HashMap::new(),
        viewer_windows: HashSet::new(),
        read_only_windows: HashSet::new(),
        document_windows: HashSet::new(),
        help_windows: HashSet::new(),
        comment_windows: HashMap::new(),
        states: HashMap::new(),
        text_editors: HashSet::new(),
        external_path: None,
        external_ready: HashSet::new(),
        external_target: None,
        window_titles: Vec::new(),
        focused_window: None,
        quitting: false,
        menu_handles: None,
        version: env!("CARGO_PKG_VERSION").to_string(),
        data_format_label: "データフォーマット".to_string(),
    }));

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            workspace_create,
            workspace_read,
            workspace_write,
            workspace_discard,
            workspace_release,
            open_comments,
            set_command_state,
            save_file,
            set_project_file,
            choose_project_file,
            accept_project_path,
            set_read_only,
            reload_project_file,
            external_editor_ready,
            external_open_finished,
            take_external_file,
        ])
        .setup(|app| {
            let handle = app.handle();
            let state = app.state::<AppState>();
            let fmt_label = read_data_format_label(handle);
            {
                let mut inner = state.0.lock().unwrap();
                inner.data_format_label = fmt_label;
                if let Ok((menu, handles)) =
                    build_app_menu(handle, &[], &inner.version, &inner.data_format_label)
                {
                    let _ = app.set_menu(menu);
                    inner.menu_handles = Some(handles);
                }
            }

            create_document_window(handle, &state, false)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            let state = app.state::<AppState>();

            if let Some(target_label) = id.strip_prefix("window:") {
                if let Some(win) = app.get_webview_window(target_label) {
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
                return;
            }

            match id {
                "help-guide" => open_help_window(app, &state, "index.html"),
                "help-licenses" => open_help_window(app, &state, "licenses.html"),
                "new-viewer" => {
                    let _ = create_document_window(app, &state, true);
                }
                "comments-list" => {
                    let target = {
                        let inner = state.0.lock().unwrap();
                        let focused = inner.focused_window.clone();
                        focused.and_then(|f| {
                            if inner.document_windows.contains(&f) {
                                Some(f)
                            } else {
                                inner
                                    .comment_windows
                                    .iter()
                                    .find(|(_, child)| **child == f)
                                    .map(|(p, _)| p.clone())
                            }
                        })
                    };
                    if let Some(doc_label) = target {
                        let _ = app.emit_to(&doc_label, "comments-show", ());
                    }
                }
                "close-work" => {
                    let (focused, is_doc_created) = {
                        let inner = state.0.lock().unwrap();
                        let focused = inner.focused_window.clone();
                        let created = focused
                            .as_ref()
                            .map(|l| {
                                inner.document_windows.contains(l)
                                    && inner.states.get(l).map(|s| s.created).unwrap_or(false)
                            })
                            .unwrap_or(false);
                        (focused, created)
                    };
                    if let Some(label) = focused {
                        if is_doc_created {
                            let _ = app.emit_to(&label, "editor-action", "close-work");
                        } else if let Some(win) = app.get_webview_window(&label) {
                            let _ = win.close();
                        }
                    }
                }
                action => {
                    let focused = {
                        let inner = state.0.lock().unwrap();
                        inner.focused_window.clone()
                    };
                    if let Some(label) = focused {
                        let is_help = {
                            let inner = state.0.lock().unwrap();
                            inner.help_windows.contains(&label)
                        };
                        if !is_help {
                            let _ = app.emit_to(&label, "editor-action", action);
                        }
                    }
                }
            }
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            let state = app.state::<AppState>();
            let label = window.label().to_string();

            match event {
                WindowEvent::Focused(true) => {
                    let mut inner = state.0.lock().unwrap();
                    inner.focused_window = Some(label.clone());
                    apply_menu_for_window(&inner, &label);
                }
                WindowEvent::CloseRequested { api, .. } => {
                    let should_confirm = {
                        let inner = state.0.lock().unwrap();
                        inner.document_windows.contains(&label)
                            && inner.states.get(&label).map(|s| s.created).unwrap_or(false)
                    };
                    if should_confirm {
                        let discard = app
                            .dialog()
                            .message("保存していない編集がある場合は変更が失われます。ウィンドウを閉じますか？")
                            .title("StoryMapEditor")
                            .kind(MessageDialogKind::Warning)
                            .buttons(MessageDialogButtons::OkCancelCustom(
                                "閉じる".to_string(),
                                "編集に戻る".to_string(),
                            ))
                            .blocking_show();
                        if !discard {
                            api.prevent_close();
                        }
                    }
                }
                WindowEvent::Destroyed => {
                    let comment_child = {
                        let mut inner = state.0.lock().unwrap();
                        inner.workspace.release_owner(&label);
                        let child = inner.comment_windows.remove(&label);
                        inner.document_windows.remove(&label);
                        inner.viewer_windows.remove(&label);
                        inner.read_only_windows.remove(&label);
                        inner.help_windows.remove(&label);
                        inner.states.remove(&label);
                        inner.project_paths.remove(&label);
                        inner.selected_paths.remove(&label);
                        inner.text_editors.remove(&label);
                        inner.external_ready.remove(&label);
                        if inner.external_target.as_deref() == Some(label.as_str()) {
                            inner.external_target = None;
                        }
                        if inner.focused_window.as_deref() == Some(label.as_str()) {
                            inner.focused_window = None;
                        }
                        if !inner.quitting {
                            refresh_document_windows(app, &mut inner);
                        }
                        child
                    };
                    if let Some(child_label) = comment_child {
                        if let Some(win) = app.get_webview_window(&child_label) {
                            let _ = win.close();
                        }
                    }
                    dispatch_external(app, &state);
                }
                _ => {}
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| match event {
        #[cfg(target_os = "macos")]
        RunEvent::Opened { urls } => {
            let paths: Vec<PathBuf> = urls.into_iter().filter_map(|u| u.to_file_path().ok()).collect();
            let state = app_handle.state::<AppState>();
            {
                let mut inner = state.0.lock().unwrap();
                if paths.len() != 1 || inner.external_path.is_some() {
                    app_handle
                        .dialog()
                        .message("Finderから開けるファイルは一度に1件です。現在の操作が終わってから、ファイルを1件ずつ開いてください。")
                        .title("StoryMapEditor")
                        .kind(MessageDialogKind::Info)
                        .show(|_| {});
                    return;
                }
                inner.external_path = paths.into_iter().next();
            }
            dispatch_external(app_handle, &state);
        }
        RunEvent::ExitRequested { .. } => {
            let state = app_handle.state::<AppState>();
            let mut inner = state.0.lock().unwrap();
            inner.quitting = true;
        }
        RunEvent::Exit => {
            let state = app_handle.state::<AppState>();
            let mut inner = state.0.lock().unwrap();
            inner.workspace.close();
        }
        _ => {}
    });
}
