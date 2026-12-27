import { useEffect, useState } from 'react';
export default function TaskPage() {
  const [tasks, setTasks] = useState<{ id: number; title: string }[]>([]);
  const [title, setTitle] = useState('');
  const load = () => fetch('/api/tasks').then(r => r.json()).then(setTasks);
  useEffect(() => { void load(); }, []);
  async function submit() {
    await fetch('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) });
    setTitle(''); await load();
  }
  return <main><h1>Taskboard</h1><input value={title} onChange={e => setTitle(e.target.value)} /><button onClick={submit}>Add task</button><ul>{tasks.map(task => <li key={task.id}>{task.title}</li>)}</ul></main>;
}
