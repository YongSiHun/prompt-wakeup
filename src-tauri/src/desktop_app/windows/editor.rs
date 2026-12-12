use super::{contains_prompt, err, Result};
use ::windows::{
    core::Interface,
    Win32::{
        Foundation::HWND,
        System::{
            Com::{CoCreateInstance, CLSCTX_INPROC_SERVER},
            Variant::{VariantClear, VT_BOOL},
        },
        UI::Accessibility::{
            CUIAutomation8, IUIAutomation, IUIAutomation2, IUIAutomationElement,
            IUIAutomationTextPattern, IUIAutomationValuePattern, UIA_DocumentControlTypeId,
            UIA_EditControlTypeId, UIA_IsReadOnlyAttributeId, UIA_TextPatternId,
            UIA_ValuePatternId,
        },
    },
};
use windows_sys::Win32::UI::WindowsAndMessaging::{GetAncestor, GA_ROOT};

pub(super) type Field = IUIAutomationElement;

pub(super) struct Automation(IUIAutomation);

impl Automation {
    pub(super) fn new() -> Result<Self> {
        let automation: IUIAutomation2 =
            unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER) }
                .map_err(err)?;
        unsafe { automation.SetConnectionTimeout(1500) }.map_err(err)?;
        unsafe { automation.SetTransactionTimeout(1500) }.map_err(err)?;
        Ok(Self(automation.cast().map_err(err)?))
    }

    pub(super) fn focused(
        &self,
        window: windows_sys::Win32::Foundation::HWND,
    ) -> Option<(Field, String)> {
        let field = unsafe { self.0.GetFocusedElement() }.ok()?;
        self.in_window(HWND(window), &field)?;
        let value = editor_text(&field)?;
        Some((field, value))
    }

    pub(super) fn has_value(
        &self,
        window: windows_sys::Win32::Foundation::HWND,
        field: &Field,
        expected: &str,
    ) -> bool {
        self.focused(window).is_some_and(|(current, value)| {
            unsafe { self.0.CompareElements(field, &current) }.is_ok_and(|same| same.as_bool())
                && contains_prompt(&value, expected)
        })
    }

    fn in_window(&self, window: HWND, field: &Field) -> Option<()> {
        let walker = unsafe { self.0.RawViewWalker() }.ok()?;
        let mut element = field.clone();
        for _ in 0..64 {
            let handle = unsafe { element.CurrentNativeWindowHandle() }.ok()?;
            if !handle.0.is_null() {
                return (unsafe { GetAncestor(handle.0, GA_ROOT) } == window.0).then_some(());
            }
            element = unsafe { walker.GetParentElement(&element) }.ok()?;
        }
        None
    }
}

fn editor_text(field: &Field) -> Option<String> {
    let kind = unsafe { field.CurrentControlType() }.ok()?;
    if ![UIA_EditControlTypeId, UIA_DocumentControlTypeId].contains(&kind)
        || unsafe { field.CurrentIsPassword() }.ok()?.as_bool()
        || !unsafe { field.CurrentHasKeyboardFocus() }.ok()?.as_bool()
    {
        return None;
    }
    value_text(field).or_else(|| document_text(field))
}

fn value_text(field: &Field) -> Option<String> {
    let value: IUIAutomationValuePattern =
        unsafe { field.GetCurrentPatternAs(UIA_ValuePatternId) }.ok()?;
    if unsafe { value.CurrentIsReadOnly() }.ok()?.as_bool() {
        return None;
    }
    let value = unsafe { value.CurrentValue() }.ok()?;
    Some(value.to_string())
}

fn document_text(field: &Field) -> Option<String> {
    let text: IUIAutomationTextPattern =
        unsafe { field.GetCurrentPatternAs(UIA_TextPatternId) }.ok()?;
    let range = unsafe { text.DocumentRange() }.ok()?;
    let mut attribute = unsafe { range.GetAttributeValue(UIA_IsReadOnlyAttributeId) }.ok()?;
    let writable = unsafe {
        let scalar = &attribute.Anonymous.Anonymous;
        let writable = scalar.vt == VT_BOOL && scalar.Anonymous.boolVal.0 == 0;
        let _ = VariantClear(&mut attribute);
        writable
    };
    if !writable {
        return None;
    }
    let value = unsafe { range.GetText(1_000_001) }.ok()?;
    Some(value.to_string())
}
