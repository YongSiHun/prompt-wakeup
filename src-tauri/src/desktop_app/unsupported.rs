use super::{DesktopApp, InstalledApp, Shortcut};
use crate::storage::Result;

const UNSUPPORTED: &str = "데스크톱 앱 예약은 Windows와 macOS에서 사용할 수 있습니다.";

pub(super) struct Target;

impl Target {
    pub(super) fn from_path(_: &str) -> Result<Self> {
        Err(UNSUPPORTED.into())
    }
}

pub(super) fn open(_: &Target) -> Result<()> {
    Err(UNSUPPORTED.into())
}

pub(super) fn installed() -> Result<Vec<InstalledApp>> {
    Ok(Vec::new())
}

pub(super) fn check_setup(_: &Target, _: &str) -> Result<()> {
    Err(UNSUPPORTED.into())
}

pub(super) fn deliver(
    _: &Target,
    _: &DesktopApp,
    _: &str,
    _: Option<&Shortcut>,
    _: Option<&Shortcut>,
) -> Result<()> {
    Err(UNSUPPORTED.into())
}
