export function isTaskCompleted(task: {
  completedAt?: Date | string | null;
  status?: { isFinal?: boolean | null } | null;
}): boolean {
  return task.completedAt != null || task.status?.isFinal === true;
}
