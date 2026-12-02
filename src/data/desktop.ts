import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  CliInfo,
  CliKind,
  Snapshot,
  ScheduleInput,
  Settings,
} from "../types";

interface MutationInputs {
  save_settings: { settings: Settings };
  save_schedule: { id: string | null; input: ScheduleInput };
  schedule_action: { id: string; action: "run" | "cancel" };
  delete_execution: { id: string };
}

export type Mutation = {
  [K in keyof MutationInputs]: [command: K, args: MutationInputs[K]];
}[keyof MutationInputs];

export const desktop = {
  snapshot: () => invoke<Snapshot>("snapshot"),
  detectClis: () => invoke<CliInfo[]>("detect_clis"),
  registerCli: (kind: CliKind, path: string) =>
    invoke<CliInfo>("manual_cli", { kind, path }),
  mutate: (...[command, args]: Mutation) => invoke<void>(command, args),
  readOutput: (id: string) => invoke<string>("execution_output", { id }),
  outputPath: (id: string) => invoke<string>("execution_output_path", { id }),
  openOutput: (id: string, folder: boolean) =>
    invoke<void>("open_execution_output", { id, folder }),
  close: (action: "tray" | "quit") => invoke<void>("close_app", { action }),
  chooseDirectory: () => open({ directory: true, multiple: false }),
  chooseExecutable: (title: string) =>
    open({ directory: false, multiple: false, title }),
};
