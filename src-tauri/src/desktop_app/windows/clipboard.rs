use crate::{security::require, storage::Result};
use std::{
    ptr::{null, null_mut},
    slice,
};
use windows_sys::{
    w,
    Win32::{
        Foundation::{GetLastError, GlobalFree, SetLastError, HANDLE, HWND},
        Graphics::Gdi::{DeleteEnhMetaFile, DeleteMetaFile, DeleteObject},
        System::{
            DataExchange::{
                CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData,
                GetClipboardOwner, GetClipboardSequenceNumber, OpenClipboard,
                RegisterClipboardFormatW, SetClipboardData, METAFILEPICT,
            },
            Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE},
            Ole::{
                OleDuplicateData, CF_BITMAP, CF_DSPBITMAP, CF_DSPENHMETAFILE, CF_DSPMETAFILEPICT,
                CF_ENHMETAFILE, CF_GDIOBJFIRST, CF_GDIOBJLAST, CF_METAFILEPICT, CF_OWNERDISPLAY,
                CF_PALETTE, CF_PRIVATEFIRST, CF_PRIVATELAST, CF_UNICODETEXT,
            },
        },
        UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, HWND_MESSAGE},
    },
};

const CLIPBOARD_ERROR: &str = "클립보드를 잠시 사용할 수 없습니다. 잠시 후 다시 실행하세요.";
const RESTORE_ERROR: &str = "클립보드의 기존 내용을 복구하지 못했습니다.";

pub(super) struct Pasteboard {
    owner: Owner,
    original: Option<Vec<Format>>,
    sequence: u32,
}

impl Pasteboard {
    pub(super) fn stage(prompt: &str) -> Result<Self> {
        let owner = Owner::new()?;
        let open = owner.open()?;
        let original = open.copy_contents()?;
        let mut board = Self {
            owner,
            original: Some(original),
            sequence: 0,
        };
        let mut temporary = temporary_formats(prompt)?;
        let staged = open.replace(&mut temporary);
        board.sequence = unsafe { GetClipboardSequenceNumber() };
        drop(open);
        staged?;
        Ok(board)
    }

    pub(super) fn still_owns(&self) -> bool {
        unsafe {
            GetClipboardOwner() == self.owner.0 && GetClipboardSequenceNumber() == self.sequence
        }
    }

    pub(super) fn restore(&mut self) -> Result<()> {
        if !self.still_owns() {
            self.original = None;
            return Ok(());
        }
        let open = self.owner.open().map_err(|_| RESTORE_ERROR)?;
        if self.still_owns() {
            if let Some(mut contents) = self.original.take() {
                open.replace(&mut contents).map_err(|_| RESTORE_ERROR)?;
            }
        }
        Ok(())
    }
}

impl Drop for Pasteboard {
    fn drop(&mut self) {
        let _ = self.restore();
    }
}

