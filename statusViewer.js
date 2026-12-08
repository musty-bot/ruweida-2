import { feedDb } from './db.js';

export function attachStatusViewer(sock, source) {
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;

    for (const m of messages) {
      if (m.key.remoteJid !== 'status@broadcast') continue;
      if (!m.key.participant || m.key.fromMe) continue;

      const who = m.key.participant.split('@')[0];
      console.log(`[${source}] Found status from ${who}`);
      
      // 30-120s random delay to look human
      const delay = Math.floor(Math.random() * (120000 - 30000 + 1) + 30000);
      await new Promise(r => setTimeout(r, delay));

      try {
        const key = {
          remoteJid: 'status@broadcast',
          id: m.key.id,
          participant: m.key.participant
        };
        
        await sock.readMessages([key]);
        console.log(`[${source}] Viewed status from ${who}`);

        let text = '';
        let kind = 'unknown';
        if (m.message?.conversation) { text = m.message.conversation; kind = 'text'; }
        else if (m.message?.extendedTextMessage) { text = m.message.extendedTextMessage.text; kind = 'text'; }
        else if (m.message?.imageMessage) { text = m.message.imageMessage.caption || ''; kind = 'image'; }
        else if (m.message?.videoMessage) { text = m.message.videoMessage.caption || ''; kind = 'video'; }

        feedDb.prepare(`
          INSERT OR IGNORE INTO statuses (id, source, participant, kind, text, posted_at, viewed_at, key_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          m.key.id, source, m.key.participant, kind, text, 
          Number(m.messageTimestamp) * 1000, Date.now(), JSON.stringify(key)
        );

        feedDb.prepare('UPDATE burners SET last_seen = ? WHERE source = ?').run(Date.now(), source);

      } catch (err) {
        console.error(`[${source}] Failed to view status:`, err.message);
      }
    }
  });
}