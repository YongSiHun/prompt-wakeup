use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::Arc,
};
use uuid::Uuid;

pub const MAX_SCHEDULE_AGENTS: usize = 30;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ScheduleStatus {
    Pending,
    Launching,
    Launched,
    Completed,
    Failed,
    Canceled,
    Missed,
}
impl ScheduleStatus {
    // 상태 · 실행 중 여부
    pub fn is_running(self) -> bool {
        matches!(self, Self::Launching | Self::Launched)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ExecutionStatus {
    Canceled,
    Launching,
    Launched,
    Completed,
    InputSent,
    Failed,
    Unknown,
    TrackingUnavailable,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum CliKind {
    Codex,
    Claude,
    Gemini,
}
impl CliKind {
    pub const ALL: [Self; 3] = [Self::Codex, Self::Claude, Self::Gemini];
    // 변환 · CLI 이름
    pub fn name(self) -> &'static str {
        match self {
            Self::Codex => "codex",
            Self::Claude => "claude",
            Self::Gemini => "gemini",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(untagged)]
pub enum AgentId {
    BuiltIn(CliKind),
    Custom(Uuid),
}

impl From<CliKind> for AgentId {
    fn from(kind: CliKind) -> Self {
        Self::BuiltIn(kind)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CustomCliOptions {
    pub name: String,
    pub arguments: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CustomCli {
    pub executable_path: String,
    #[serde(flatten)]
    pub options: CustomCliOptions,
}

// Reads saved desktop reservations so recovery can retire them without losing their details.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LegacyDesktopTarget {
    pub id: String,
    pub name: String,
    pub path: String,
    #[serde(default)]
    pub window_title: String,
    #[serde(default)]
    pub prepare_shortcut: String,
    pub send_shortcut: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AgentRole {
    Orchestrator,
    Worker,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct AgentIntegrations {
    pub skill_files: Vec<String>,
    pub mcp_files: Vec<String>,
}

impl AgentIntegrations {
    pub fn is_empty(&self) -> bool {
        self.skill_files.is_empty() && self.mcp_files.is_empty()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ScheduleAgent {
    pub cli: AgentId,
    pub cli_path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<AgentRole>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub nickname: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cli_options: Option<CustomCliOptions>,
    #[serde(default, skip_serializing_if = "AgentIntegrations::is_empty")]
    pub integrations: AgentIntegrations,
}

impl ScheduleAgent {
    pub fn label(&self) -> TargetLabel {
        TargetLabel::Cli {
            cli: self.cli,
            cli_name: self
                .cli_options
                .as_ref()
                .map(|options| options.name.clone()),
            nickname: (!self.nickname.is_empty()).then(|| self.nickname.clone()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CliTarget {
    #[serde(flatten)]
    pub agent: ScheduleAgent,
    pub working_directory: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub additional_directories: Vec<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub approve_edits: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub trust_gemini_workspace: bool,
}

impl CliTarget {
    pub fn for_agent(&self, agent: &ScheduleAgent) -> Self {
        Self {
            agent: agent.clone(),
            ..self.clone()
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(untagged)]
pub enum ScheduleTarget {
    LegacyDesktop { desktop: LegacyDesktopTarget },
    Cli(CliTarget),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(untagged)]
pub enum TargetLabel {
    Desktop {
        desktop_name: String,
    },
    Cli {
        cli: AgentId,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cli_name: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        nickname: Option<String>,
    },
}

impl TargetLabel {
    pub fn name(&self) -> &str {
        match self {
            Self::Desktop { desktop_name } => desktop_name,
            Self::Cli {
                nickname: Some(nickname),
                ..
            } => nickname,
            Self::Cli {
                cli_name: Some(name),
                ..
            } => name,
            Self::Cli {
                cli: AgentId::BuiltIn(kind),
                ..
            } => match kind {
                CliKind::Codex => "Codex CLI",
                CliKind::Claude => "Claude Code",
                CliKind::Gemini => "Gemini CLI",
            },
            Self::Cli { .. } => "직접 연결한 CLI",
        }
    }
}

impl ScheduleTarget {
    const CLI_ONLY: &str = "이 버전에서는 CLI 에이전트만 사용할 수 있습니다.";

    pub fn cli(&self) -> Result<&CliTarget, &'static str> {
        match self {
            Self::Cli(target) => Ok(target),
            Self::LegacyDesktop { .. } => Err(Self::CLI_ONLY),
        }
    }

    pub fn label(&self) -> TargetLabel {
        match self {
            Self::LegacyDesktop { desktop } => TargetLabel::Desktop {
                desktop_name: desktop.name.clone(),
            },
            Self::Cli(target) => target.agent.label(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ScheduleInput {
    pub name: String,
    #[serde(flatten)]
    pub target: ScheduleTarget,
    // A scheduled prompt can be shared by state copies and its execution record.
    pub prompt: Arc<str>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub participants: Vec<ScheduleAgent>,
    pub scheduled_at: DateTime<Utc>,
    pub timezone: String,
    pub local_time: String,
}

impl ScheduleInput {
    pub fn agents(&self) -> Result<impl Iterator<Item = &ScheduleAgent>, &'static str> {
        Ok(std::iter::once(&self.target.cli()?.agent).chain(&self.participants))
    }

    pub fn agents_mut(&mut self) -> Result<impl Iterator<Item = &mut ScheduleAgent>, &'static str> {
        let ScheduleTarget::Cli(first) = &mut self.target else {
            return Err(ScheduleTarget::CLI_ONLY);
        };
        Ok(std::iter::once(&mut first.agent).chain(&mut self.participants))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Schedule {
    pub id: String,
    #[serde(flatten)]
    pub input: ScheduleInput,
    pub status: ScheduleStatus,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub cancellation_recorded: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CliInfo {
    pub kind: AgentId,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom: Option<CustomCliOptions>,
    pub executable_path: String,
    pub available: bool,
    #[serde(default)]
    pub managed_install: bool,
    pub version: Option<String>,
    pub validation_error: Option<String>,
}
impl CliInfo {
    pub fn unavailable(kind: AgentId) -> Self {
        Self {
            kind,
            custom: None,
            executable_path: String::new(),
            available: false,
            managed_install: false,
            version: None,
            validation_error: None,
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExecutionRecord {
    #[serde(default)]
    pub prompt: Option<Arc<str>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub participants: Vec<TargetLabel>,
    pub id: String,
    pub schedule_id: String,
    pub name: String,
    #[serde(flatten)]
    pub target: TargetLabel,
    pub started_at: DateTime<Utc>,
    pub ended_at: Option<DateTime<Utc>>,
    pub status: ExecutionStatus,
    pub exit_code: Option<i32>,
    pub error: Option<String>,
}
impl ExecutionRecord {
    // 상태 · 초기값 구성
    pub fn new(schedule: &Schedule) -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            schedule_id: schedule.id.clone(),
            name: schedule.input.name.clone(),
            target: schedule.input.target.label(),
            prompt: Some(schedule.input.prompt.clone()),
            participants: schedule
                .input
                .participants
                .iter()
                .map(ScheduleAgent::label)
                .collect(),
            started_at: Utc::now(),
            ended_at: None,
            status: ExecutionStatus::Launching,
            exit_code: None,
            error: None,
        }
    }
    pub fn canceled(schedule: &Schedule, now: DateTime<Utc>) -> Self {
        Self {
            started_at: now,
            ended_at: Some(now),
            status: ExecutionStatus::Canceled,
            ..Self::new(schedule)
        }
    }

    pub fn retryable(&self) -> bool {
        self.ended_at.is_some()
            && matches!(
                self.status,
                ExecutionStatus::Failed | ExecutionStatus::Canceled
            )
            && matches!(self.target, TargetLabel::Cli { .. })
    }

    // 상태 · 추적 중 여부
    pub fn active(&self) -> bool {
        self.ended_at.is_none()
            && matches!(
                self.status,
                ExecutionStatus::Launching | ExecutionStatus::Launched | ExecutionStatus::Unknown
            )
    }
    // 변환 · 실행→예약 상태
    pub fn schedule_status(&self) -> ScheduleStatus {
        match self.status {
            ExecutionStatus::Completed | ExecutionStatus::InputSent => ScheduleStatus::Completed,
            ExecutionStatus::Canceled => ScheduleStatus::Canceled,
            ExecutionStatus::Launching => ScheduleStatus::Launching,
            ExecutionStatus::Launched => ScheduleStatus::Launched,
            _ => ScheduleStatus::Failed,
        }
    }
    // 상태 · 종료 추적 실패 기록
    pub fn mark_unknown(&mut self, now: DateTime<Utc>, error: String) {
        self.status = ExecutionStatus::Unknown;
        self.ended_at = Some(now);
        self.error = Some(error);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct Settings {
    pub custom_cli_paths: BTreeMap<String, String>,
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    pub disconnected_clis: BTreeSet<CliKind>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub custom_clis: BTreeMap<Uuid, CustomCli>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub agent_integrations: BTreeMap<AgentId, AgentIntegrations>,
    pub default_cli: Option<AgentId>,
    pub default_directory: String,
    pub theme: String,
    pub retention_days: u32,
}
impl Settings {
    pub fn cli_enabled(&self, id: AgentId) -> bool {
        match id {
            AgentId::BuiltIn(kind) => !self.disconnected_clis.contains(&kind),
            AgentId::Custom(id) => self.custom_clis.contains_key(&id),
        }
    }
}

impl Default for Settings {
    // 설정 · 기본값
    fn default() -> Self {
        Self {
            custom_cli_paths: BTreeMap::new(),
            disconnected_clis: BTreeSet::new(),
            custom_clis: BTreeMap::new(),
            agent_integrations: BTreeMap::new(),
            default_cli: None,
            default_directory: dirs::home_dir()
                .unwrap_or_default()
                .to_string_lossy()
                .into(),
            theme: "system".into(),
            retention_days: 90,
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Snapshot {
    pub schedules: Vec<Schedule>,
    pub executions: Vec<ExecutionRecord>,
    pub settings: Settings,
    pub active: bool,
    pub warnings: Vec<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaunchPlan {
    pub executable: String,
    pub arguments: Vec<String>,
    pub working_directory: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Ticket {
    pub execution_id: String,
    pub schedule: ScheduleInput,
    pub expires_at: DateTime<Utc>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunResult {
    pub execution_id: String,
    pub ended_at: DateTime<Utc>,
    pub exit_code: Option<i32>,
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub desktop_input_sent: bool,
}
