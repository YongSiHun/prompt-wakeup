use crate::{security::require, storage::Result};
use objc2::{rc::Retained, runtime::ProtocolObject};
use objc2_app_kit::{NSPasteboard, NSPasteboardItem, NSPasteboardWriting};
use objc2_foundation::{NSArray, NSData, NSString};

const BOARD_ERROR: &str =
    "클립보드를 잠시 사용할 수 없습니다. 시스템 설정에서 앱의 붙여넣기 권한을 확인하세요.";

pub(super) struct Pasteboard {
    board: Retained<NSPasteboard>,
    original: Option<Vec<Retained<NSPasteboardItem>>>,
    sequence: isize,
}

impl Pasteboard {
    pub(super) fn stage(prompt: &str) -> Result<Self> {
        let board = NSPasteboard::generalPasteboard();
        let sequence = board.changeCount();
        let original = copy_items(&board)?;
        require(board.changeCount() == sequence, BOARD_ERROR)?;
        let item = NSPasteboardItem::new();
        require(
            item.setString_forType(
                &NSString::from_str(prompt),
                &NSString::from_str("public.utf8-plain-text"),
            ),
            BOARD_ERROR,
        )?;
        let _ = item.setData_forType(
            &NSData::with_bytes(&[]),
            &NSString::from_str("org.nspasteboard.ConcealedType"),
        );
        let sequence = board.clearContents();
        let mut pasteboard = Self {
            board,
            original: Some(original),
            sequence,
        };
        let written = write(&pasteboard.board, &[item]);
        pasteboard.sequence = pasteboard.board.changeCount();
        require(written, BOARD_ERROR)?;
        Ok(pasteboard)
    }

    pub(super) fn still_owns(&self) -> bool {
        self.board.changeCount() == self.sequence
    }

    pub(super) fn restore(&mut self) -> Result<()> {
        let Some(original) = self.original.take() else {
            return Ok(());
        };
        if !self.still_owns() {
            return Ok(());
        }
        self.board.clearContents();
        require(
            original.is_empty() || write(&self.board, &original),
            "클립보드의 기존 내용을 복구하지 못했습니다.",
        )
    }
}

impl Drop for Pasteboard {
    fn drop(&mut self) {
        let _ = self.restore();
    }
}

fn copy_items(board: &NSPasteboard) -> Result<Vec<Retained<NSPasteboardItem>>> {
    let Some(items) = board.pasteboardItems() else {
        return Ok(Vec::new());
    };
    (0..items.count())
        .map(|index| copy_item(&items.objectAtIndex(index)))
        .collect()
}

fn copy_item(source: &NSPasteboardItem) -> Result<Retained<NSPasteboardItem>> {
    let item = NSPasteboardItem::new();
    let types = source.types();
    for index in 0..types.count() {
        let kind = types.objectAtIndex(index);
        let data = source.dataForType(&kind).ok_or(BOARD_ERROR)?;
        require(item.setData_forType(&data, &kind), BOARD_ERROR)?;
    }
    Ok(item)
}

fn write(board: &NSPasteboard, items: &[Retained<NSPasteboardItem>]) -> bool {
    let items: Vec<&ProtocolObject<dyn NSPasteboardWriting>> = items
        .iter()
        .map(|item| ProtocolObject::from_ref(&**item))
        .collect();
    board.writeObjects(&NSArray::from_slice(&items))
}
