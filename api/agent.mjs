import { handle } from '../src/handler.mjs';
export default async function (req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const [status, out] = await handle(req.body, process.env.GEMINI_API_KEY);
  res.status(status).json(out);
}
