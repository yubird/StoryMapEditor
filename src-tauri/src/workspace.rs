use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Revision {
    pub generation: u64,
    pub content: String,
}

struct Session {
    owner: String,
    directory: PathBuf,
    writing: HashSet<PathBuf>,
}

pub struct Workspace {
    root: PathBuf,
    directory: Option<PathBuf>,
    sessions: HashMap<String, Session>,
}

impl Workspace {
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            directory: None,
            sessions: HashMap::new(),
        }
    }

    pub fn sweep(&self) {
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            let _ = fs::DirBuilder::new()
                .recursive(true)
                .mode(0o700)
                .create(&self.root);
        }
        #[cfg(not(unix))]
        {
            let _ = fs::create_dir_all(&self.root);
        }

        let Ok(entries) = fs::read_dir(&self.root) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let Some(name) = entry.file_name().to_str().map(|s| s.to_string()) else {
                continue;
            };
            if let Some(pid) = parse_run_pid(&name) {
                if !is_process_alive(pid) {
                    let _ = fs::remove_dir_all(&path);
                }
            }
        }
    }

    pub fn create(&mut self, owner: &str) -> Result<String, String> {
        if self.directory.is_none() {
            self.sweep();
            let dir_name = format!("run-{}-{}", std::process::id(), &Uuid::new_v4().simple().to_string()[..6]);
            let dir_path = self.root.join(dir_name);
            create_private_dir(&dir_path)?;
            self.directory = Some(dir_path);
        }
        let id = Uuid::new_v4().to_string();
        let session_dir = self.directory.as_ref().unwrap().join(&id);
        create_private_dir(&session_dir)?;
        self.sessions.insert(
            id.clone(),
            Session {
                owner: owner.to_string(),
                directory: session_dir,
                writing: HashSet::new(),
            },
        );
        Ok(id)
    }

    fn validate_key(key: &str) -> Result<(), String> {
        if matches!(key, "world" | "shared" | "history") {
            return Ok(());
        }
        let rest = key
            .strip_prefix("region-")
            .or_else(|| key.strip_prefix("floorplan-"));
        if let Some(suffix) = rest {
            if !suffix.is_empty()
                && suffix.len() <= 80
                && suffix
                    .bytes()
                    .enumerate()
                    .all(|(i, b)| b.is_ascii_lowercase() || b.is_ascii_digit() || (i > 0 && b == b'-'))
            {
                return Ok(());
            }
        }
        Err("作業データの識別子が不正です。".to_string())
    }

    fn key_path(&self, owner: &str, id: &str, key: &str) -> Result<PathBuf, String> {
        let session = self
            .sessions
            .get(id)
            .filter(|s| s.owner == owner)
            .ok_or_else(|| "作業セッションが無効です。".to_string())?;
        Self::validate_key(key)?;
        Ok(session.directory.join(format!("{key}.json")))
    }

    pub fn read(&self, owner: &str, id: &str, key: &str) -> Result<Option<Revision>, String> {
        let path = self.key_path(owner, id, key)?;
        match fs::read_to_string(&path) {
            Ok(raw) => serde_json::from_str::<Revision>(&raw)
                .map(Some)
                .map_err(|e| format!("作業データの読み込みに失敗しました: {e}")),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(format!("作業データの読み込みに失敗しました: {e}")),
        }
    }

    pub fn write(
        &mut self,
        owner: &str,
        id: &str,
        key: &str,
        expected: u64,
        content: String,
    ) -> Result<u64, String> {
        Self::validate_key(key)?;
        let path = {
            let session = self
                .sessions
                .get_mut(id)
                .filter(|s| s.owner == owner)
                .ok_or_else(|| "作業セッションが無効です。".to_string())?;
            let path = session.directory.join(format!("{key}.json"));
            if session.writing.contains(&path) {
                return Err("作業データを確定中です。".to_string());
            }
            session.writing.insert(path.clone());
            path
        };

        let result = (|| {
            let current = self.read(owner, id, key)?;
            let current_gen = current.map(|r| r.generation).unwrap_or(0);
            if current_gen != expected {
                return Err("作業データの世代が一致しません。".to_string());
            }
            let generation = expected + 1;
            let session_dir = path.parent().unwrap();
            let temp_path = session_dir.join(format!("pending-{}", Uuid::new_v4()));
            let payload = serde_json::to_string(&Revision {
                generation,
                content,
            })
            .map_err(|e| e.to_string())?;

            let write_res = (|| -> std::io::Result<()> {
                let mut opts = OpenOptions::new();
                opts.write(true).create_new(true);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::OpenOptionsExt;
                    opts.mode(0o600);
                }
                let mut file = opts.open(&temp_path)?;
                file.write_all(payload.as_bytes())?;
                file.sync_all()?;
                fs::rename(&temp_path, &path)?;
                Ok(())
            })();

            if let Err(e) = write_res {
                let _ = fs::remove_file(&temp_path);
                return Err(format!("作業データの書き込みに失敗しました: {e}"));
            }
            Ok(generation)
        })();

        if let Some(session) = self.sessions.get_mut(id) {
            session.writing.remove(&path);
        }
        result
    }

    pub fn discard(&self, owner: &str, id: &str, key: &str) -> Result<(), String> {
        let path = self.key_path(owner, id, key)?;
        if let Some(session) = self.sessions.get(id) {
            if session.writing.contains(&path) {
                return Err("作業データを確定中です。".to_string());
            }
        }
        match fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("作業ファイルの削除に失敗しました: {e}")),
        }
    }

    pub fn release(&mut self, owner: &str, id: &str) -> Result<(), String> {
        let session = self
            .sessions
            .get(id)
            .filter(|s| s.owner == owner)
            .ok_or_else(|| "作業セッションが無効です。".to_string())?;
        let dir = session.directory.clone();
        self.sessions.remove(id);
        let _ = fs::remove_dir_all(&dir);
        Ok(())
    }

    pub fn release_owner(&mut self, owner: &str) {
        let ids: Vec<String> = self
            .sessions
            .iter()
            .filter(|(_, s)| s.owner == owner)
            .map(|(id, _)| id.clone())
            .collect();
        for id in ids {
            let _ = self.release(owner, &id);
        }
    }

    pub fn close(&mut self) {
        if let Some(dir) = self.directory.take() {
            let _ = fs::remove_dir_all(dir);
        }
        self.sessions.clear();
    }
}

fn create_private_dir(path: &PathBuf) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(path)
            .map_err(|e| format!("作業ディレクトリの作成に失敗しました: {e}"))
    }
    #[cfg(not(unix))]
    {
        fs::create_dir_all(path).map_err(|e| format!("作業ディレクトリの作成に失敗しました: {e}"))
    }
}

fn parse_run_pid(name: &str) -> Option<i32> {
    let rest = name.strip_prefix("run-")?;
    let (pid_str, suffix) = rest.split_once('-')?;
    if suffix.len() != 6 || !suffix.chars().all(|c| c.is_ascii_alphanumeric()) {
        return None;
    }
    pid_str.parse::<i32>().ok().filter(|&p| p > 0)
}

#[cfg(unix)]
fn is_process_alive(pid: i32) -> bool {
    let res = unsafe { libc::kill(pid, 0) };
    if res == 0 {
        return true;
    }
    std::io::Error::last_os_error().raw_os_error() != Some(libc::ESRCH)
}

#[cfg(not(unix))]
fn is_process_alive(_pid: i32) -> bool {
    true
}
