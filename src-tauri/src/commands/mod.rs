pub mod app;
pub mod clis;
pub mod desktop_apps;
pub mod executions;
pub mod schedules;
pub mod settings;
pub mod setup;

use crate::{runtime::blocking, scheduler::SchedulerManager};
use std::sync::Arc;
use tauri::State;

type ManagerState<'a> = State<'a, Arc<SchedulerManager>>;
