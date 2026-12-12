use super::super::{require, Key, Modifier, Result, Shortcut};
use core_foundation::{
    array::CFArray,
    base::{CFEqual, CFGetTypeID, CFType, CFTypeID, CFTypeRef, TCFType},
    boolean::CFBoolean,
    dictionary::{CFDictionary, CFDictionaryRef},
    string::{CFString, CFStringRef},
};
use std::ptr::null;

const PERMISSION_ERROR: &str =
    "시스템 설정 → 개인정보 보호 및 보안 → 손쉬운 사용에서 PromptWakeup을 허용하세요.";
const KEY_ERROR: &str = "대상 앱에 키를 보내지 못했습니다.";

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> bool;
    fn AXUIElementGetTypeID() -> CFTypeID;
    fn AXUIElementCreateSystemWide() -> CFTypeRef;
    fn AXUIElementGetPid(element: CFTypeRef, pid: *mut libc::pid_t) -> i32;
    fn AXUIElementSetMessagingTimeout(element: CFTypeRef, seconds: f32) -> i32;
    fn AXUIElementCopyAttributeValue(
        element: CFTypeRef,
        name: CFStringRef,
        result: *mut CFTypeRef,
    ) -> i32;
    fn AXUIElementIsAttributeSettable(
        element: CFTypeRef,
        name: CFStringRef,
        settable: *mut u8,
    ) -> i32;
    fn AXUIElementSetAttributeValue(element: CFTypeRef, name: CFStringRef, value: CFTypeRef)
        -> i32;
    fn AXUIElementPerformAction(element: CFTypeRef, name: CFStringRef) -> i32;
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGSessionCopyCurrentDictionary() -> CFDictionaryRef;
    fn CGPreflightPostEventAccess() -> bool;
    fn CGEventCreateKeyboardEvent(source: CFTypeRef, key: u16, down: bool) -> CFTypeRef;
    fn CGEventSourceFlagsState(state: i32) -> u64;
    fn CGEventSetFlags(event: CFTypeRef, flags: u64);
    fn CGEventPostToPid(pid: libc::pid_t, event: CFTypeRef);
}

pub(super) struct Element(CFType);

impl Element {
    pub(super) fn frontmost_app() -> Option<Self> {
        let system = owned(unsafe { AXUIElementCreateSystemWide() })?;
        Self(system).element("AXFocusedApplication")
    }

    pub(super) fn pid(&self) -> Option<libc::pid_t> {
        let mut pid = 0;
        let status = unsafe { AXUIElementGetPid(self.reference(), &mut pid) };
        (status == 0 && pid > 0).then_some(pid)
    }

    pub(super) fn same(&self, other: &Self) -> bool {
        unsafe { CFEqual(self.reference(), other.reference()) != 0 }
    }

    pub(super) fn element(&self, name: &str) -> Option<Self> {
        Self::from_value(self.attribute(name)?)
    }

    pub(super) fn windows(&self) -> Vec<Self> {
        self.attribute("AXWindows")
            .and_then(|value| value.downcast::<CFArray>())
            .map(|list| {
                list.iter()
                    .filter_map(|value| owned_copy(*value))
                    .filter_map(Self::from_value)
                    .collect()
            })
            .unwrap_or_default()
    }

    pub(super) fn title(&self) -> Option<String> {
        self.text("AXTitle")
    }

    pub(super) fn raise(&self) -> Result<()> {
        let action = CFString::new("AXRaise");
        let status =
            unsafe { AXUIElementPerformAction(self.reference(), action.as_concrete_TypeRef()) };
        require(status == 0, "대상 앱의 창을 앞으로 가져올 수 없습니다.")
    }

    pub(super) fn set_timeout(&self) {
        unsafe { AXUIElementSetMessagingTimeout(self.reference(), 1.0) };
    }

    pub(super) fn prepare_accessibility(&self) {
        let name = CFString::new("AXManualAccessibility");
        unsafe {
            AXUIElementSetAttributeValue(
                self.reference(),
                name.as_concrete_TypeRef(),
                CFBoolean::true_value().as_CFTypeRef(),
            );
        }
    }

    pub(super) fn editor_text(&self) -> Option<String> {
        let role = self.text("AXRole")?;
        if !matches!(role.as_str(), "AXTextField" | "AXTextArea")
            || self.text("AXSubrole").as_deref() == Some("AXSecureTextField")
            || !(self.settable("AXValue") || self.settable("AXSelectedText"))
        {
            return None;
        }
        self.text("AXValue")
    }

    fn from_value(value: CFType) -> Option<Self> {
        let is_element = unsafe { CFGetTypeID(value.as_CFTypeRef()) == AXUIElementGetTypeID() };
        is_element.then_some(Self(value))
    }

