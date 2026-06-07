import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
const dbPath = path.join(dataDir, 'store.json');

export interface UserRecord {
  id: number;
  email: string;
  password_hash: string;
  created_at: string;
}

export interface ScheduleRecord {
  id: number;
  user_id: number;
  name: string;
  data_json: string;
  updated_at: string;
}

interface Store {
  users: UserRecord[];
  schedules: ScheduleRecord[];
  nextUserId: number;
  nextScheduleId: number;
}

function ensureStore(): Store {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  if (!fs.existsSync(dbPath)) {
    const initial: Store = {
      users: [],
      schedules: [],
      nextUserId: 1,
      nextScheduleId: 1,
    };
    fs.writeFileSync(dbPath, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }

  return JSON.parse(fs.readFileSync(dbPath, 'utf-8')) as Store;
}

function saveStore(store: Store) {
  fs.writeFileSync(dbPath, JSON.stringify(store, null, 2), 'utf-8');
}

export const db = {
  findUserByEmail(email: string): UserRecord | undefined {
    const store = ensureStore();
    return store.users.find((u) => u.email === email);
  },

  createUser(email: string, passwordHash: string): UserRecord {
    const store = ensureStore();
    const user: UserRecord = {
      id: store.nextUserId++,
      email,
      password_hash: passwordHash,
      created_at: new Date().toISOString(),
    };
    store.users.push(user);
    saveStore(store);
    return user;
  },

  getLatestSchedule(userId: number): ScheduleRecord | undefined {
    const store = ensureStore();
    return [...store.schedules]
      .filter((s) => s.user_id === userId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  },

  saveSchedule(userId: number, name: string, dataJson: string) {
    const store = ensureStore();
    const existing = [...store.schedules]
      .filter((s) => s.user_id === userId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];

    const now = new Date().toISOString();

    if (existing) {
      existing.name = name;
      existing.data_json = dataJson;
      existing.updated_at = now;
    } else {
      store.schedules.push({
        id: store.nextScheduleId++,
        user_id: userId,
        name,
        data_json: dataJson,
        updated_at: now,
      });
    }

    saveStore(store);
  },
};
