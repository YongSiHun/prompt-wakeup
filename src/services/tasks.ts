import { useAppStore } from "../stores/app_store";
import type { ScheduleInput, Settings } from "../types";

export const tasks = {
  saveSchedule: (id: string | null, input: ScheduleInput) =>
    useAppStore.getState().perform("save_schedule", { id, input }),
  changeSchedule: (id: string, action: "run" | "cancel") =>
    useAppStore.getState().perform("schedule_action", { id, action }),
  deleteExecution: (id: string) =>
    useAppStore.getState().perform("delete_execution", { id }),
  saveSettings: (settings: Settings) =>
    useAppStore.getState().perform("save_settings", { settings }),
};
