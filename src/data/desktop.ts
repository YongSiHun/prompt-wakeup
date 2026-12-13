import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";

export const desktop = {
  request: invoke,
  subscribe: listen,
  // OS · 폴더 선택 창 열기
  chooseDirectory: () =>
    open({ directory: true, multiple: false, title: "작업 폴더 선택" }),
  chooseDirectories: () =>
    open({ directory: true, multiple: true, title: "추가 작업 폴더 선택" }),
  chooseIntegrationFiles: (title: string, extensions: string[]) =>
    open({ multiple: true, title, filters: [{ name: title, extensions }] }),
  // OS · 실행 파일 선택 창 열기
  chooseExecutable: (title: string) =>
    open({ directory: false, multiple: false, title }),
};
