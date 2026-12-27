import { db } from './store.js';
export async function listTasks() {
  return db.task.findMany({ orderBy: { createdAt: 'desc' } });
}
export async function createTask(title: string) {
  if (!title || title.length > 200) throw new Error('Task title is required and must be under 200 characters.');
  return db.task.create({ data: { title } });
}
