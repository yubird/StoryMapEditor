use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tauri::menu::{
    AboutMetadata, CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu,
};
use tauri::{AppHandle, Runtime};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DocumentWindowTitle {
    pub label: String,
    pub title: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandState {
    pub created: bool,
    pub undo: bool,
    pub redo: bool,
    pub rename: bool,
    pub select_all: bool,
    pub copy: bool,
    pub paste: bool,
    pub text_editing: bool,
    pub cut: bool,
    pub adjacent_walls: Option<bool>,
    pub floorplan_active: Option<bool>,
    pub building_names: Option<bool>,
    pub building_review: Option<bool>,
    pub world_active: Option<bool>,
    pub map_name: Option<String>,
    pub busy: bool,
}

pub struct AppMenuHandles<R: Runtime> {
    pub items: HashMap<String, MenuItem<R>>,
    pub check_items: HashMap<String, CheckMenuItem<R>>,
    pub window_checks: HashMap<String, CheckMenuItem<R>>,
}

pub fn document_window_titles(entries: &[(String, Option<String>, bool)]) -> Vec<DocumentWindowTitle> {
    let mut totals: HashMap<String, usize> = HashMap::new();
    for (_, name, _) in entries {
        let key = name.clone().unwrap_or_else(|| "マップ未作成".to_string());
        *totals.entry(key).or_insert(0) += 1;
    }
    let mut numbers: HashMap<String, usize> = HashMap::new();
    entries
        .iter()
        .map(|(label, name, read_only)| {
            let base = name.clone().unwrap_or_else(|| "マップ未作成".to_string());
            let num = numbers.entry(base.clone()).or_insert(0);
            *num += 1;
            let count = totals.get(&base).copied().unwrap_or(1);
            let suffix_num = if count > 1 { format!("（{}）", *num) } else { String::new() };
            let suffix_ro = if *read_only { "（閲覧）" } else { "" };
            DocumentWindowTitle {
                label: label.clone(),
                title: format!("{base}{suffix_num}{suffix_ro}"),
            }
        })
        .collect()
}

pub fn build_app_menu<R: Runtime>(
    app: &AppHandle<R>,
    window_titles: &[DocumentWindowTitle],
    version: &str,
    data_format_label: &str,
) -> tauri::Result<(Menu<R>, AppMenuHandles<R>)> {
    let mut items = HashMap::new();
    let mut check_items = HashMap::new();
    let mut window_checks = HashMap::new();

    let about_meta = AboutMetadata {
        name: Some("StoryMapEditor".to_string()),
        version: Some(format!("{version}\n{data_format_label}")),
        ..Default::default()
    };

    let app_sub = Submenu::with_items(
        app,
        "StoryMapEditor",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("StoryMapEditorについて"), Some(about_meta))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some("StoryMapEditorを終了"))?,
        ],
    )?;

    let m_new = MenuItem::with_id(app, "new", "新規作成", true, Some("CmdOrCtrl+N"))?;
    let m_open = MenuItem::with_id(app, "open", "作品を開く", true, Some("CmdOrCtrl+O"))?;
    let m_open_ro = MenuItem::with_id(app, "open-readonly", "作品を閲覧専用で開く", true, None::<&str>)?;
    let m_reload = MenuItem::with_id(app, "reload", "マップを再読み込み", false, None::<&str>)?;
    let m_save = MenuItem::with_id(app, "save", "保存", false, Some("CmdOrCtrl+S"))?;
    let m_save_as = MenuItem::with_id(app, "save-as", "名前を付けて保存", false, Some("CmdOrCtrl+Shift+S"))?;
    let m_export = MenuItem::with_id(app, "export", "PNG出力", false, Some("CmdOrCtrl+Shift+E"))?;
    let m_close = MenuItem::with_id(app, "close-work", "ウィンドウを閉じる", true, Some("CmdOrCtrl+W"))?;

    let file_sub = Submenu::with_items(
        app,
        "ファイル",
        true,
        &[
            &m_new,
            &m_open,
            &m_open_ro,
            &m_reload,
            &m_save,
            &m_save_as,
            &PredefinedMenuItem::separator(app)?,
            &m_export,
            &PredefinedMenuItem::separator(app)?,
            &m_close,
        ],
    )?;

    let m_undo = MenuItem::with_id(app, "undo", "戻す", false, Some("CmdOrCtrl+Z"))?;
    let m_redo = MenuItem::with_id(app, "redo", "やり直す", false, Some("CmdOrCtrl+Shift+Z"))?;
    let m_rename = MenuItem::with_id(app, "rename", "マップ名を変更", false, None::<&str>)?;
    let m_add_left = MenuItem::with_id(app, "add-left", "左に列を追加", false, None::<&str>)?;
    let m_add_right = MenuItem::with_id(app, "add-right", "右に列を追加", false, None::<&str>)?;
    let m_add_top = MenuItem::with_id(app, "add-top", "上に行を追加", false, None::<&str>)?;
    let m_add_bottom = MenuItem::with_id(app, "add-bottom", "下に行を追加", false, None::<&str>)?;
    let m_cut = PredefinedMenuItem::cut(app, Some("カット"))?;
    let m_copy = MenuItem::with_id(app, "copy", "コピー", false, Some("CmdOrCtrl+C"))?;
    let m_paste = MenuItem::with_id(app, "paste", "ペースト", false, Some("CmdOrCtrl+V"))?;
    let m_select_all = MenuItem::with_id(app, "select-all", "すべて選択", false, Some("CmdOrCtrl+A"))?;

    let edit_sub = Submenu::with_items(
        app,
        "編集",
        true,
        &[
            &m_undo,
            &m_redo,
            &m_rename,
            &PredefinedMenuItem::separator(app)?,
            &m_add_left,
            &m_add_right,
            &m_add_top,
            &m_add_bottom,
            &PredefinedMenuItem::separator(app)?,
            &m_cut,
            &m_copy,
            &m_paste,
            &m_select_all,
        ],
    )?;

    let m_comments = MenuItem::with_id(app, "comments-list", "コメント一覧", true, None::<&str>)?;
    let m_new_viewer = MenuItem::with_id(app, "new-viewer", "閲覧専用ウィンドウを開く", true, None::<&str>)?;
    let window_sub = Submenu::with_items(
        app,
        "ウィンドウ",
        true,
        &[
            &m_comments,
            &m_new_viewer,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::minimize(app, Some("最小化"))?,
            &PredefinedMenuItem::separator(app)?,
        ],
    )?;

    for wt in window_titles {
        let chk = CheckMenuItem::with_id(
            app,
            format!("window:{}", wt.label),
            &wt.title,
            true,
            false,
            None::<&str>,
        )?;
        window_sub.append(&chk)?;
        window_checks.insert(wt.label.clone(), chk);
    }

    let c_adjacent = CheckMenuItem::with_id(app, "adjacent-walls", "隣接階層の壁を透過表示", false, true, None::<&str>)?;
    let c_buildings = CheckMenuItem::with_id(app, "building-names", "建物名を表示", true, false, None::<&str>)?;
    let view_sub = Submenu::with_items(app, "表示", true, &[&c_adjacent, &c_buildings])?;

    let m_guide = MenuItem::with_id(app, "help-guide", "操作ガイド", true, None::<&str>)?;
    let m_licenses = MenuItem::with_id(app, "help-licenses", "ライセンス", true, None::<&str>)?;
    let help_sub = Submenu::with_items(app, "ヘルプ", true, &[&m_guide, &m_licenses])?;

    let menu = Menu::with_items(
        app,
        &[&app_sub, &file_sub, &edit_sub, &window_sub, &view_sub, &help_sub],
    )?;

    for (id, item) in [
        ("new", m_new),
        ("open", m_open),
        ("open-readonly", m_open_ro),
        ("reload", m_reload),
        ("save", m_save),
        ("save-as", m_save_as),
        ("export", m_export),
        ("close-work", m_close),
        ("undo", m_undo),
        ("redo", m_redo),
        ("rename", m_rename),
        ("add-left", m_add_left),
        ("add-right", m_add_right),
        ("add-top", m_add_top),
        ("add-bottom", m_add_bottom),
        ("copy", m_copy),
        ("paste", m_paste),
        ("select-all", m_select_all),
        ("comments-list", m_comments),
        ("new-viewer", m_new_viewer),
        ("help-guide", m_guide),
        ("help-licenses", m_licenses),
    ] {
        items.insert(id.to_string(), item);
    }
    check_items.insert("adjacent-walls".to_string(), c_adjacent);
    check_items.insert("building-names".to_string(), c_buildings);

    Ok((
        menu,
        AppMenuHandles {
            items,
            check_items,
            window_checks,
        },
    ))
}

