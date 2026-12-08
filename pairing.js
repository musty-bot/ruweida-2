import makeWASocket, { DisconnectReason } from '@whiskeysockets/baileys';
import pino from 'pino';
import { useSqliteAuthState } from './authStore.js';
import { feedDb } from './db.js';

class PairingManager {
  constructor() {
    this.states = new Map();
  }

  addSubscriber(botId, res) {
    if (!this.states.has(botId)) this.states.set(botId, { subscribers: new Set() });
    this.states.get(botId).subscribers.add(res);
    
    const state = this.states.get(botId);
    res.write(`data: ${JSON.stringify({ status: state.status || 'waiting', qr: state.qr })}\n\n`);
  }

  broadcast(botId, data) {
    const state = this.states.get(botId);
    if (state) {
      state.status = data.status || state.status;
      state.qr = data.qr || state.qr;
      for (const res of state.subscribers) {
        res.write(`data: ${JSON.stringify({ status: state.status, qr: state.qr })}\n\n`);
      }
    }
  }

  async startPairing(botId) {
    if (this.states.get(botId)?.sock) return;
    
    this.states.set(botId, { subscribers: new Set(), status: 'starting', qr: null });

    const { state, saveCreds } = await useSqliteAuthState(botId);
    const sock = makeWASocket({
      auth: state,
      printQRInTerminal: false,
      logger: pino({ level: 'silent' }),
      syncFullHistory: false,
    });

    this.states.get(botId).sock = sock;
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;
      
      if (qr) {
        this.broadcast(botId, { status: 'Scan QR Code', qr });
      }

      if (connection === 'open') {
        this.broadcast(botId, { status: '✅ Linked Successfully! Check Console.' });
        feedDb.prepare('INSERT OR REPLACE INTO burners (source, display_name, joined_at, paired_at) VALUES (?, ?, ?, ?)')
               .run(botId, botId, Date.now(), Date.now());
        
        setTimeout(() => {
          sock.end(undefined);
          this.states.delete(botId);
        }, 3000);
      }

      if (connection === 'close') {
        if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) {
          this.broadcast(botId, { status: 'Error connecting. Try again.' });
        }
      }
    });
  }
}

export const pairingManager = new PairingManager();