fn temporary_formats(prompt: &str) -> Result<Vec<Format>> {
    let marker =
        unsafe { RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing")) };
    require(marker != 0, CLIPBOARD_ERROR)?;
    let text = prompt.replace("\r\n", "\n").replace('\n', "\r\n");
    let text: Vec<_> = text.encode_utf16().chain(std::iter::once(0)).collect();
    Ok(vec![
        Format::from_words(marker, &[0])?,
        Format::from_words(CF_UNICODETEXT.into(), &text)?,
    ])
}

struct Owner(HWND);

impl Owner {
    fn new() -> Result<Self> {
        let handle = unsafe {
            CreateWindowExW(
                0,
                w!("STATIC"),
                null(),
                0,
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                null_mut(),
                null_mut(),
                null(),
            )
        };
        require(!handle.is_null(), CLIPBOARD_ERROR)?;
        Ok(Self(handle))
    }

    fn open(&self) -> Result<Open> {
        super::super::wait_for(1, || {
            (unsafe { OpenClipboard(self.0) } != 0).then_some(Open)
        })
        .ok_or_else(|| CLIPBOARD_ERROR.into())
    }
}

impl Drop for Owner {
    fn drop(&mut self) {
        unsafe { DestroyWindow(self.0) };
    }
}

struct Open;

impl Open {
    fn copy_contents(&self) -> Result<Vec<Format>> {
        let mut formats = Vec::new();
        let mut id = 0;
        loop {
            unsafe { SetLastError(0) };
            id = unsafe { EnumClipboardFormats(id) };
            if id == 0 {
                require(unsafe { GetLastError() } == 0, CLIPBOARD_ERROR)?;
                return Ok(formats);
            }
            if !ole_bookkeeping(id) {
                formats.push(Format::copy(id)?);
            }
        }
    }

    fn replace(&self, formats: &mut [Format]) -> Result<()> {
        require(unsafe { EmptyClipboard() } != 0, CLIPBOARD_ERROR)?;
        formats.iter_mut().try_for_each(Format::transfer)
    }
}

impl Drop for Open {
    fn drop(&mut self) {
        unsafe { CloseClipboard() };
    }
}

fn ole_bookkeeping(id: u32) -> bool {
    // These formats refer to the original OLE owner's COM object.
    id == unsafe { RegisterClipboardFormatW(w!("Ole Private Data")) }
        || id == unsafe { RegisterClipboardFormatW(w!("DataObject")) }
}

struct Format {
    id: u32,
    handle: HANDLE,
}

impl Format {
    fn copy(id: u32) -> Result<Self> {
        let id16 = id as u16;
        require(
            id16 != CF_OWNERDISPLAY
                && !(CF_PRIVATEFIRST..=CF_PRIVATELAST).contains(&id16)
                && !(CF_GDIOBJFIRST..=CF_GDIOBJLAST).contains(&id16),
            "현재 클립보드 내용을 보존할 수 없습니다. 텍스트를 복사한 뒤 다시 실행하세요.",
        )?;
        let source = unsafe { GetClipboardData(id) };
        require(!source.is_null(), CLIPBOARD_ERROR)?;
        let handle = unsafe { OleDuplicateData(source, id16, GMEM_MOVEABLE) };
        require(!handle.is_null(), CLIPBOARD_ERROR)?;
        Ok(Self { id, handle })
    }

    fn from_words(id: u32, data: &[u16]) -> Result<Self> {
        let handle = unsafe { GlobalAlloc(GMEM_MOVEABLE, std::mem::size_of_val(data)) };
        require(!handle.is_null(), CLIPBOARD_ERROR)?;
        let format = Self { id, handle };
        let memory = unsafe { GlobalLock(handle) }.cast::<u16>();
        require(!memory.is_null(), CLIPBOARD_ERROR)?;
        unsafe {
            slice::from_raw_parts_mut(memory, data.len()).copy_from_slice(data);
            GlobalUnlock(handle);
        }
        Ok(format)
    }

    fn transfer(&mut self) -> Result<()> {
        require(
            !unsafe { SetClipboardData(self.id, self.handle) }.is_null(),
            CLIPBOARD_ERROR,
        )?;
        self.handle = null_mut();
        Ok(())
    }
}

impl Drop for Format {
    fn drop(&mut self) {
        if self.handle.is_null() {
            return;
        }
        unsafe {
            match self.id as u16 {
                CF_BITMAP | CF_DSPBITMAP | CF_PALETTE => {
                    DeleteObject(self.handle);
                }
                CF_ENHMETAFILE | CF_DSPENHMETAFILE => {
                    DeleteEnhMetaFile(self.handle);
                }
                CF_METAFILEPICT | CF_DSPMETAFILEPICT => {
                    let picture = GlobalLock(self.handle).cast::<METAFILEPICT>();
                    if let Some(picture) = picture.as_ref() {
                        DeleteMetaFile(picture.hMF);
                        GlobalUnlock(self.handle);
                    }
                    GlobalFree(self.handle);
                }
                _ => {
                    GlobalFree(self.handle);
                }
            }
        }
    }
}