pub fn apply_command_state<R: Runtime>(
    handles: &AppMenuHandles<R>,
    state: Option<&CommandState>,
    is_help: bool,
    is_standalone_viewer: bool,
    is_read_only: bool,
    has_project_path: bool,
    focused_label: Option<&str>,
) {
    let v = state.cloned().unwrap_or_default();
    let viewer = is_help || is_standalone_viewer || is_read_only;
    let reviewing = v.building_review.unwrap_or(false);

    for name in ["new", "open", "open-readonly", "building-names"] {
        let enabled = !is_help
            && !v.busy
            && !reviewing
            && (!is_standalone_viewer || (name != "new" && name != "open-readonly"));
        if let Some(item) = handles.items.get(name) {
            let _ = item.set_enabled(enabled);
        }
        if let Some(chk) = handles.check_items.get(name) {
            let _ = chk.set_enabled(enabled);
        }
    }

    if let Some(close) = handles.items.get("close-work") {
        let _ = close.set_text(if !is_help && v.created {
            "作品を閉じる"
        } else {
            "ウィンドウを閉じる"
        });
        let _ = close.set_enabled(!v.busy && !reviewing);
    }

    if let Some(adj) = handles.check_items.get("adjacent-walls") {
        let _ = adj.set_enabled(v.floorplan_active.unwrap_or(false));
        if let Some(checked) = v.adjacent_walls {
            let _ = adj.set_checked(checked);
        }
    }
    if let Some(bld) = handles.check_items.get("building-names") {
        if let Some(checked) = v.building_names {
            let _ = bld.set_checked(checked);
        }
    }

    if let Some(reload) = handles.items.get("reload") {
        let _ = reload.set_enabled(!is_help && viewer && v.created && !v.busy && has_project_path);
    }

    let world_active = v.world_active.unwrap_or(false);
    for name in [
        "save",
        "save-as",
        "export",
        "undo",
        "redo",
        "rename",
        "add-left",
        "add-right",
        "add-top",
        "add-bottom",
        "select-all",
        "copy",
        "paste",
    ] {
        let flag = if name == "save" || name == "save-as" || name == "export" || name.starts_with("add-") {
            v.created
        } else if name == "select-all" {
            v.select_all
        } else if name == "undo" {
            v.undo
        } else if name == "redo" {
            v.redo
        } else if name == "rename" {
            v.rename
        } else if name == "copy" {
            v.copy
        } else if name == "paste" {
            v.paste
        } else {
            false
        };
        let enabled = !viewer && !(world_active && name == "export") && flag;
        if let Some(item) = handles.items.get(name) {
            let _ = item.set_enabled(enabled);
        }
    }

    for (label, chk) in &handles.window_checks {
        let _ = chk.set_checked(focused_label == Some(label.as_str()));
    }
}
