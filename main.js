import 'dotenv/config';
import { app } from './dashboard.js';
import { feedDb, registerBurner } from './db.js';
import { useSqliteAuthState } from './authStore.js';
import { attachStatusViewer } from './statusViewer.js';
import makeWASocket from '@whiskeysockets/baileys';
import pino from 'pino';

const PORT = process.env.PORT || 3000;
const BURNERS = (process.env.BURNERS || 'you').split(',');

// 1. Start Web Dashboard
app.listen(PORT, '0.0.0.0', () => {
  console.log(`[main] Dashboard running on 0.0.0.0:${PORT}`);
});

// 2. Boot burners
async function bootBurners() {
  for (const botId of BURNERS) {
    registerBurner(botId);
    
    const { state, saveCreds } = await useSqliteAuthState(botId);
    
    // If not paired yet, wait for the web dashboard pairing flow
    if (!state.creds.me) {
      console.log(`[${botId}] Waiting for pairing via web dashboard...`);
      continue; 
    }

    console.log(`[${botId}] ✅ Session found, starting bot...`);
    
    const sock = makeWASocket({
      auth: state,
      logger: pino({ level: 'silent' }),
      syncFullHistory: false,
      getMessage: async () => ({ conversation: '' })
    });

    sock.ev.on('creds.update', saveCreds);
    attachStatusViewer(sock, botId);

    sock.ev.on('connection.update', (update) => {
      const { connection } = update;
      if (connection === 'open') console.log(`[${botId}] 🟢 Connected to WhatsApp!`);
      if (connection === 'close') console.log(`[${botId}] 🔴 Disconnected.`);
    });
  }
}

bootBurners();