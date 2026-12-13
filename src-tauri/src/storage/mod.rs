pub(crate) mod files;
pub mod output_files;
use crate::models::Snapshot;
use files::{open_optional, plain_metadata};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::value::RawValue;
use std::{
    fs::{self, File, OpenOptions},
    io::{self, BufWriter, Read, Write},
    path::{Path, PathBuf},
};

pub type Result<T> = std::result::Result<T, String>;
const SCHEMA_VERSION: u32 = 1;
#[derive(Serialize, Deserialize)]
struct Envelope<T> {
    schema_version: u32,
    data: T,
}
enum LoadError {
    Missing,
    Inaccessible(String),
    Schema,
    Corrupt(String),
}
#[derive(Clone)]
pub struct StorageRepository {
    pub root: PathBuf,
}

impl StorageRepository {
    // I/O · 저장소·파일 열기
    pub fn open() -> Result<Self> {
        Self::at(data_root()?)
    }
    // I/O · 저장소 초기화·접근 제한
    pub fn at(root: PathBuf) -> Result<Self> {
        fs::create_dir_all(&root).map_err(err)?;
        require_directory(&root)?;
        restrict(&root)?;
        fs::create_dir_all(root.join("runs")).map_err(err)?;
        require_directory(&root.join("runs"))?;
        Ok(Self { root })
    }

    // I/O · 작업 프로세스가 준비된 저장소 열기
    pub fn for_worker() -> Result<Self> {
        let root = data_root()?;
        require_directory(&root)?;
        require_directory(&root.join("runs"))?;
        Ok(Self { root })
    }
    // I/O · 데이터·백업 복구
    pub fn load<T: DeserializeOwned + Default>(
        &self,
        name: &str,
        warnings: &mut Vec<String>,
    ) -> Result<T> {
        let path = self.root.join(name);
        match read(&path) {
            Ok(value) => Ok(value),
            Err(LoadError::Missing) => self.restore_missing(name, &path, warnings),
            Err(LoadError::Inaccessible(error)) => {
                Err(format!("데이터 파일을 열 수 없습니다 ({name}). {error}"))
            }
            Err(LoadError::Schema) => Err(schema_error()),
            Err(LoadError::Corrupt(error)) => self.restore(name, error, warnings),
        }
    }
    // I/O · 누락된 원본의 백업 복구
    fn restore_missing<T: DeserializeOwned + Default>(
        &self,
        name: &str,
        path: &Path,
        warnings: &mut Vec<String>,
    ) -> Result<T> {
        let backup = path.with_extension("json.bak");
        match read(&backup) {
            Ok(value) => {
                copy_regular(&backup, path)?;
                warnings.push(format!(
                    "누락된 데이터 파일을 백업에서 복구했습니다 ({name})."
                ));
                Ok(value)
            }
            Err(LoadError::Missing) => Ok(T::default()),
            Err(LoadError::Schema) => Err(schema_error()),
            Err(LoadError::Corrupt(error) | LoadError::Inaccessible(error)) => {
                Err(format!("데이터 백업을 열 수 없습니다 ({name}). {error}"))
            }
        }
    }

    // I/O · 손상 원본 보존과 백업 복구
    fn restore<T: DeserializeOwned>(
        &self,
        name: &str,
        error: String,
        warnings: &mut Vec<String>,
    ) -> Result<T> {
        let path = self.root.join(name);
        let backup = path.with_extension("json.bak");
        let value = read(&backup).map_err(|_| {
            format!("데이터 파일이 손상됐습니다 ({name}). 원본을 보존했습니다. {error}")
        })?;
        copy_regular(
            &path,
            &path.with_extension(format!("corrupt-{}", uuid::Uuid::new_v4())),
        )?;
        copy_regular(&backup, &path)?;
        warnings.push(format!(
            "손상된 데이터 파일을 백업에서 복구했습니다 ({name})."
        ));
        Ok(value)
    }
    // I/O · 백업·원자적 저장
    pub fn save<T: Serialize>(&self, name: &str, data: &T) -> Result<()> {
        require_directory(&self.root)?;
        let path = self.root.join(name);
        backup(&path)?;
        atomic(
            &path,
            &Envelope {
                schema_version: SCHEMA_VERSION,
                data,
            },
        )
    }
    // I/O · 변경된 데이터만 저장
    pub fn save_changes(&self, previous: &Snapshot, next: &Snapshot) -> Result<()> {
        // Commit history before schedules so recovery can detect interrupted launches.
        if previous.executions != next.executions {
            self.save("executions.json", &next.executions)?;
        }
        if previous.schedules != next.schedules {
            self.save("schedules.json", &next.schedules)?;
        }
        if previous.settings != next.settings {
            self.save("settings.json", &next.settings)?;
        }
        Ok(())
    }
    // 보안 · UUID·파일 종류 검증
    pub fn run_path(&self, id: &str, suffix: &str) -> Result<PathBuf> {
        let parsed = uuid::Uuid::parse_str(id).map_err(|_| "실행 ID가 올바르지 않습니다.")?;
        crate::security::require(parsed.to_string() == id, "실행 ID가 올바르지 않습니다.")?;
        crate::security::require(
            ["ticket", "claim", "result", "output"].contains(&suffix),
            "실행 데이터 종류가 올바르지 않습니다.",
        )?;
        let runs = self.root.join("runs");
        require_directory(&self.root)?;
        require_directory(&runs)?;
        Ok(runs.join(format!("{id}.{suffix}")))
    }

