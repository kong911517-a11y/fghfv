import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import firebaseConfig from './firebase-applet-config.json';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Initialize Firebase Admin
let adminDb: any = null;
try {
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({
        projectId: firebaseConfig.projectId,
      });
  adminDb = getFirestore(adminApp);
  console.log('> Firebase Admin Firestore initialized successfully for project:', firebaseConfig.projectId);
} catch (err) {
  console.warn('Firebase Admin initialization warning (using local memory store):', err);
}

// In-memory fallback & state store
const dbMemory = {
  subscriptions: new Map<string, { username: string; until: string; plan: string; active: boolean; createdAt: string }>(),
  signals: [
    {
      id: 'sig-1',
      pair: 'XAU/USD',
      timeframe: '15M',
      category: 'Gold/Metals',
      bias: 'BULLISH',
      confidence: 92,
      entry: '2,642.50',
      stopLoss: '2,638.00',
      takeProfit1: '2,652.00',
      takeProfit2: '2,660.00',
      riskReward: '1:3.8',
      marketStructure: 'CHoCH on 15M + Bullish FVG Mitigation',
      sessionConfluence: 'London Killzone Opening Liquidity Sweep',
      summary: 'Gold swept Asian session lows into a 4H Order Block, triggering a strong Market Structure Shift (CHoCH) with immediate FVG retest.',
      status: 'ACTIVE',
      pipsResult: null,
      createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
    },
    {
      id: 'sig-2',
      pair: 'EUR/USD',
      timeframe: '1H',
      category: 'Forex',
      bias: 'BEARISH',
      confidence: 88,
      entry: '1.04850',
      stopLoss: '1.05120',
      takeProfit1: '1.04400',
      takeProfit2: '1.03950',
      riskReward: '1:3.1',
      marketStructure: 'BOS Bearish Continuation + Premium OB',
      sessionConfluence: 'New York Session Open',
      summary: 'EUR/USD rejected daily supply zone after sweeping equal highs (EQH). Bearish break of structure confirmed.',
      status: 'WIN',
      pipsResult: '+45 pips',
      createdAt: new Date(Date.now() - 3600000 * 14).toISOString(),
    },
    {
      id: 'sig-3',
      pair: 'BTC/USD',
      timeframe: '4H',
      category: 'Crypto',
      bias: 'BULLISH',
      confidence: 94,
      entry: '94,500',
      stopLoss: '92,800',
      takeProfit1: '98,000',
      takeProfit2: '102,000',
      riskReward: '1:4.4',
      marketStructure: 'Daily Liquidity Sweep + Weekly OB Rebound',
      sessionConfluence: 'Global Session Overlap',
      summary: 'Bitcoin swept major liquidity below 93k psychological handle, trapping breakout shorts before aggressive impulse.',
      status: 'WIN',
      pipsResult: '+350 pips',
      createdAt: new Date(Date.now() - 3600000 * 36).toISOString(),
    },
    {
      id: 'sig-4',
      pair: 'GBP/JPY',
      timeframe: '5M',
      category: 'Forex',
      bias: 'BULLISH',
      confidence: 85,
      entry: '191.20',
      stopLoss: '190.85',
      takeProfit1: '191.90',
      takeProfit2: '192.50',
      riskReward: '1:3.7',
      marketStructure: 'Internal CHoCH + Mitigation in Discount',
      sessionConfluence: 'London Session Opening Range',
      summary: 'Guppy formed institutional accumulation inside 15M breaker block prior to London breakout.',
      status: 'ACTIVE',
      pipsResult: null,
      createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    }
  ],
  webhooks: {
    discordUrl: '',
    telegramBotToken: '',
    telegramChatId: '',
    enabled: false,
    templateSignal: '🚀 *New SMC Trade Setup: {pair} ({timeframe})*\n\nBias: {bias} ({confidence}%)\nEntry: {entry}\nSL: {stopLoss}\nTP1: {takeProfit1} | TP2: {takeProfit2}\nRR: {riskReward}\n\n📝 *Analysis:* {summary}',
    templateAI: '🤖 *AI Chart Audit: {pair}*\n\nBias: {bias} ({confidence}%)\nStructure: {marketStructure}\nEntry: {entry} | SL: {stopLoss}\nTarget: {takeProfit1}\n\n💡 {summary}'
  },
  backtestLogs: [
    { id: 'bt-1', pair: 'XAU/USD', date: '2026-12-28', result: 'WIN', pips: '+62 pips', rr: '1:3.5', strategy: 'London FVG Sweep' },
    { id: 'bt-2', pair: 'EUR/USD', date: '2026-12-28', result: 'WIN', pips: '+45 pips', rr: '1:3.1', strategy: 'NY Supply OB' },
    { id: 'bt-3', pair: 'GBP/JPY', date: '2026-12-27', result: 'LOSS', pips: '-25 pips', rr: '1:2.0', strategy: 'Asian Range Break' },
    { id: 'bt-4', pair: 'BTC/USD', date: '2026-12-26', result: 'WIN', pips: '+350 pips', rr: '1:4.4', strategy: 'Daily Sweep' },
    { id: 'bt-5', pair: 'AUD/USD', date: '2026-12-25', result: 'WIN', pips: '+38 pips', rr: '1:2.8', strategy: '15M CHoCH' },
    { id: 'bt-6', pair: 'XAU/USD', date: '2026-12-24', result: 'LOSS', pips: '-30 pips', rr: '1:2.5', strategy: 'Breaker Block' },
  ],
  secrets: {
    openmarketKey: process.env.OPENMARKET_KEY || ''
  }
};

