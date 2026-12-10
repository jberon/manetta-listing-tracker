export type ChecklistStatus = "open" | "in_progress" | "verified" | "blocked" | "not_applicable";

export type ChecklistDraft = {
  status: ChecklistStatus;
  note: string;
  dirtyStatus: boolean;
  dirtyNote: boolean;
  baseVersion: number;
};

export function updateChecklistDraft(
  current: ChecklistDraft | undefined,
  server: { status: ChecklistStatus; note: string; version: number },
  patch: Partial<Pick<ChecklistDraft, "status" | "note">>,
  dirty: Partial<Pick<ChecklistDraft, "dirtyStatus" | "dirtyNote">>,
): ChecklistDraft {
  return {
    status: current?.dirtyStatus ? current.status : server.status,
    note: current?.dirtyNote ? current.note : server.note,
    dirtyStatus: current?.dirtyStatus || false,
    dirtyNote: current?.dirtyNote || false,
    baseVersion: current?.baseVersion ?? server.version,
    ...patch,
    ...dirty,
  };
}