    // I/O · 실행 부속 파일을 제한된 크기로 읽기
    pub(crate) fn read_run_file(
        &self,
        id: &str,
        suffix: &str,
        max_bytes: u64,
    ) -> Result<Option<Vec<u8>>> {
        read_bounded(&self.run_path(id, suffix)?, max_bytes)
    }

    // I/O · 실행 부속 파일 정리
    pub fn remove_run_file(&self, id: &str, suffix: &str) {
        if let Ok(path) = self.run_path(id, suffix) {
            let _ = fs::remove_file(path);
        }
    }
    // I/O · 실행 관련 파일 정리
    pub fn remove_run(&self, id: &str) {
        for suffix in ["ticket", "claim", "result", "output"] {
            self.remove_run_file(id, suffix);
        }
    }
    // 보안 · 실행 서명 키 조회·생성
    pub fn key(&self, create: bool) -> Result<Vec<u8>> {
        require_directory(&self.root)?;
        let path = self.root.join("runner.key");
        if let Some(key) = read_bounded(&path, 32)? {
            crate::security::require(key.len() == 32, "실행 키가 손상됐습니다.")?;
            return Ok(key);
        }
        crate::security::require(create, "실행 키가 없습니다.")?;
        create_key(&path)
    }
    // 조회 · 현재 상태 복제
    pub fn snapshot(&self) -> Result<Snapshot> {
        require_directory(&self.root)?;
        let mut warnings = Vec::new();
        let settings = self.load("settings.json", &mut warnings)?;
        Ok(Snapshot {
            schedules: self.load("schedules.json", &mut warnings)?,
            executions: self.load("executions.json", &mut warnings)?,
            settings,
            active: true,
            warnings,
        })
    }
}
// OS · 사용자 데이터 폴더 위치
fn data_root() -> Result<PathBuf> {
    Ok(dirs::data_local_dir()
        .ok_or("앱의 데이터 폴더를 찾을 수 없습니다.")?
        .join("PromptWakeup"))
}

// 보안 · 링크 없는 데이터 폴더 확인
pub(crate) fn require_directory(path: &Path) -> Result<()> {
    crate::security::require(
        plain_metadata(path).map_err(err)?.is_dir(),
        "데이터 경로가 폴더가 아닙니다.",
    )
}

// I/O · 파일 형식 확인과 스키마 역직렬화
fn read<T: DeserializeOwned>(path: &Path) -> std::result::Result<T, LoadError> {
    let (mut file, _) = open_optional(path)
        .map_err(|error| LoadError::Inaccessible(err(error)))?
        .ok_or(LoadError::Missing)?;
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes)
        .map_err(|error| LoadError::Inaccessible(err(error)))?;
    let data: Envelope<&RawValue> =
        serde_json::from_slice(&bytes).map_err(|error| LoadError::Corrupt(err(error)))?;
    if data.schema_version != SCHEMA_VERSION {
        return Err(LoadError::Schema);
    }
    serde_json::from_str(data.data.get()).map_err(|error| LoadError::Corrupt(err(error)))
}

// I/O · 지정한 크기까지만 파일 읽기
fn read_bounded(path: &Path, max_bytes: u64) -> Result<Option<Vec<u8>>> {
    let Some((file, _)) = open_optional(path).map_err(err)? else {
        return Ok(None);
    };
    let mut bytes = Vec::new();
    file.take(max_bytes + 1)
        .read_to_end(&mut bytes)
        .map_err(err)?;
    crate::security::require(
        bytes.len() as u64 <= max_bytes,
        "저장된 파일 크기가 허용 범위를 넘었습니다.",
    )?;
    Ok(Some(bytes))
}
// 검증 · 미지원 스키마 안내
fn schema_error() -> String {
    "이 버전에서 열 수 없는 파일입니다. 원본을 보관했습니다. 앱을 업데이트하세요.".into()
}
// I/O · 이전 파일 보존
fn backup(path: &Path) -> Result<()> {
    if let Some((file, _)) = open_optional(path).map_err(err)? {
        copy_atomic(file, &path.with_extension("json.bak"))?;
    }
    Ok(())
}

