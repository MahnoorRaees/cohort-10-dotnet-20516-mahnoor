import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../api/client';
import { tasksApi } from '../../api/tasks';
import type { Task, TaskStatus } from '../../api/types';

/** Everything that shows tasks or counts them has to refresh after a change. */
export function useRefreshTasks() {
  const queryClient = useQueryClient();
  return (taskId?: number) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      taskId === undefined
        ? Promise.resolve()
        : queryClient.invalidateQueries({ queryKey: ['task', taskId] }),
    ]);
}

/** A 409 means someone else changed the task first; say so in words that tell the user what to do. */
export function changeErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409)
      return 'Someone else changed this task at the same time. We loaded the latest version; please try again.';
    if (error.status === 404) return 'This task no longer exists or you can no longer see it.';
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}

export function useChangeStatus() {
  const refresh = useRefreshTasks();
  return useMutation({
    mutationFn: ({ task, status }: { task: Pick<Task, 'id'>; status: TaskStatus }) =>
      tasksApi.changeStatus(task.id, status),
    // Refresh on failure as well: after a conflict or a delete the screen should show what the server has.
    onSettled: (_data, _error, { task }) => refresh(task.id),
  });
}
