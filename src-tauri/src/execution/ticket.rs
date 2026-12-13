use crate::{
    models::{Schedule, Settings, Ticket},
    security::{require, SecurityValidator},
    storage::{atomic, err, Result, StorageRepository},
};
use chrono::{Duration, Utc};
use hmac::{Hmac, Mac};
use sha2::Sha256;
use std::{fs::OpenOptions, io::Write};

#[derive(serde::Serialize, serde::Deserialize)]
struct SignedTicket {
    payload: String,
    signature: String,
}
// 실행 · 서명된 요청 준비
pub(super) fn prepare(
    repository: &StorageRepository,
    schedule: &Schedule,
    id: &str,
    settings: &Settings,
) -> Result<()> {
    SecurityValidator::input(&schedule.input, false)?;
    let mut input = schedule.input.clone();
    for agent in input.agents_mut()? {
        agent.integrations = settings
            .agent_integrations
            .get(&agent.cli)
            .cloned()
            .unwrap_or_default();
    }
    let ticket = Ticket {
        execution_id: id.into(),
        schedule: input,
        expires_at: Utc::now() + Duration::minutes(10),
    };
    let payload = serde_json::to_string(&ticket).map_err(err)?;
    let mut mac = new_mac(repository, true)?;
    mac.update(payload.as_bytes());
    let signed = SignedTicket {
        payload,
        signature: hex::encode(mac.finalize().into_bytes()),
    };
    atomic(&repository.run_path(id, "ticket")?, &signed)
}

// 보안 · HMAC 키 구성
fn new_mac(repository: &StorageRepository, create: bool) -> Result<Hmac<Sha256>> {
    Hmac::<Sha256>::new_from_slice(&repository.key(create)?).map_err(err)
}

// I/O · 저장 데이터 읽기
pub(super) fn read(repository: &StorageRepository, id: &str) -> Result<Ticket> {
    // JSON 이중 인코딩을 고려해 프롬프트 제한보다 큰 상한을 적용한다.
    let bytes = repository
        .read_run_file(id, "ticket", 16 * 1024 * 1024)?
        .ok_or("실행 요청 파일을 찾을 수 없습니다.")?;
    let signed: SignedTicket = serde_json::from_slice(&bytes).map_err(err)?;
    let mut mac = new_mac(repository, false)?;
    mac.update(signed.payload.as_bytes());
    mac.verify_slice(&hex::decode(signed.signature).map_err(err)?)
        .map_err(|_| "실행 요청의 서명이 올바르지 않습니다.")?;
    let ticket: Ticket = serde_json::from_str(&signed.payload).map_err(err)?;
    require(
        ticket.execution_id == id && ticket.expires_at >= Utc::now(),
        "만료됐거나 유효하지 않은 실행 요청입니다.",
    )?;
    Ok(ticket)
}

// 실행 · 중복 시작 차단
pub(super) fn claim(repository: &StorageRepository, id: &str) -> Result<()> {
    let mut claim = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(repository.run_path(id, "claim")?)
        .map_err(|_| "이미 시작한 실행 요청입니다.")?;
    write!(claim, "{}", std::process::id()).map_err(err)?;
    claim.sync_all().map_err(err)
}
