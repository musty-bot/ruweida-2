import { DatabaseSync } from 'node:sqlite';
import { initAuthCreds, BufferJSON, proto } from '@whiskeysockets/baileys';

export async function useSqliteAuthState(botId) {
  const db = new DatabaseSync(`auth_${botId}.db`);
  db.exec('PRAGMA journal_mode = WAL;');
  
  db.exec(`
    CREATE TABLE IF NOT EXISTS auth (
      id TEXT PRIMARY KEY,
      data TEXT
    );
  `);

  const writeData = (data, id) => {
    const str = JSON.stringify(data, BufferJSON.replacer);
    db.prepare('INSERT OR REPLACE INTO auth (id, data) VALUES (?, ?)').run(id, str);
  };

  const readData = (id) => {
    const row = db.prepare('SELECT data FROM auth WHERE id = ?').get(id);
    if (!row) return null;
    return JSON.parse(row.data, BufferJSON.reviver);
  };

  const removeData = (id) => {
    db.prepare('DELETE FROM auth WHERE id = ?').run(id);
  };

  let creds = readData('creds');
  if (!creds) {
    creds = initAuthCreds();
    writeData(creds, 'creds');
  }

  return {
    state: {
      creds,
      keys: {
        get: (type, ids) => {
          const data = {};
          for (const id of ids) {
            let value = readData(`${type}-${id}`);
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            data[id] = value;
          }
          return data;
        },
        set: (data) => {
          for (const category in data) {
            for (const id in data[category]) {
              const value = data[category][id];
              if (value) {
                writeData(value, `${category}-${id}`);
              } else {
                removeData(`${category}-${id}`);
              }
            }
          }
        }
      }
    },
    saveCreds: () => writeData(creds, 'creds')
  };
}