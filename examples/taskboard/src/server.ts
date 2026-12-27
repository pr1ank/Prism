import express from 'express';
import { listTasks, createTask } from './taskService.js';
const app = express();
app.use(express.json());
app.get('/api/tasks', async (_req, res) => res.json(await listTasks()));
app.post('/api/tasks', async (req, res) => res.status(201).json(await createTask(req.body.title)));
export default app;
