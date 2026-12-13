pub(super) mod mcp;

use crate::{
    models::{AgentId, AgentIntegrations},
    security::require,
    storage::{files::open_regular, Result},
};
use std::{
    collections::HashSet,
    fmt::Write,
    io::{self, Read},
    path::Path,
};

const MAX_CONTENT_BYTES: usize = 1_000_000;
const MAX_PATH_BYTES: usize = 32 * 1024;

pub(crate) fn validate_integrations(kind: AgentId, files: &mut AgentIntegrations) -> Result<()> {
    unique_paths(&mut files.skill_files);
    unique_paths(&mut files.mcp_files);
    require(
        files
            .skill_files
            .iter()
            .chain(&files.mcp_files)
            .map(String::len)
            .sum::<usize>()
            <= MAX_PATH_BYTES,
        "등록한 파일 경로가 너무 깁니다. 파일 수를 줄여 주세요.",
    )?;
    skill_context(&files.skill_files)?;
    mcp::validate(kind, &files.mcp_files)
}

fn unique_paths(paths: &mut Vec<String>) {
    let mut seen = HashSet::new();
    paths.retain(|path| seen.insert(path.clone()));
}

pub(crate) fn skill_context(paths: &[String]) -> Result<String> {
    if paths.is_empty() {
        return Ok(String::new());
    }
    let mut context = String::from(
        "Use these user-selected skills when relevant. Resolve relative references from the directory of the corresponding skill file.\n",
    );
    let mut budget = MAX_CONTENT_BYTES;
    for path in paths {
        let text = read_config(path, &["md", "markdown"], &mut budget)?;
        require(
            !text.contains('\0') && !text.trim().is_empty(),
            &format!("스킬 파일의 내용을 확인해 주세요. ({path})"),
        )?;
        let _ = write!(
            context,
            "\n--- Skill file {path} ---\n{text}\n--- End of skill file ---\n"
        );
    }
    context.push_str("\nTask follows:\n");
    Ok(context)
}

fn read_config(path: &str, extensions: &[&str], budget: &mut usize) -> Result<String> {
    let file = Path::new(path);
    require(
        file.is_absolute() && !path.chars().any(char::is_control),
        &format!("파일의 절대 경로를 확인해 주세요. ({path})"),
    )?;
    require(
        extensions
            .iter()
            .any(|extension| has_extension(file, extension)),
        &format!("{} 파일을 선택해 주세요. ({path})", extensions.join(", ")),
    )?;
    let text = read_text(file, *budget)
        .map_err(|error| format!("연동 파일을 읽을 수 없습니다. ({path}) {error}"))?;
    *budget -= text.len();
    Ok(text.trim_start_matches('\u{feff}').to_owned())
}

fn read_text(path: &Path, limit: usize) -> io::Result<String> {
    let (file, metadata) = open_regular(&path.canonicalize()?)?;
    let size_error = || {
        io::Error::new(
            io::ErrorKind::InvalidData,
            "파일의 합계 크기가 1MB를 넘습니다.",
        )
    };
    if metadata.len() > limit as u64 {
        return Err(size_error());
    }
    let mut text = String::new();
    file.take(limit as u64 + 1).read_to_string(&mut text)?;
    if text.len() > limit {
        return Err(size_error());
    }
    Ok(text)
}

fn has_extension(path: &Path, expected: &str) -> bool {
    path.extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case(expected))
}