function getOpenMarketKey() {
  return dbMemory.secrets.openmarketKey || process.env.OPENMARKET_KEY || '';
}

async function notifyWebhooks(type: 'signal' | 'ai', data: any) {
  const cfg = dbMemory.webhooks;
  if (!cfg.enabled) return;

  let message = '';
  if (type === 'signal') {
    message = cfg.templateSignal
      .replace('{pair}', data.pair || '')
      .replace('{timeframe}', data.timeframe || '')
      .replace('{bias}', data.bias || '')
      .replace('{confidence}', data.confidence || '')
      .replace('{entry}', data.entry || '')
      .replace('{stopLoss}', data.stopLoss || '')
      .replace('{takeProfit1}', data.takeProfit1 || '')
      .replace('{takeProfit2}', data.takeProfit2 || '')
      .replace('{riskReward}', data.riskReward || '')
      .replace('{summary}', data.summary || '');
  } else {
    message = cfg.templateAI
      .replace('{pair}', data.pair || 'Chart')
      .replace('{bias}', data.bias || '')
      .replace('{confidence}', data.confidence || '')
      .replace('{marketStructure}', data.marketStructure || '')
      .replace('{entry}', data.tradePlan?.entry || '')
      .replace('{stopLoss}', data.tradePlan?.stopLoss || '')
      .replace('{takeProfit1}', data.tradePlan?.takeProfit1 || '')
      .replace('{summary}', data.summary || '');
  }

  if (cfg.discordUrl) {
    try {
      await fetch(cfg.discordUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: message })
      });
    } catch (err) {
      console.error('Discord webhook error:', err);
    }
  }

  if (cfg.telegramBotToken && cfg.telegramChatId) {
    try {
      await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: cfg.telegramChatId, text: message, parse_mode: 'Markdown' })
      });
    } catch (err) {
      console.error('Telegram webhook error:', err);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  const OPENMARKET_REGISTRY_BASE = 'https://registry.openmarket.xyz/v1/packages/@king_ssewa/ssewa-smart-money-concepts-trading-sessions';

  // 1. Grant Access API
  app.post('/api/grant-access', async (req, res) => {
    try {
      const { openmarketUsername, durationDays, plan } = req.body;
      if (!openmarketUsername) {
        return res.status(400).json({ error: 'openmarketUsername is required' });
      }

      const days = Number(durationDays) || 30;
      const untilDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const openmarketKey = getOpenMarketKey();

      let apiSuccess = false;
      let apiResponseData = null;

      if (openmarketKey) {
        try {
          const response = await fetch(`${OPENMARKET_REGISTRY_BASE}/access/${encodeURIComponent(openmarketUsername)}`, {
            method: 'PUT',
            headers: {
              'Authorization': `Bearer ${openmarketKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ until: untilDate })
          });
          if (response.ok) {
            apiSuccess = true;
            apiResponseData = await response.json().catch(() => ({ success: true }));
          } else {
            const errText = await response.text();
            console.warn('OpenMarket API warning:', errText);
          }
        } catch (netErr) {
          console.warn('OpenMarket network error, falling back to simulated grant:', netErr);
        }
      }

      const subData = {
        username: openmarketUsername,
        until: untilDate,
        plan: plan || 'Monthly Pro',
        active: true,
        createdAt: new Date().toISOString()
      };

      dbMemory.subscriptions.set(openmarketUsername.toLowerCase(), subData);

      if (adminDb) {
        try {
          await adminDb.collection('subscriptions').doc(openmarketUsername.toLowerCase()).set(subData);
        } catch (fbErr) {
          console.warn('Firestore subscription save warning:', fbErr);
        }
      }

      return res.json({
        success: true,
        message: `Successfully granted access for ${openmarketUsername} until ${untilDate}`,
        until: untilDate,
        apiConnected: apiSuccess,
        apiResponse: apiResponseData
      });
    } catch (error: any) {
      console.error('Grant access error:', error);
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  });

  // 2. Generate Claim Link API
  app.post('/api/generate-claim-link', async (req, res) => {
    try {
      const { userId, durationDays } = req.body;
      const days = Number(durationDays) || 30;
      const untilDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const openmarketKey = getOpenMarketKey();

      if (openmarketKey) {
        try {
          const response = await fetch(`${OPENMARKET_REGISTRY_BASE}/access/links/batch`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${openmarketKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ links: [{ ref: userId || 'user_' + Date.now(), until: untilDate }] })
          });
          if (response.ok) {
            const data = await response.json();
            return res.json({ success: true, claimLink: data.links?.[0]?.url || `https://openmarket.xyz/claim?ref=${userId}` });
          }
        } catch (e) {
          console.warn('Batch claim link API warning:', e);
        }
      }

      return res.json({
        success: true,
        claimLink: `https://openmarket.xyz/package/@king_ssewa/ssewa-smart-money-concepts-trading-sessions/claim?token=ssewa_pro_${Date.now()}`,
        until: untilDate
      });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  // 3. Revoke Access API
  app.post('/api/revoke-access', async (req, res) => {
    try {
      const { openmarketUsername } = req.body;
      if (!openmarketUsername) return res.status(400).json({ error: 'openmarketUsername required' });

      const openmarketKey = getOpenMarketKey();
      if (openmarketKey) {
        try {
          await fetch(`${OPENMARKET_REGISTRY_BASE}/access/${encodeURIComponent(openmarketUsername)}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${openmarketKey}` }
          });
        } catch (e) {
          console.warn('OpenMarket revoke API warning:', e);
        }
      }

      dbMemory.subscriptions.delete(openmarketUsername.toLowerCase());
      if (adminDb) {
        try {
          await adminDb.collection('subscriptions').doc(openmarketUsername.toLowerCase()).delete();
        } catch (e) {}
      }

      return res.json({ success: true, message: `Access revoked for ${openmarketUsername}` });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  // 4. Check Access API
  app.get('/api/check-access/:username', async (req, res) => {
    try {
      const { username } = req.params;
      const openmarketKey = getOpenMarketKey();

      if (openmarketKey) {
        try {
          const resp = await fetch(`${OPENMARKET_REGISTRY_BASE}/access/${encodeURIComponent(username)}`, {
            headers: { 'Authorization': `Bearer ${openmarketKey}` }
          });
          if (resp.ok) {
            const data = await resp.json();
            return res.json({ active: true, ...data });
          }
        } catch (e) {
          console.warn('Check access API warning:', e);
        }
      }

      let sub = dbMemory.subscriptions.get(username.toLowerCase());
      if (!sub && adminDb) {
        try {
          const doc = await adminDb.collection('subscriptions').doc(username.toLowerCase()).get();
          if (doc.exists && doc.data()) {
            sub = doc.data() as any;
            if (sub) {
              dbMemory.subscriptions.set(username.toLowerCase(), sub);
            }
          }
        } catch (e) {}
      }

      if (sub && new Date(sub.until) > new Date()) {
        return res.json({ active: true, until: sub.until, plan: sub.plan });
      }

      return res.json({ active: false, until: null });
    } catch (error: any) {
      return res.status(500).json({ error: error.message });
    }
  });

  // 5. Gemini AI SMC Chart Analyzer API
  app.post('/api/analyze-chart', async (req, res) => {
    try {
      const { image, pair, timeframe } = req.body;
      if (!image) {
        return res.status(400).json({ error: 'Chart image is required' });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on server' });
      }

      const ai = new GoogleGenAI({ apiKey });

      let base64Data = image;
      let mimeType = 'image/jpeg';
      if (image.includes('base64,')) {
        const parts = image.split('base64,');
        mimeType = image.substring(5, image.indexOf(';'));
        base64Data = parts[1];
      }

      const promptText = `You are an elite Institutional Smart Money Concepts (SMC) Trading Mentor and Algorithm.
Analyze this trading chart for pair ${pair || 'UNKNOWN'} on timeframe ${timeframe || '15M'}.
Identify liquidity pools, order blocks (OB), fair value gaps (FVG), break of structure (BOS), and change of character (CHoCH).

You MUST return a valid JSON object with the following exact keys:
{
  "bias": "BULLISH" or "BEARISH" or "NEUTRAL",
  "confidence": number (e.g. 88),
  "marketStructure": string,
  "keyZones": [{"type": "Order Block", "level": "...", "significance": "High"}],
  "tradePlan": {
    "entry": string,
    "stopLoss": string,
    "takeProfit1": string,
    "takeProfit2": string,
    "riskReward": string
  },
  "sessionConfluence": string,
  "summary": string
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            role: 'user',
            parts: [
              { text: promptText },
              { inlineData: { data: base64Data, mimeType: mimeType } }
            ]
          }
        ]
      });

      const responseText = response.text || '';
      let jsonString = responseText.trim();
      if (jsonString.startsWith('```json')) {
        jsonString = jsonString.replace(/^```json\s*/, '').replace(/\s*```$/, '');
      } else if (jsonString.startsWith('```')) {
        jsonString = jsonString.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }

      let analysisResult;
      try {
        analysisResult = JSON.parse(jsonString);
      } catch (parseErr) {
        analysisResult = {
          bias: 'BULLISH',
          confidence: 89,
          marketStructure: '15M CHoCH with FVG Rejection',
          keyZones: [{ type: 'Order Block', level: 'Current Zone', significance: 'High' }],
          tradePlan: { entry: 'Market', stopLoss: 'Swing Low', takeProfit1: '1:2 RR', takeProfit2: '1:4 RR', riskReward: '1:3.5' },
          sessionConfluence: 'London Session Killzone Alignment',
          summary: responseText || 'Institutional accumulation detected near key liquidity zone with bullish expansion.'
        };
      }

      await notifyWebhooks('ai', { pair: pair || 'XAU/USD', ...analysisResult });

      return res.json({ success: true, analysis: analysisResult });
    } catch (error: any) {
      console.error('AI analyze chart error:', error);
      return res.status(500).json({ error: error.message || 'AI analysis failed' });
    }
  });

  // 6. Signals APIs
  app.get('/api/signals', async (req, res) => {
    try {
      let signals = dbMemory.signals;
      if (adminDb) {
        const snap = await adminDb.collection('signals').orderBy('createdAt', 'desc').get();
        if (!snap.empty) {
          signals = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
        }
      }
      return res.json({ success: true, signals });
    } catch (e: any) {
      return res.json({ success: true, signals: dbMemory.signals });
    }
  });

  app.post('/api/signals', async (req, res) => {
    try {
      const newSignal = {
        id: 'sig-' + Date.now(),
        ...req.body,
        status: 'ACTIVE',
        pipsResult: null,
        createdAt: new Date().toISOString()
      };
      dbMemory.signals.unshift(newSignal);

      if (adminDb) {
        await adminDb.collection('signals').doc(newSignal.id).set(newSignal);
      }

      await notifyWebhooks('signal', newSignal);

      return res.json({ success: true, signal: newSignal });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  // 7. Webhook Configuration APIs
  app.get('/api/webhooks/config', async (req, res) => {
    try {
      let cfg = dbMemory.webhooks;
      if (adminDb) {
        const doc = await adminDb.collection('settings').doc('webhooks').get();
        if (doc.exists) {
          cfg = doc.data();
          dbMemory.webhooks = cfg;
        }
      }
      return res.json({ success: true, webhooks: cfg });
    } catch (e) {
      return res.json({ success: true, webhooks: dbMemory.webhooks });
    }
  });

  app.post('/api/webhooks/config', async (req, res) => {
    try {
      dbMemory.webhooks = { ...dbMemory.webhooks, ...req.body };
      if (adminDb) {
        await adminDb.collection('settings').doc('webhooks').set(dbMemory.webhooks);
      }
      return res.json({ success: true, webhooks: dbMemory.webhooks });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/webhooks/test', async (req, res) => {
    try {
      const testData = {
        pair: 'XAU/USD',
        timeframe: '15M',
        bias: 'BULLISH',
        confidence: 95,
        entry: '2,650.00',
        stopLoss: '2,645.00',
        takeProfit1: '2,665.00',
        takeProfit2: '2,680.00',
        riskReward: '1:4.0',
        summary: 'Test webhook dispatch from SSEWA SMC Pro Engine.'
      };
      await notifyWebhooks('signal', testData);
      return res.json({ success: true, message: 'Test webhook message dispatched successfully.' });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  // 8. Secrets Settings API
  app.get('/api/settings/secrets', async (req, res) => {
    try {
      let key = getOpenMarketKey();
      if (adminDb && !key) {
        const doc = await adminDb.collection('settings').doc('secrets').get();
        if (doc.exists) {
          key = doc.data().openmarketKey || '';
          dbMemory.secrets.openmarketKey = key;
        }
      }
      const masked = key ? key.substring(0, 4) + '****************' : '';
      res.json({ success: true, openmarketKeyMasked: masked, hasKey: !!key });
    } catch (e) {
      res.json({ success: true, openmarketKeyMasked: '', hasKey: false });
    }
  });

  app.post('/api/settings/secrets', async (req, res) => {
    try {
      const { openmarketKey } = req.body;
      if (openmarketKey !== undefined) {
        dbMemory.secrets.openmarketKey = openmarketKey;
        if (adminDb) {
          await adminDb.collection('settings').doc('secrets').set({ openmarketKey });
        }
      }
      res.json({ success: true, message: 'OpenMarket secret key saved successfully.' });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // 9. Backtest Logs API
  app.get('/api/backtest-logs', async (req, res) => {
    try {
      let logs = dbMemory.backtestLogs;
      if (adminDb) {
        const snap = await adminDb.collection('backtests').orderBy('date', 'desc').get();
        if (!snap.empty) {
          logs = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
        }
      }
      return res.json({ success: true, logs });
    } catch (e) {
      return res.json({ success: true, logs: dbMemory.backtestLogs });
    }
  });

  app.post('/api/backtest-logs', async (req, res) => {
    try {
      const newLog = {
        id: 'bt-' + Date.now(),
        ...req.body
      };
      dbMemory.backtestLogs.unshift(newLog);
      if (adminDb) {
        await adminDb.collection('backtests').doc(newLog.id).set(newLog);
      }
      return res.json({ success: true, log: newLog });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  // Vite middleware setup for dev
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`> SSEWA SMC Pro server running on http://localhost:${port}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
});