    fn reference(&self) -> CFTypeRef {
        self.0.as_CFTypeRef()
    }

    fn text(&self, name: &str) -> Option<String> {
        Some(self.attribute(name)?.downcast::<CFString>()?.to_string())
    }

    fn attribute(&self, name: &str) -> Option<CFType> {
        let name = CFString::new(name);
        let mut value = null();
        let status = unsafe {
            AXUIElementCopyAttributeValue(self.reference(), name.as_concrete_TypeRef(), &mut value)
        };
        if status != 0 {
            return None;
        }
        owned(value)
    }

    fn settable(&self, name: &str) -> bool {
        let name = CFString::new(name);
        let mut value = 0;
        let status = unsafe {
            AXUIElementIsAttributeSettable(self.reference(), name.as_concrete_TypeRef(), &mut value)
        };
        status == 0 && value != 0
    }
}

fn owned_copy(value: CFTypeRef) -> Option<CFType> {
    (!value.is_null()).then(|| unsafe { CFType::wrap_under_get_rule(value) })
}

fn owned(value: CFTypeRef) -> Option<CFType> {
    (!value.is_null()).then(|| unsafe { CFType::wrap_under_create_rule(value) })
}

pub(super) struct KeyEvents;

const SHIFT: u64 = 1 << 17;
const CTRL: u64 = 1 << 18;
const ALT: u64 = 1 << 19;
const CMD: u64 = 1 << 20;

impl KeyEvents {
    pub(super) fn check_permissions() -> Result<Self> {
        let allowed = unsafe { AXIsProcessTrusted() && CGPreflightPostEventAccess() };
        require(allowed, PERMISSION_ERROR)?;
        Ok(Self)
    }

    pub(super) fn interactive() -> bool {
        let Some(session) = session() else {
            return false;
        };
        session_flag(&session, "kCGSessionOnConsoleKey")
            && !session_flag(&session, "CGSSessionScreenIsLocked")
    }

    pub(super) fn press(&self, pid: libc::pid_t, shortcut: &Shortcut) -> Result<()> {
        let physical_flags = unsafe { CGEventSourceFlagsState(1) };
        require(
            physical_flags & (SHIFT | CTRL | ALT | CMD) == 0,
            "키보드에서 손을 뗀 뒤 다시 실행하세요.",
        )?;
        let flags = shortcut
            .modifiers
            .iter()
            .fold(0, |flags, key| flags | modifier_flags(*key));
        let key = keycode(shortcut.key);
        let down =
            owned(unsafe { CGEventCreateKeyboardEvent(null(), key, true) }).ok_or(KEY_ERROR)?;
        let up =
            owned(unsafe { CGEventCreateKeyboardEvent(null(), key, false) }).ok_or(KEY_ERROR)?;
        for event in [down, up] {
            unsafe {
                CGEventSetFlags(event.as_CFTypeRef(), flags);
                CGEventPostToPid(pid, event.as_CFTypeRef());
            }
        }
        Ok(())
    }
}

fn session() -> Option<CFDictionary<CFString, CFType>> {
    let dictionary = unsafe { CGSessionCopyCurrentDictionary() };
    (!dictionary.is_null()).then(|| unsafe { CFDictionary::wrap_under_create_rule(dictionary) })
}

fn session_flag(session: &CFDictionary<CFString, CFType>, name: &str) -> bool {
    session
        .find(&CFString::new(name))
        .and_then(|value| value.downcast::<CFBoolean>())
        .is_some_and(bool::from)
}

fn modifier_flags(modifier: Modifier) -> u64 {
    match modifier {
        Modifier::Primary | Modifier::Command => CMD,
        Modifier::Control => CTRL,
        Modifier::Shift => SHIFT,
        Modifier::Alt => ALT,
    }
}

fn keycode(key: Key) -> u16 {
    // Apple virtual key codes for ANSI letters and digits.
    const LETTERS: [u16; 26] = [
        0, 11, 8, 2, 14, 3, 5, 4, 34, 38, 40, 37, 46, 45, 31, 35, 12, 15, 1, 17, 32, 9, 13, 7, 16,
        6,
    ];
    const DIGITS: [u16; 10] = [29, 18, 19, 20, 21, 23, 22, 26, 28, 25];
    match key {
        Key::Letter(value) => LETTERS[usize::from(value - b'A')],
        Key::Digit(value) => DIGITS[usize::from(value - b'0')],
        Key::Enter => 36,
        Key::Tab => 48,
        Key::Space => 49,
        Key::Escape => 53,
    }
}