// I/O · 검증된 원본 파일 복사
fn copy_regular(from: &Path, to: &Path) -> Result<()> {
    let (file, _) = open_optional(from)
        .map_err(err)?
        .ok_or("원본 파일을 찾을 수 없습니다.")?;
    copy_atomic(file, to)
}

// I/O · 백업을 임시 파일로 기록 후 교체
fn copy_atomic(mut from: File, to: &Path) -> Result<()> {
    write_atomic(to, |writer| {
        io::copy(&mut from, writer).map(|_| ()).map_err(err)
    })
}
// 보안 · 무작위 키 생성·저장
fn create_key(path: &Path) -> Result<Vec<u8>> {
    use rand::RngCore;
    let mut key = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut key);
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(err)?;
    file.write_all(&key).map_err(err)?;
    file.sync_all().map_err(err)?;
    Ok(key.to_vec())
}
// I/O · 임시 파일로 원자적 교체
pub fn atomic<T: Serialize>(path: &Path, value: &T) -> Result<()> {
    write_atomic(path, |writer| {
        serde_json::to_writer(writer, value).map_err(err)
    })
}

// I/O · 버퍼 기록과 원자적 파일 교체
fn write_atomic(
    path: &Path,
    write: impl FnOnce(&mut BufWriter<&mut File>) -> Result<()>,
) -> Result<()> {
    let parent = path.parent().ok_or("저장할 폴더를 찾을 수 없습니다.")?;
    let mut file = tempfile::NamedTempFile::new_in(parent).map_err(err)?;
    {
        let mut writer = BufWriter::new(file.as_file_mut());
        write(&mut writer)?;
        writer.flush().map_err(err)?;
    }
    file.as_file().sync_all().map_err(err)?;
    file.persist(path).map_err(err)?;
    sync_directory(parent)
}
#[cfg(unix)]
// I/O · 디렉터리 동기화
fn sync_directory(path: &Path) -> Result<()> {
    fs::File::open(path)
        .and_then(|file| file.sync_all())
        .map_err(err)
}
#[cfg(not(unix))]
// I/O · 디렉터리 동기화
fn sync_directory(_: &Path) -> Result<()> {
    Ok(())
}
// 변환 · 파일·프로세스 오류
pub fn err(error: impl std::fmt::Display) -> String {
    format!("작업을 처리하지 못했습니다. {error}")
}
#[cfg(unix)]
// 보안 · 사용자 전용 접근 제한
fn restrict(path: &Path) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o700)).map_err(err)
}
#[cfg(windows)]
// 보안 · 사용자 전용 접근 제한
fn restrict(path: &Path) -> Result<()> {
    use std::os::windows::process::CommandExt;
    let user = current_user_sid()?;
    let output = crate::security::windows::system_command("icacls.exe")?
        .arg(path)
        .args(["/inheritance:r", "/grant:r", &format!("*{user}:(OI)(CI)F")])
        .creation_flags(0x08000000)
        .output()
        .map_err(err)?;
    crate::security::require(
        output.status.success(),
        "데이터 폴더 접근 권한 제한에 실패했습니다.",
    )
}

#[cfg(windows)]
// OS · 실제 프로세스 계정 SID
fn current_user_sid() -> Result<String> {
    use std::os::windows::process::CommandExt;
    // Environment variables can describe a different account than the process token.
    let output = crate::security::windows::system_command("whoami.exe")?
        .args(["/user", "/fo", "csv", "/nh"])
        .creation_flags(0x08000000)
        .output()
        .map_err(err)?;
    crate::security::require(output.status.success(), "실행 계정 조회에 실패했습니다.")?;
    let identity = String::from_utf8_lossy(&output.stdout);
    let (_, sid) = identity
        .trim()
        .rsplit_once(',')
        .ok_or("실행 계정 SID가 없습니다.")?;
    let sid = sid.trim_matches('"');
    crate::security::require(
        sid.starts_with("S-1-")
            && sid[4..]
                .chars()
                .all(|value| value.is_ascii_digit() || value == '-'),
        "실행 계정 SID가 올바르지 않습니다.",
    )?;
    Ok(sid.to_owned())
}

#[cfg(test)]
mod tests;
