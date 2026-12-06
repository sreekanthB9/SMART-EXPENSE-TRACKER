import { initDatabase } from './db.ts';
import { createApp } from './app.ts';

const PORT = Number(process.env.PORT) || 5000;

initDatabase();
const app = createApp();

app.listen(PORT, '127.0.0.1', () => {
  console.log(`SmartSpend API running on http://127.0.0.1:${PORT}`);
});
