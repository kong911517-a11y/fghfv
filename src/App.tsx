import React, { useState, useEffect } from 'react';
import {
  Activity, ArrowUpRight, BarChart3, Bell, Bot, CheckCircle2, ChevronRight,
  Clock, Coins, Copy, Cpu, ExternalLink, Eye, FileText, Globe, Key, Layers,
  Lock, RefreshCw, Send, Server, Settings, Shield, Sparkles, Terminal,
  TrendingUp, Unlock, Upload, User, Zap, Check, X, ShieldAlert, Plus, LogIn
} from 'lucide-react';
import { auth, signInWithGoogle, logOut } from './lib/firebase.ts';
import { onAuthStateChanged } from 'firebase/auth';

interface Signal {
  id: string;
  pair: string;
  timeframe: string;
  category: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  confidence: number;
  entry: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  riskReward: string;
  marketStructure: string;
  sessionConfluence: string;
  summary: string;
  status: 'ACTIVE' | 'WIN' | 'LOSS';
  pipsResult: string | null;
  createdAt: string;
}

interface BacktestLog {
  id: string;
  pair: string;
  date: string;
  result: 'WIN' | 'LOSS';
  pips: string;
  rr: string;
  strategy: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'chart' | 'analyzer' | 'signals' | 'performance' | 'plans' | 'account'>('chart');
  
  // Interface View Mode: 'user' vs 'admin'
  const [interfaceMode, setInterfaceMode] = useState<'user' | 'admin'>('user');

  // Auth & Subscription State
  const [openmarketUsername, setOpenmarketUsername] = useState<string>(localStorage.getItem('ssewa_om_user') || '');
  const [firebaseUser, setFirebaseUser] = useState<any>(null);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(!!localStorage.getItem('ssewa_om_user'));
  const [subStatus, setSubStatus] = useState<{ active: boolean; until?: string; plan?: string }>({ active: false });
  const [checkingSub, setCheckingSub] = useState<boolean>(false);

  // Admin Mode & API Inspector
  const [apiLogs, setApiLogs] = useState<Array<{ time: string; method: string; endpoint: string; status: number; payload?: any }>>([
    { time: '10:00:15', method: 'GET', endpoint: '/api/signals', status: 200 },
    { time: '10:00:12', method: 'GET', endpoint: '/api/webhooks/config', status: 200 }
  ]);

  // Market Sessions State (Live Countdown)
  const [sessions] = useState([
    { name: 'Asian Killzone', status: 'CLOSED', timeRemaining: 'Opens in 2h 15m', active: false },
    { name: 'London Killzone', status: 'OPEN', timeRemaining: 'Closes in 3h 40m', active: true },
    { name: 'New York Killzone', status: 'OPEN', timeRemaining: 'Closes in 6h 10m', active: true },
  ]);

  // Signals State
  const [signals, setSignals] = useState<Signal[]>([]);
  const [signalFilter, setSignalFilter] = useState<string>('All');
  const [publishModalOpen, setPublishModalOpen] = useState<boolean>(false);
  const [newSignalForm, setNewSignalForm] = useState({
    pair: 'XAU/USD',
    timeframe: '15M',
    category: 'Gold/Metals',
    bias: 'BULLISH' as const,
    confidence: 90,
    entry: '2,645.00',
    stopLoss: '2,640.00',
    takeProfit1: '2,655.00',
    takeProfit2: '2,665.00',
    riskReward: '1:3.5',
    marketStructure: '15M CHoCH + FVG Mitigation',
    sessionConfluence: 'London Session Killzone',
    summary: 'Institutional liquidity sweep at key level with bullish expansion.'
  });

  // AI Analyzer State
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [aiPair, setAiPair] = useState<string>('XAU/USD');
  const [aiTimeframe, setAiTimeframe] = useState<string>('15M');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [aiResult, setAiResult] = useState<any>(null);

  // Performance & Backtest State
  const [backtestLogs, setBacktestLogs] = useState<BacktestLog[]>([]);

  // Webhooks State
  const [webhookConfig, setWebhookConfig] = useState({
    discordUrl: '',
    telegramBotToken: '',
    telegramChatId: '',
    enabled: false,
    templateSignal: '🚀 *New SMC Trade Setup: {pair} ({timeframe})*\n\nBias: {bias} ({confidence}%)\nEntry: {entry}\nSL: {stopLoss}\nTP1: {takeProfit1} | TP2: {takeProfit2}\nRR: {riskReward}\n\n📝 *Analysis:* {summary}',
    templateAI: '🤖 *AI Chart Audit: {pair}*\n\nBias: {bias} ({confidence}%)\nStructure: {marketStructure}\nEntry: {entry} | SL: {stopLoss}\nTarget: {takeProfit1}\n\n💡 {summary}'
  });
  const [webhookSavedMsg, setWebhookSavedMsg] = useState<string>('');

  // Secret Key State
  const [openmarketSecretInput, setOpenmarketSecretInput] = useState<string>('');
  const [secretKeyStatus, setSecretKeyStatus] = useState<{ hasKey: boolean; masked: string }>({ hasKey: false, masked: '' });

  // Checkout Modal State
  const [checkoutModal, setCheckoutModal] = useState<{ open: boolean; plan: string; price: string; duration: number } | null>(null);
  const [checkoutUsernameInput, setCheckoutUsernameInput] = useState<string>('');
  const [paymentProcessing, setPaymentProcessing] = useState<boolean>(false);
  const [paymentSuccess, setPaymentSuccess] = useState<boolean>(false);

  // Claim Link Modal
  const [claimModalOpen, setClaimModalOpen] = useState<boolean>(false);
  const [claimLinkResult, setClaimLinkResult] = useState<string>('');

  useEffect(() => {
    fetchSignals();
    fetchBacktests();
    fetchWebhookConfig();
    fetchSecretKeyStatus();

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setFirebaseUser(user);
        if (!openmarketUsername && user.email) {
          const derived = user.email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_');
          setOpenmarketUsername(derived);
          localStorage.setItem('ssewa_om_user', derived);
          setIsLoggedIn(true);
          checkAccess(derived);
        }
      } else {
        setFirebaseUser(null);
      }
    });

    if (openmarketUsername) {
      checkAccess(openmarketUsername);
    }

    return () => unsubscribe();
  }, []);

  const logApiCall = (method: string, endpoint: string, status: number, payload?: any) => {
    setApiLogs(prev => [{ time: new Date().toLocaleTimeString(), method, endpoint, status, payload }, ...prev.slice(0, 15)]);
  };

  const fetchSignals = async () => {
    try {
      const res = await fetch('/api/signals');
      const data = await res.json();
      if (data.success) {
        setSignals(data.signals);
        logApiCall('GET', '/api/signals', 200);
      }
    } catch (e) {
      logApiCall('GET', '/api/signals', 500);
    }
  };

  const fetchBacktests = async () => {
    try {
      const res = await fetch('/api/backtest-logs');
      const data = await res.json();
      if (data.success) {
        setBacktestLogs(data.logs);
      }
    } catch (e) {}
  };

  const fetchWebhookConfig = async () => {
    try {
      const res = await fetch('/api/webhooks/config');
      const data = await res.json();
      if (data.success) {
        setWebhookConfig(data.webhooks);
      }
    } catch (e) {}
  };

  const fetchSecretKeyStatus = async () => {
    try {
      const res = await fetch('/api/settings/secrets');
      const data = await res.json();
      if (data.success) {
        setSecretKeyStatus({ hasKey: data.hasKey, masked: data.openmarketKeyMasked });
      }
    } catch (e) {}
  };

  const checkAccess = async (username: string) => {
    if (!username) return;
    setCheckingSub(true);
    try {
      const res = await fetch(`/api/check-access/${encodeURIComponent(username)}`);
      const data = await res.json();
      setSubStatus(data);
      logApiCall('GET', `/api/check-access/${username}`, 200, data);
    } catch (e) {
      setSubStatus({ active: false });
      logApiCall('GET', `/api/check-access/${username}`, 500);
    } finally {
      setCheckingSub(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      const result = await signInWithGoogle();
      if (result.user) {
        setFirebaseUser(result.user);
        const derived = result.user.email ? result.user.email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_') : 'trader_' + Date.now();
        setOpenmarketUsername(derived);
        localStorage.setItem('ssewa_om_user', derived);
        setIsLoggedIn(true);
        checkAccess(derived);
      }
    } catch (e: any) {
      alert('Google Auth failed: ' + (e.message || e));
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!openmarketUsername.trim()) return;
    const cleanUser = openmarketUsername.trim();
    localStorage.setItem('ssewa_om_user', cleanUser);
    setOpenmarketUsername(cleanUser);
    setIsLoggedIn(true);
    checkAccess(cleanUser);
  };

  const handleLogout = async () => {
    try {
      await logOut();
    } catch (e) {}
    localStorage.removeItem('ssewa_om_user');
    setOpenmarketUsername('');
    setIsLoggedIn(false);
    setFirebaseUser(null);
    setSubStatus({ active: false });
  };

  const handleGrantSubscription = async (plan: string, durationDays: number) => {
    if (!checkoutUsernameInput.trim()) {
      alert('Please enter your OpenMarket username');
      return;
    }
    setPaymentProcessing(true);
    try {
      const res = await fetch('/api/grant-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openmarketUsername: checkoutUsernameInput.trim(),
          durationDays,
          plan
        })
      });
      const data = await res.json();
      logApiCall('POST', '/api/grant-access', 200, data);
      if (data.success) {
        setPaymentSuccess(true);
        setOpenmarketUsername(checkoutUsernameInput.trim());
        localStorage.setItem('ssewa_om_user', checkoutUsernameInput.trim());
        setIsLoggedIn(true);
        setSubStatus({ active: true, until: data.until, plan });
        setTimeout(() => {
          setPaymentProcessing(false);
          setCheckoutModal(null);
          setPaymentSuccess(false);
        }, 2000);
      } else {
        alert(data.error || 'Failed to grant access');
        setPaymentProcessing(false);
      }
    } catch (e: any) {
      alert('Network error during subscription checkout');
      setPaymentProcessing(false);
    }
  };

  const handleRevoke = async () => {
    if (!confirm(`Are you sure you want to revoke access for ${openmarketUsername}?`)) return;
    try {
      const res = await fetch('/api/revoke-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openmarketUsername })
      });
      const data = await res.json();
      logApiCall('POST', '/api/revoke-access', 200, data);
      if (data.success) {
        setSubStatus({ active: false });
        alert('Subscription access revoked successfully.');
      }
    } catch (e) {
      alert('Failed to revoke access');
    }
  };

  const handleGenerateClaimLink = async () => {
    try {
      const res = await fetch('/api/generate-claim-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: openmarketUsername || 'trader_' + Date.now(), durationDays: 30 })
      });
      const data = await res.json();
      if (data.success) {
        setClaimLinkResult(data.claimLink);
        setClaimModalOpen(true);
        logApiCall('POST', '/api/generate-claim-link', 200, data);
      }
    } catch (e) {
      alert('Failed to generate claim link');
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const runAiAnalysis = async () => {
    if (!selectedImage) {
      alert('Please upload or snap a chart screenshot first.');
      return;
    }
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/analyze-chart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: selectedImage,
          pair: aiPair,
          timeframe: aiTimeframe
        })
      });
      const data = await res.json();
      logApiCall('POST', '/api/analyze-chart', 200, data);
      if (data.success) {
        setAiResult(data.analysis);
      } else {
        alert(data.error || 'AI analysis failed');
      }
    } catch (e: any) {
      alert('Error connecting to Gemini AI analyzer');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePublishSignal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/signals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newSignalForm, pair: aiPair, timeframe: aiTimeframe })
      });
      const data = await res.json();
      if (data.success) {
        setSignals([data.signal, ...signals]);
        setPublishModalOpen(false);
        alert('Signal published successfully & pushed to Discord/Telegram webhooks!');
        logApiCall('POST', '/api/signals', 200);
      }
    } catch (e) {
      alert('Failed to publish signal');
    }
  };

  const saveWebhookSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/webhooks/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(webhookConfig)
      });
      const data = await res.json();
      if (data.success) {
        setWebhookSavedMsg('Webhook configuration saved successfully!');
        setTimeout(() => setWebhookSavedMsg(''), 3000);
        logApiCall('POST', '/api/webhooks/config', 200);
      }
    } catch (e) {
      alert('Failed to save webhook config');
    }
  };

  const testWebhook = async () => {
    try {
      const res = await fetch('/api/webhooks/test', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        alert('Test notification sent successfully to configured Discord/Telegram channels!');
      } else {
        alert('Test failed. Check webhook URLs and bot token.');
      }
    } catch (e) {
      alert('Failed to test webhooks');
    }
  };

  const handleSaveSecretKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/settings/secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openmarketKey: openmarketSecretInput.trim() })
      });
      const data = await res.json();
      if (data.success) {
        alert('OpenMarket API Secret Key saved successfully!');
        setOpenmarketSecretInput('');
        fetchSecretKeyStatus();
        logApiCall('POST', '/api/settings/secrets', 200);
      }
    } catch (e) {
      alert('Failed to save secret key');
    }
  };

  return (
    <div className="min-h-screen bg-[#07090E] text-[#F3F4F6] font-sans antialiased pb-24 selection:bg-emerald-500/30 selection:text-emerald-300">
      
      {/* TOP HEADER BAR */}
      <header className="sticky top-0 z-40 bg-[#111622]/95 backdrop-blur-md border-b border-[#1F2937] px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-3">
          
          {/* Logo & Status */}
          <div className="flex items-center justify-between w-full md:w-auto">
            <div className="flex items-center gap-2.5">
              <div className="relative flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/20 to-emerald-900/40 border border-emerald-500/40">
                <TrendingUp className="w-5 h-5 text-emerald-400" />
                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                </span>
              </div>
              <div>
                <h1 className="text-lg font-extrabold tracking-tight text-white flex items-center gap-1.5 font-mono">
                  SSEWA <span className="text-emerald-400 font-black">SMC PRO</span>
                </h1>
                <p className="text-[10px] text-gray-400 font-mono tracking-wide">SMART MONEY CONCEPTS & TRADING SESSIONS</p>
              </div>
            </div>

            {/* Interface Mode Switcher (Mobile) */}
            <div className="flex items-center gap-2 md:hidden">
              <button
                onClick={() => setInterfaceMode(interfaceMode === 'user' ? 'admin' : 'user')}
                className={`px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1 ${interfaceMode === 'admin' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' : 'bg-gray-800 text-gray-300 border border-gray-700'}`}
              >
                {interfaceMode === 'admin' ? <ShieldAlert className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
                {interfaceMode === 'admin' ? 'ADMIN UI' : 'MEMBER UI'}
              </button>
            </div>
          </div>

          {/* LIVE MARKET SESSIONS TICKER */}
          <div className="hidden lg:flex items-center gap-3 bg-[#0B0F17] px-3 py-1.5 rounded-xl border border-gray-800/80">
            <span className="text-[11px] font-mono text-gray-400 uppercase tracking-wider flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-emerald-400 animate-pulse" /> Killzones:
            </span>
            <div className="flex items-center gap-2">
              {sessions.map((s, idx) => (
                <div key={idx} className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#111622] border border-gray-800 text-xs font-mono">
                  <span className={`w-2 h-2 rounded-full ${s.active ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]' : 'bg-amber-500'}`} />
                  <span className="text-gray-300 font-medium">{s.name}</span>
                  <span className="text-[10px] text-gray-500">({s.timeRemaining})</span>
                </div>
              ))}
            </div>
          </div>

          {/* Desktop Right Actions: User / Admin Interface Switcher */}
          <div className="hidden md:flex items-center gap-3">
            <div className="bg-[#0B0F17] p-1 rounded-xl border border-gray-800 flex items-center gap-1">
              <button
                onClick={() => setInterfaceMode('user')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5 ${interfaceMode === 'user' ? 'bg-emerald-500 text-gray-950 shadow-[0_0_12px_rgba(16,185,129,0.3)]' : 'text-gray-400 hover:text-white'}`}
              >
                <User className="w-3.5 h-3.5" /> Member Interface
              </button>
              <button
                onClick={() => setInterfaceMode('admin')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5 ${interfaceMode === 'admin' ? 'bg-amber-500 text-gray-950 shadow-[0_0_12px_rgba(245,158,11,0.3)]' : 'text-gray-400 hover:text-white'}`}
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Admin Interface
              </button>
            </div>

            {isLoggedIn ? (
              <div className="flex items-center gap-2 bg-[#161D2E] px-3 py-1.5 rounded-xl border border-gray-700">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]" />
                <span className="text-xs font-mono text-gray-200">@{openmarketUsername}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${subStatus.active ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-400'}`}>
                  {subStatus.active ? 'PRO' : 'FREE'}
                </span>
              </div>
            ) : (
              <button
                onClick={() => setActiveTab('account')}
                className="px-4 py-1.5 rounded-xl text-xs font-mono font-bold bg-emerald-500 hover:bg-emerald-400 text-gray-950 transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.3)]"
              >
                <Key className="w-3.5 h-3.5" /> Sign In
              </button>
            )}
          </div>

        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <main className="max-w-7xl mx-auto px-4 py-6">

        {/* ---------------- ADMIN INTERFACE MODE ---------------- */}
        {interfaceMode === 'admin' ? (
          <div className="space-y-6 max-w-5xl mx-auto">
            <div className="bg-[#111622] p-6 rounded-2xl border border-amber-500/40 shadow-2xl space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-gray-800">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-white font-mono">SSEWA SMC Pro — Admin Control Center</h2>
                    <p className="text-xs text-gray-400">Manage OpenMarket indicator licensing, API keys, webhook integrations, and broadcast live signals.</p>
                  </div>
                </div>
                <button
                  onClick={() => setInterfaceMode('user')}
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-1.5"
                >
                  <User className="w-4 h-4" /> Switch to Member Interface
                </button>
              </div>

              {/* 1. OpenMarket API Key Secret Vault */}
              <div className="bg-[#0B0F17] p-5 rounded-2xl border border-gray-800 space-y-4">
                <h3 className="text-sm font-mono font-bold text-gray-200 uppercase tracking-wider flex items-center gap-2">
                  <Key className="w-4 h-4 text-emerald-400" /> OpenMarket API Secret Key (OPENMARKET_KEY)
                </h3>
                <p className="text-xs text-gray-400 font-mono">
                  Status: {secretKeyStatus.hasKey ? <span className="text-emerald-400 font-bold">Configured ({secretKeyStatus.masked})</span> : <span className="text-amber-400 font-bold">Not Configured (Running in Simulation Mode)</span>}
                </p>
                <form onSubmit={handleSaveSecretKey} className="flex gap-2">
                  <input
                    type="password"
                    placeholder="Paste your OPENMARKET_KEY here..."
                    value={openmarketSecretInput}
                    onChange={e => setOpenmarketSecretInput(e.target.value)}
                    className="flex-1 bg-[#111622] border border-gray-800 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-mono font-bold text-xs rounded-xl transition-all"
                  >
                    Save Key
                  </button>
                </form>
              </div>

              {/* 2. Webhook Configuration & Templates */}
              <div className="bg-[#0B0F17] p-5 rounded-2xl border border-gray-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-mono font-bold text-gray-200 uppercase tracking-wider flex items-center gap-2">
                    <Send className="w-4 h-4 text-amber-400" /> Discord & Telegram Webhook Broadcaster
                  </h3>
                  <button
                    onClick={testWebhook}
                    className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> Test Dispatch
                  </button>
                </div>

                <form onSubmit={saveWebhookSettings} className="space-y-4 font-mono text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-gray-400 block mb-1">Discord Webhook URL</label>
                      <input
                        type="url"
                        placeholder="https://discord.com/api/webhooks/..."
                        value={webhookConfig.discordUrl}
                        onChange={e => setWebhookConfig({ ...webhookConfig, discordUrl: e.target.value })}
                        className="w-full bg-[#111622] border border-gray-800 rounded-xl px-3 py-2 text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-gray-400 block mb-1">Telegram Bot Token</label>
                        <input
                          type="text"
                          placeholder="123456:ABC-..."
                          value={webhookConfig.telegramBotToken}
                          onChange={e => setWebhookConfig({ ...webhookConfig, telegramBotToken: e.target.value })}
                          className="w-full bg-[#111622] border border-gray-800 rounded-xl px-3 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-gray-400 block mb-1">Telegram Chat ID</label>
                        <input
                          type="text"
                          placeholder="-100..."
                          value={webhookConfig.telegramChatId}
                          onChange={e => setWebhookConfig({ ...webhookConfig, telegramChatId: e.target.value })}
                          className="w-full bg-[#111622] border border-gray-800 rounded-xl px-3 py-2 text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="webhookEnabledAdmin"
                      checked={webhookConfig.enabled}
                      onChange={e => setWebhookConfig({ ...webhookConfig, enabled: e.target.checked })}
                      className="w-4 h-4 accent-emerald-500 rounded"
                    />
                    <label htmlFor="webhookEnabledAdmin" className="text-gray-200 font-bold">Enable Automatic Webhook Dispatches on New Signals & AI Audits</label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    <div>
                      <label className="text-gray-400 block mb-1">Signal Message Template</label>
                      <textarea
                        rows={3}
                        value={webhookConfig.templateSignal}
                        onChange={e => setWebhookConfig({ ...webhookConfig, templateSignal: e.target.value })}
                        className="w-full bg-[#111622] border border-gray-800 rounded-xl p-3 text-white font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="text-gray-400 block mb-1">AI Audit Message Template</label>
                      <textarea
                        rows={3}
                        value={webhookConfig.templateAI}
                        onChange={e => setWebhookConfig({ ...webhookConfig, templateAI: e.target.value })}
                        className="w-full bg-[#111622] border border-gray-800 rounded-xl p-3 text-white font-mono text-[11px]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="submit"
                      className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-gray-950 font-bold rounded-xl transition-all"
                    >
                      Save Webhook Settings
                    </button>
                    {webhookSavedMsg && <span className="text-emerald-400 font-mono text-xs">{webhookSavedMsg}</span>}
                  </div>
                </form>
              </div>

              {/* 3. Signal Publisher Drawer Action */}
              <div className="bg-[#0B0F17] p-5 rounded-2xl border border-gray-800 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-mono font-bold text-white">Broadcast New SMC Trade Setup</h4>
                  <p className="text-xs text-gray-400">Publish a new high-probability trade signal to members and dispatch webhooks.</p>
                </div>
                <button
                  onClick={() => setPublishModalOpen(true)}
                  className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-mono font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                >
                  <Plus className="w-4 h-4" /> Publish Signal Now
                </button>
              </div>

              {/* 4. Live API Inspector */}
              <div className="bg-[#0B0F17] p-5 rounded-2xl border border-gray-800 space-y-3">
                <h4 className="text-sm font-mono font-bold text-white flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-emerald-400" /> Live API Response Inspector
                </h4>
                <div className="bg-[#111622] rounded-xl border border-gray-800 p-3 max-h-48 overflow-y-auto space-y-1.5 font-mono text-[11px]">
                  {apiLogs.map((log, idx) => (
                    <div key={idx} className="flex items-center justify-between border-b border-gray-800/50 pb-1">
                      <div className="flex items-center gap-2">
                        <span className="text-gray-500">{log.time}</span>
                        <span className={`px-1.5 py-0.2 rounded font-bold ${log.method === 'GET' ? 'bg-blue-500/20 text-blue-400' : 'bg-emerald-500/20 text-emerald-400'}`}>{log.method}</span>
                        <span className="text-gray-300">{log.endpoint}</span>
                      </div>
                      <span className="text-emerald-400 font-bold">{log.status} OK</span>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>
        ) : (

          /* ---------------- MEMBER USER INTERFACE MODE ---------------- */
          <>
            {/* TAB 1: LIVE CHART & SSEWA LIVE CHART TERMINAL */}
            {activeTab === 'chart' && (
              <div className="space-y-6 max-w-5xl mx-auto">
                <div className="bg-gradient-to-r from-emerald-950/50 via-[#111622] to-[#111622] p-8 rounded-3xl border border-emerald-500/40 flex flex-col items-center text-center gap-6 shadow-2xl relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
                  
                  <div className="space-y-3 relative z-10 max-w-2xl">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-xs font-mono">
                      <Globe className="w-4 h-4 animate-pulse" /> Official OpenMarket Terminal Integration
                    </div>
                    <h2 className="text-2xl md:text-3xl font-extrabold text-white font-mono tracking-tight">
                      SSEWA Live Chart Terminal
                    </h2>
                    <p className="text-sm text-gray-300 leading-relaxed font-sans">
                      Launch the official OpenMarket charting workspace in a dedicated clean window to load your granted `@king_ssewa/ssewa-smart-money-concepts-trading-sessions` indicator.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-4 w-full max-w-md relative z-10">
                    <button
                      onClick={() => window.open('https://openmarket.xyz', '_blank', 'width=1400,height=900,resizable=yes,scrollbars=yes')}
                      className="flex-1 py-4 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-gray-950 rounded-2xl text-sm font-mono font-extrabold transition-all shadow-[0_0_30px_rgba(16,185,129,0.4)] flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-5 h-5" /> Open Live OpenMarket Chart
                    </button>
                    <button
                      onClick={() => setActiveTab('analyzer')}
                      className="px-6 py-4 bg-[#0B0F17] hover:bg-gray-800 text-amber-400 border border-amber-500/40 rounded-2xl text-sm font-mono font-bold transition-all flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(245,158,11,0.2)]"
                    >
                      <Sparkles className="w-4 h-4" /> Snap & Analyze
                    </button>
                  </div>
                </div>

                {/* 3-Step Visual Guide for Subscribers */}
                <div className="bg-[#111622] p-8 rounded-3xl border border-[#1F2937] shadow-2xl space-y-6">
                  <div className="text-center space-y-1 pb-4 border-b border-gray-800">
                    <h3 className="text-lg font-mono font-extrabold text-white">How to Load Your Indicator (3-Step Guide)</h3>
                    <p className="text-xs text-gray-400">Follow these steps after launching OpenMarket to access your granted sessions indicator.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 font-mono">
                    <div className="bg-[#0B0F17] p-6 rounded-2xl border border-gray-800 space-y-3 relative">
                      <span className="absolute top-4 right-4 text-2xl font-black text-emerald-500/20">01</span>
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold border border-emerald-500/30">
                        1
                      </div>
                      <h4 className="text-sm font-bold text-white">Sign In to OpenMarket</h4>
                      <p className="text-xs text-gray-400 font-sans leading-relaxed">
                        Log in with your linked OpenMarket username or Google account to verify your active Pro license.
                      </p>
                    </div>

                    <div className="bg-[#0B0F17] p-6 rounded-2xl border border-gray-800 space-y-3 relative">
                      <span className="absolute top-4 right-4 text-2xl font-black text-emerald-500/20">02</span>
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold border border-emerald-500/30">
                        2
                      </div>
                      <h4 className="text-sm font-bold text-white">Open Indicators Library</h4>
                      <p className="text-xs text-gray-400 font-sans leading-relaxed">
                        Navigate to the charting workspace indicators menu and search for your package registry.
                      </p>
                    </div>

                    <div className="bg-[#0B0F17] p-6 rounded-2xl border border-gray-800 space-y-3 relative">
                      <span className="absolute top-4 right-4 text-2xl font-black text-emerald-500/20">03</span>
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold border border-emerald-500/30">
                        3
                      </div>
                      <h4 className="text-sm font-bold text-white">Load SSEWA SMC Sessions</h4>
                      <p className="text-xs text-gray-400 font-sans leading-relaxed">
                        Select <span className="text-emerald-400 font-semibold">@king_ssewa/ssewa-smart-money-concepts-trading-sessions</span> to instantly load killzones and order blocks.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: AI CHART ANALYZER */}
            {activeTab === 'analyzer' && (
              <div className="space-y-6 max-w-5xl mx-auto">
                <div className="text-center space-y-2 py-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30 text-xs font-mono">
                    <Sparkles className="w-3.5 h-3.5" /> Powered by Gemini 2.5 Flash & SMC Algorithm
                  </div>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">AI Smart Money Concepts Chart Audit</h2>
                  <p className="text-sm text-gray-400 max-w-xl mx-auto">
                    Upload or snap a chart screenshot from OpenMarket to instantly uncover Order Blocks, Fair Value Gaps, BOS, CHoCH, and high-probability trade setups.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-6 space-y-4">
                    <div className="bg-[#111622] p-5 rounded-2xl border border-[#1F2937] space-y-4 shadow-xl">
                      <h3 className="text-sm font-mono font-bold text-gray-200 uppercase tracking-wider flex items-center gap-2">
                        <Upload className="w-4 h-4 text-emerald-400" /> Chart Upload & Parameters
                      </h3>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs text-gray-400 font-mono mb-1 block">Trading Pair</label>
                          <select
                            value={aiPair}
                            onChange={(e) => setAiPair(e.target.value)}
                            className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                          >
                            <option value="XAU/USD">XAU/USD (Gold)</option>
                            <option value="EUR/USD">EUR/USD</option>
                            <option value="GBP/JPY">GBP/JPY</option>
                            <option value="CHF/JPY">CHF/JPY</option>
                            <option value="BTC/USD">BTC/USD</option>
                            <option value="NASDAQ">NAS100</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-xs text-gray-400 font-mono mb-1 block">Timeframe</label>
                          <select
                            value={aiTimeframe}
                            onChange={(e) => setAiTimeframe(e.target.value)}
                            className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                          >
                            <option value="5M">5M (Execution)</option>
                            <option value="15M">15M (Intraday)</option>
                            <option value="1H">1H (Structure)</option>
                            <option value="4H">4H (Key Level)</option>
                            <option value="DAILY">Daily (Bias)</option>
                          </select>
                        </div>
                      </div>

                      <div className="border-2 border-dashed border-gray-800 hover:border-emerald-500/50 rounded-2xl p-6 text-center transition-all bg-[#0B0F17] relative">
                        {selectedImage ? (
                          <div className="space-y-3">
                            <img src={selectedImage} alt="Chart preview" className="max-h-52 mx-auto rounded-lg object-contain border border-gray-800 shadow-md" />
                            <button
                              onClick={() => setSelectedImage(null)}
                              className="text-xs text-red-400 hover:text-red-300 font-mono underline"
                            >
                              Remove / Choose Another Image
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-3 py-4">
                            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/20">
                              <Upload className="w-6 h-6" />
                            </div>
                            <div>
                              <p className="text-sm font-medium text-gray-200">Drag & drop OpenMarket chart screenshot</p>
                              <p className="text-xs text-gray-500 mt-1">Supports PNG, JPG, WEBP up to 10MB</p>
                            </div>
                            <label className="inline-block px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-mono font-bold text-white cursor-pointer transition-all">
                              Browse Files
                              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                            </label>
                          </div>
                        )}
                      </div>

                      <button
                        onClick={runAiAnalysis}
                        disabled={!selectedImage || isAnalyzing}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-gray-950 font-mono font-bold text-sm transition-all shadow-[0_0_20px_rgba(16,185,129,0.3)] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        {isAnalyzing ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" /> Analyzing Market Structure & Order Blocks...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" /> Run Gemini SMC Chart Audit
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-6 space-y-4">
                    <div className="bg-[#111622] p-5 rounded-2xl border border-[#1F2937] shadow-xl h-full flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between pb-4 border-b border-gray-800">
                          <h3 className="text-sm font-mono font-bold text-gray-200 uppercase tracking-wider flex items-center gap-2">
                            <Cpu className="w-4 h-4 text-amber-400" /> Institutional Trade Setup
                          </h3>
                          {aiResult && (
                            <span className={`px-2.5 py-1 rounded-lg text-xs font-mono font-extrabold ${aiResult.bias === 'BULLISH' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                              {aiResult.bias} ({aiResult.confidence}%)
                            </span>
                          )}
                        </div>

                        {aiResult ? (
                          <div className="space-y-4 mt-4 font-mono text-xs">
                            <div className="bg-[#0B0F17] p-3 rounded-xl border border-gray-800 space-y-1">
                              <span className="text-gray-500 uppercase tracking-wider text-[10px]">Market Structure</span>
                              <p className="text-gray-200 font-semibold">{aiResult.marketStructure}</p>
                            </div>

                            {aiResult.tradePlan && (
                              <div className="grid grid-cols-2 gap-2">
                                <div className="bg-[#0B0F17] p-2.5 rounded-xl border border-gray-800">
                                  <span className="text-gray-500 text-[10px] block">Entry Price</span>
                                  <span className="text-white font-bold text-sm">{aiResult.tradePlan.entry}</span>
                                </div>
                                <div className="bg-[#0B0F17] p-2.5 rounded-xl border border-gray-800">
                                  <span className="text-gray-500 text-[10px] block">Stop Loss (SL)</span>
                                  <span className="text-red-400 font-bold text-sm">{aiResult.tradePlan.stopLoss}</span>
                                </div>
                                <div className="bg-[#0B0F17] p-2.5 rounded-xl border border-gray-800">
                                  <span className="text-gray-500 text-[10px] block">Take Profit (TP1)</span>
                                  <span className="text-emerald-400 font-bold text-sm">{aiResult.tradePlan.takeProfit1}</span>
                                </div>
                                <div className="bg-[#0B0F17] p-2.5 rounded-xl border border-gray-800">
                                  <span className="text-gray-500 text-[10px] block">Risk-Reward (RR)</span>
                                  <span className="text-amber-400 font-bold text-sm">{aiResult.tradePlan.riskReward}</span>
                                </div>
                              </div>
                            )}

                            <div className="bg-[#0B0F17] p-3 rounded-xl border border-gray-800 space-y-1">
                              <span className="text-gray-500 uppercase tracking-wider text-[10px]">Session Confluence</span>
                              <p className="text-gray-300">{aiResult.sessionConfluence}</p>
                            </div>

                            <div className="bg-[#0B0F17] p-3 rounded-xl border border-gray-800 space-y-1">
                              <span className="text-gray-500 uppercase tracking-wider text-[10px]">Institutional Summary</span>
                              <p className="text-gray-300 leading-relaxed font-sans">{aiResult.summary}</p>
                            </div>
                          </div>
                        ) : (
                          <div className="py-20 text-center space-y-3">
                            <div className="w-12 h-12 rounded-full bg-gray-800/80 text-gray-500 flex items-center justify-center mx-auto">
                              <Bot className="w-6 h-6" />
                            </div>
                            <p className="text-sm text-gray-400">Upload a chart and run audit to view structured SMC trade plan.</p>
                          </div>
                        )}
                      </div>

                      {aiResult && (
                        <div className="pt-4 mt-4 border-t border-gray-800 flex gap-2">
                          <button
                            onClick={() => {
                              setNewSignalForm({
                                pair: aiPair,
                                timeframe: aiTimeframe,
                                category: aiPair.includes('USD') && !aiPair.includes('BTC') ? 'Forex' : aiPair.includes('XAU') ? 'Gold/Metals' : 'Crypto',
                                bias: aiResult.bias,
                                confidence: aiResult.confidence,
                                entry: aiResult.tradePlan?.entry || 'Market',
                                stopLoss: aiResult.tradePlan?.stopLoss || '0.00',
                                takeProfit1: aiResult.tradePlan?.takeProfit1 || '0.00',
                                takeProfit2: aiResult.tradePlan?.takeProfit2 || '0.00',
                                riskReward: aiResult.tradePlan?.riskReward || '1:3',
                                marketStructure: aiResult.marketStructure,
                                sessionConfluence: aiResult.sessionConfluence,
                                summary: aiResult.summary
                              });
                              setPublishModalOpen(true);
                            }}
                            className="flex-1 py-2.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-xl text-xs font-mono font-bold transition-all flex items-center justify-center gap-2"
                          >
                            <Send className="w-3.5 h-3.5" /> Publish Setup to Signals Feed & Webhooks
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: SIGNALS FEED */}
            {activeTab === 'signals' && (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-extrabold text-white font-mono flex items-center gap-2">
                      Live SMC Trade Signals Feed
                      <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-500/30">Real-Time</span>
                    </h2>
                    <p className="text-xs text-gray-400">Institutional order block and liquidity setups dispatched directly to members.</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {['All', 'Gold/Metals', 'Forex', 'Crypto'].map(cat => (
                      <button
                        key={cat}
                        onClick={() => setSignalFilter(cat)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all ${signalFilter === cat ? 'bg-emerald-500 text-gray-950 font-bold shadow-[0_0_12px_rgba(16,185,129,0.3)]' : 'bg-[#111622] text-gray-400 border border-gray-800 hover:text-white'}`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {signals
                    .filter(s => signalFilter === 'All' || s.category === signalFilter)
                    .map(sig => (
                      <div key={sig.id} className="bg-[#111622] p-5 rounded-2xl border border-[#1F2937] hover:border-emerald-500/40 transition-all space-y-4 shadow-xl relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-bl-full pointer-events-none" />

                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-base font-extrabold font-mono text-white">{sig.pair}</span>
                            <span className="px-2 py-0.5 rounded bg-gray-800 text-gray-300 text-[10px] font-mono">{sig.timeframe}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold ${sig.bias === 'BULLISH' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                              {sig.bias} ({sig.confidence}%)
                            </span>
                            {sig.status === 'WIN' && (
                              <span className="px-2 py-0.5 rounded bg-emerald-500 text-gray-950 text-[10px] font-mono font-bold">
                                {sig.pipsResult || 'WIN'}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-2 font-mono text-xs bg-[#0B0F17] p-3 rounded-xl border border-gray-800">
                          <div>
                            <span className="text-gray-500 text-[10px] block">ENTRY</span>
                            <span className="text-white font-bold">{sig.entry}</span>
                          </div>
                          <div>
                            <span className="text-gray-500 text-[10px] block">SL</span>
                            <span className="text-red-400 font-bold">{sig.stopLoss}</span>
                          </div>
                          <div>
                            <span className="text-gray-500 text-[10px] block">TP1</span>
                            <span className="text-emerald-400 font-bold">{sig.takeProfit1}</span>
                          </div>
                          <div>
                            <span className="text-gray-500 text-[10px] block">R:R</span>
                            <span className="text-amber-400 font-bold">{sig.riskReward}</span>
                          </div>
                        </div>

                        <div className="space-y-1 font-mono text-xs">
                          <p className="text-gray-300 font-medium">⚡ {sig.marketStructure}</p>
                          <p className="text-gray-400">🕒 {sig.sessionConfluence}</p>
                          <p className="text-gray-300 text-sm font-sans pt-1 leading-relaxed">{sig.summary}</p>
                        </div>

                        <div className="pt-3 border-t border-gray-800 flex items-center justify-between text-xs">
                          <span className="text-gray-500 font-mono">{new Date(sig.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          <button
                            onClick={() => setActiveTab('chart')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-mono font-bold transition-all flex items-center gap-1.5"
                          >
                            <Globe className="w-3.5 h-3.5" /> View on OpenMarket Chart
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* TAB 4: PERFORMANCE & BACKTESTING */}
            {activeTab === 'performance' && (
              <div className="space-y-6">
                <div className="text-center space-y-2 py-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-xs font-mono">
                    <BarChart3 className="w-3.5 h-3.5" /> Verified Institutional Backtest Audit
                  </div>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">Performance Analytics & Backtesting Logs</h2>
                  <p className="text-sm text-gray-400 max-w-xl mx-auto">
                    Comprehensive historical win rates, total pips gained, and monthly profitability metrics for @king_ssewa SMC sessions.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="bg-[#111622] p-5 rounded-2xl border border-[#1F2937] shadow-xl space-y-2">
                    <span className="text-xs text-gray-400 font-mono">Historical Win Rate</span>
                    <div className="flex items-baseline justify-between">
                      <span className="text-3xl font-extrabold text-emerald-400 font-mono">81.4%</span>
                      <span className="text-xs text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded font-mono">+4.2% this mo</span>
                    </div>
                    <div className="w-full bg-gray-800 h-2 rounded-full overflow-hidden">
                      <div className="bg-emerald-500 h-full rounded-full" style={{ width: '81.4%' }} />
                    </div>
                  </div>

                  <div className="bg-[#111622] p-5 rounded-2xl border border-[#1F2937] shadow-xl space-y-2">
                    <span className="text-xs text-gray-400 font-mono">Total Pips Gained</span>
                    <div className="flex items-baseline justify-between">
                      <span className="text-3xl font-extrabold text-white font-mono">+3,420</span>
                      <span className="text-xs text-amber-400 font-mono">Avg 1:3.8 RR</span>
                    </div>
                    <p className="text-[11px] text-gray-400 font-mono">Across 142 documented setups</p>
                  </div>

                  <div className="bg-[#111622] p-5 rounded-2xl border border-[#1F2937] shadow-xl space-y-2">
                    <span className="text-xs text-gray-400 font-mono">Monthly Profitability</span>
                    <div className="flex items-baseline justify-between">
                      <span className="text-3xl font-extrabold text-emerald-400 font-mono">+34.8%</span>
                      <span className="text-xs text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded font-mono">Consistent</span>
                    </div>
                    <p className="text-[11px] text-gray-400 font-mono">Max drawdown limited to 4.5%</p>
                  </div>

                  <div className="bg-[#111622] p-5 rounded-2xl border border-[#1F2937] shadow-xl space-y-2">
                    <span className="text-xs text-gray-400 font-mono">Killzone Confluence</span>
                    <div className="flex items-baseline justify-between">
                      <span className="text-3xl font-extrabold text-amber-400 font-mono">92.1%</span>
                      <span className="text-xs text-gray-400 font-mono">London/NY</span>
                    </div>
                    <p className="text-[11px] text-gray-400 font-mono">Highest accuracy windows</p>
                  </div>
                </div>

                <div className="bg-[#111622] rounded-2xl border border-[#1F2937] overflow-hidden shadow-xl">
                  <div className="p-4 border-b border-gray-800 flex items-center justify-between">
                    <h3 className="text-sm font-mono font-bold text-gray-200 uppercase tracking-wider flex items-center gap-2">
                      <FileText className="w-4 h-4 text-emerald-400" /> Recent Backtest Execution Ledger
                    </h3>
                    <span className="text-xs text-gray-400 font-mono">Synced with OpenMarket Data Registry</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="bg-[#0B0F17] text-gray-400 border-b border-gray-800">
                        <tr>
                          <th className="p-3">Date</th>
                          <th className="p-3">Pair</th>
                          <th className="p-3">SMC Strategy</th>
                          <th className="p-3">Risk:Reward</th>
                          <th className="p-3">Result</th>
                          <th className="p-3 text-right">Pips Gained</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-800/60 text-gray-300">
                        {backtestLogs.map(log => (
                          <tr key={log.id} className="hover:bg-gray-800/30 transition-all">
                            <td className="p-3 text-gray-400">{log.date}</td>
                            <td className="p-3 font-bold text-white">{log.pair}</td>
                            <td className="p-3">{log.strategy}</td>
                            <td className="p-3 text-amber-400">{log.rr}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${log.result === 'WIN' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                                {log.result}
                              </span>
                            </td>
                            <td className={`p-3 text-right font-bold ${log.result === 'WIN' ? 'text-emerald-400' : 'text-red-400'}`}>
                              {log.pips}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: PLANS & SUBSCRIPTION */}
            {activeTab === 'plans' && (
              <div className="space-y-6 max-w-4xl mx-auto">
                <div className="text-center space-y-2 py-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-xs font-mono">
                    <Coins className="w-3.5 h-3.5" /> Instant OpenMarket Indicator License
                  </div>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">Unlock SSEWA SMC Pro Access</h2>
                  <p className="text-sm text-gray-400 max-w-xl mx-auto">
                    Get automated real-time access to `@king_ssewa/ssewa-smart-money-concepts-trading-sessions` on OpenMarket instantly upon checkout.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-[#111622] p-6 rounded-2xl border border-[#1F2937] hover:border-emerald-500/50 transition-all space-y-6 shadow-xl flex flex-col justify-between">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono text-emerald-400 uppercase tracking-widest bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/30">Monthly Pro</span>
                        <span className="text-2xl font-extrabold font-mono text-white">$29 <span className="text-xs text-gray-400 font-normal">/ mo</span></span>
                      </div>
                      <p className="text-xs text-gray-400 font-mono">UGX 110,000 / month via Mobile Money / Cards</p>

                      <ul className="space-y-2.5 text-xs text-gray-300 font-mono">
                        <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> OpenMarket Indicator Access</li>
                        <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Unlimited Gemini AI Chart Scans</li>
                        <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Live SMC Trade Signals Feed</li>
                        <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Discord & Telegram Webhooks</li>
                      </ul>
                    </div>

                    <button
                      onClick={() => setCheckoutModal({ open: true, plan: 'Monthly Pro', price: '$29 / UGX 110k', duration: 30 })}
                      className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-mono font-bold text-sm transition-all shadow-[0_0_20px_rgba(16,185,129,0.3)] flex items-center justify-center gap-2"
                    >
                      <Zap className="w-4 h-4" /> Claim Monthly Access
                    </button>
                  </div>

                  <div className="bg-gradient-to-br from-[#111622] to-[#161D2E] p-6 rounded-2xl border-2 border-emerald-500/50 transition-all space-y-6 shadow-2xl relative flex flex-col justify-between">
                    <span className="absolute -top-3 right-6 bg-emerald-500 text-gray-950 text-[10px] font-mono font-extrabold px-3 py-1 rounded-full shadow-lg">
                      BEST VALUE (SAVE 15%)
                    </span>

                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono text-amber-400 uppercase tracking-widest bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/30">Quarterly VIP</span>
                        <span className="text-2xl font-extrabold font-mono text-white">$75 <span className="text-xs text-gray-400 font-normal">/ qtr</span></span>
                      </div>
                      <p className="text-xs text-gray-400 font-mono">UGX 280,000 / 3 months via Mobile Money / Cards</p>

                      <ul className="space-y-2.5 text-xs text-gray-300 font-mono">
                        <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Priority OpenMarket Indicator Access</li>
                        <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Unlimited Priority Gemini AI Audits</li>
                        <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> VIP Discord & Telegram Alert Channel</li>
                        <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> 1-on-1 SMC Mentorship Webinars</li>
                      </ul>
                    </div>

                    <button
                      onClick={() => setCheckoutModal({ open: true, plan: 'Quarterly VIP', price: '$75 / UGX 280k', duration: 90 })}
                      className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-gray-950 font-mono font-bold text-sm transition-all shadow-[0_0_20px_rgba(16,185,129,0.4)] flex items-center justify-center gap-2"
                    >
                      <Zap className="w-4 h-4" /> Claim Quarterly VIP Access
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 6: ACCOUNT & PROFILE */}
            {activeTab === 'account' && (
              <div className="space-y-6 max-w-4xl mx-auto">
                <div className="text-center space-y-2 py-2">
                  <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">Member Account & OpenMarket Integration</h2>
                  <p className="text-sm text-gray-400">Manage your Firebase Google account, OpenMarket username, and live indicator license status.</p>
                </div>

                <div className="bg-[#111622] p-6 rounded-2xl border border-[#1F2937] shadow-xl space-y-6">
                  <h3 className="text-sm font-mono font-bold text-gray-200 uppercase tracking-wider flex items-center gap-2">
                    <User className="w-4 h-4 text-emerald-400" /> OpenMarket Profile & License Status
                  </h3>

                  {isLoggedIn ? (
                    <div className="space-y-4">
                      <div className="bg-[#0B0F17] p-4 rounded-xl border border-gray-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <span className="text-xs text-gray-400 font-mono">Linked OpenMarket Username</span>
                          <p className="text-lg font-mono font-extrabold text-white">@{openmarketUsername}</p>
                          {firebaseUser && (
                            <p className="text-xs text-gray-500 font-mono">Firebase Auth: {firebaseUser.email}</p>
                          )}
                          <div className="flex items-center gap-2 pt-1">
                            <span className={`px-2 py-0.5 rounded text-xs font-mono font-bold ${subStatus.active ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                              {subStatus.active ? 'ACTIVE LICENSE' : 'INACTIVE / EXPIRED'}
                            </span>
                            {subStatus.until && (
                              <span className="text-xs text-gray-400 font-mono">Expires: {new Date(subStatus.until).toLocaleDateString()}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => checkAccess(openmarketUsername)}
                            className="px-3 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-mono text-white transition-all flex items-center gap-1.5"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${checkingSub ? 'animate-spin' : ''}`} /> Refresh Status
                          </button>
                          <button
                            onClick={handleLogout}
                            className="px-3 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 text-xs font-mono font-bold transition-all"
                          >
                            Sign Out
                          </button>
                        </div>
                      </div>

                      {subStatus.active && (
                        <div className="flex justify-end">
                          <button
                            onClick={handleRevoke}
                            className="px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 text-xs font-mono font-bold transition-all"
                          >
                            Cancel / Revoke Indicator Access
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Google Sign In */}
                      <button
                        onClick={handleGoogleLogin}
                        className="w-full py-3 rounded-xl bg-white hover:bg-gray-100 text-gray-900 font-bold font-mono text-xs transition-all flex items-center justify-center gap-2 shadow-lg"
                      >
                        <LogIn className="w-4 h-4 text-emerald-600" /> Sign In with Google (Firebase Auth)
                      </button>

                      <div className="relative flex py-2 items-center">
                        <div className="flex-grow border-t border-gray-800"></div>
                        <span className="flex-shrink mx-4 text-gray-500 text-xs font-mono">OR LINK USERNAME</span>
                        <div className="flex-grow border-t border-gray-800"></div>
                      </div>

                      <form onSubmit={handleLogin} className="space-y-4">
                        <div className="space-y-2">
                          <label className="text-xs text-gray-400 font-mono block">Enter Your OpenMarket Username</label>
                          <div className="flex gap-2">
                            <div className="relative flex-1">
                              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-500 font-mono">@</span>
                              <input
                                type="text"
                                required
                                placeholder="e.g. king_ssewa_fan"
                                value={openmarketUsername}
                                onChange={(e) => setOpenmarketUsername(e.target.value)}
                                className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl pl-8 pr-3 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                              />
                            </div>
                            <button
                              type="submit"
                              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-mono font-bold text-xs transition-all shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                            >
                              Link Account
                            </button>
                          </div>
                          <div className="flex items-center justify-between pt-2">
                            <p className="text-xs text-gray-500 font-mono">Don't have an OpenMarket account yet?</p>
                            <button
                              type="button"
                              onClick={handleGenerateClaimLink}
                              className="text-xs text-emerald-400 hover:text-emerald-300 font-mono underline"
                            >
                              Generate Personal Claim Link
                            </button>
                          </div>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

      </main>

      {/* MOBILE BOTTOM NAVIGATION BAR (MEMBER TABS) */}
      {interfaceMode === 'user' && (
        <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#111622]/95 backdrop-blur-md border-t border-[#1F2937] px-2 py-2">
          <div className="max-w-md mx-auto flex items-center justify-around">
            
            <button
              onClick={() => setActiveTab('chart')}
              className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${activeTab === 'chart' ? 'text-emerald-400 bg-emerald-500/10' : 'text-gray-400 hover:text-gray-200'}`}
            >
              <Layers className="w-5 h-5" />
              <span className="text-[10px] font-mono font-semibold">Chart</span>
            </button>

            <button
              onClick={() => setActiveTab('analyzer')}
              className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all relative ${activeTab === 'analyzer' ? 'text-amber-400 bg-amber-500/10' : 'text-gray-400 hover:text-gray-200'}`}
            >
              <span className="absolute -top-1.5 -right-1 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
              </span>
              <Sparkles className="w-5 h-5" />
              <span className="text-[10px] font-mono font-semibold">AI Analyzer</span>
            </button>

            <button
              onClick={() => setActiveTab('signals')}
              className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${activeTab === 'signals' ? 'text-emerald-400 bg-emerald-500/10' : 'text-gray-400 hover:text-gray-200'}`}
            >
              <Bell className="w-5 h-5" />
              <span className="text-[10px] font-mono font-semibold">Signals</span>
            </button>

            <button
              onClick={() => setActiveTab('performance')}
              className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${activeTab === 'performance' ? 'text-emerald-400 bg-emerald-500/10' : 'text-gray-400 hover:text-gray-200'}`}
            >
              <BarChart3 className="w-5 h-5" />
              <span className="text-[10px] font-mono font-semibold">Analytics</span>
            </button>

            <button
              onClick={() => setActiveTab('plans')}
              className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${activeTab === 'plans' ? 'text-emerald-400 bg-emerald-500/10' : 'text-gray-400 hover:text-gray-200'}`}
            >
              <Coins className="w-5 h-5" />
              <span className="text-[10px] font-mono font-semibold">Plans</span>
            </button>

            <button
              onClick={() => setActiveTab('account')}
              className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${activeTab === 'account' ? 'text-emerald-400 bg-emerald-500/10' : 'text-gray-400 hover:text-gray-200'}`}
            >
              <User className="w-5 h-5" />
              <span className="text-[10px] font-mono font-semibold">Account</span>
            </button>

          </div>
        </nav>
      )}

      {/* CHECKOUT MODAL */}
      {checkoutModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111622] border border-[#1F2937] w-full max-w-md rounded-2xl p-6 space-y-6 shadow-2xl relative">
            <button
              onClick={() => setCheckoutModal(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center space-y-1">
              <span className="text-xs font-mono text-emerald-400 uppercase tracking-wider bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                {checkoutModal.plan} ({checkoutModal.price})
              </span>
              <h3 className="text-xl font-extrabold text-white">Instant OpenMarket License Activation</h3>
              <p className="text-xs text-gray-400">Enter your OpenMarket username to activate indicator access instantly.</p>
            </div>

            {paymentSuccess ? (
              <div className="py-8 text-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/40">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h4 className="text-lg font-bold text-white">Payment Successful & Access Granted!</h4>
                <p className="text-xs text-emerald-400 font-mono">OpenMarket registry updated successfully via API.</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs text-gray-400 font-mono block">OpenMarket Username</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-500 font-mono">@</span>
                    <input
                      type="text"
                      placeholder="e.g. king_ssewa_trader"
                      value={checkoutUsernameInput}
                      onChange={e => setCheckoutUsernameInput(e.target.value)}
                      className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl pl-8 pr-3 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-mono block">Select Payment Gateway</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleGrantSubscription(checkoutModal.plan, checkoutModal.duration)}
                      disabled={paymentProcessing}
                      className="p-3 rounded-xl bg-[#0B0F17] border border-emerald-500/40 hover:border-emerald-500 text-left transition-all group"
                    >
                      <span className="text-xs font-bold text-white block group-hover:text-emerald-400">Flutterwave</span>
                      <span className="text-[10px] text-gray-400">Mobile Money / Cards</span>
                    </button>
                    <button
                      onClick={() => handleGrantSubscription(checkoutModal.plan, checkoutModal.duration)}
                      disabled={paymentProcessing}
                      className="p-3 rounded-xl bg-[#0B0F17] border border-gray-800 hover:border-emerald-500 text-left transition-all group"
                    >
                      <span className="text-xs font-bold text-white block group-hover:text-emerald-400">Stripe Checkout</span>
                      <span className="text-[10px] text-gray-400">USD Card / Crypto</span>
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => handleGrantSubscription(checkoutModal.plan, checkoutModal.duration)}
                  disabled={paymentProcessing}
                  className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-mono font-bold text-sm transition-all shadow-[0_0_20px_rgba(16,185,129,0.3)] flex items-center justify-center gap-2"
                >
                  {paymentProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" /> Processing Payment & Granting Access...
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4" /> Simulate Secure Payment & Grant Access
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PUBLISH SIGNAL MODAL */}
      {publishModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111622] border border-[#1F2937] w-full max-w-lg rounded-2xl p-6 space-y-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setPublishModalOpen(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-extrabold text-white font-mono flex items-center gap-2">
              <Send className="w-5 h-5 text-emerald-400" /> Publish SMC Signal & Push Webhooks
            </h3>

            <form onSubmit={handlePublishSignal} className="space-y-4 font-mono text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-400 block mb-1">Pair</label>
                  <input
                    type="text"
                    value={newSignalForm.pair}
                    onChange={e => setNewSignalForm({ ...newSignalForm, pair: e.target.value })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-gray-400 block mb-1">Timeframe</label>
                  <input
                    type="text"
                    value={newSignalForm.timeframe}
                    onChange={e => setNewSignalForm({ ...newSignalForm, timeframe: e.target.value })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-gray-400 block mb-1">Category</label>
                  <select
                    value={newSignalForm.category}
                    onChange={e => setNewSignalForm({ ...newSignalForm, category: e.target.value })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="Gold/Metals">Gold/Metals</option>
                    <option value="Forex">Forex</option>
                    <option value="Crypto">Crypto</option>
                  </select>
                </div>
                <div>
                  <label className="text-gray-400 block mb-1">Bias</label>
                  <select
                    value={newSignalForm.bias}
                    onChange={e => setNewSignalForm({ ...newSignalForm, bias: e.target.value as any })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="BULLISH">BULLISH</option>
                    <option value="BEARISH">BEARISH</option>
                  </select>
                </div>
                <div>
                  <label className="text-gray-400 block mb-1">Confidence (%)</label>
                  <input
                    type="number"
                    value={newSignalForm.confidence}
                    onChange={e => setNewSignalForm({ ...newSignalForm, confidence: Number(e.target.value) })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="text-gray-400 block mb-1">Entry</label>
                  <input
                    type="text"
                    value={newSignalForm.entry}
                    onChange={e => setNewSignalForm({ ...newSignalForm, entry: e.target.value })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-2 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-gray-400 block mb-1">Stop Loss</label>
                  <input
                    type="text"
                    value={newSignalForm.stopLoss}
                    onChange={e => setNewSignalForm({ ...newSignalForm, stopLoss: e.target.value })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-2 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-gray-400 block mb-1">TP1</label>
                  <input
                    type="text"
                    value={newSignalForm.takeProfit1}
                    onChange={e => setNewSignalForm({ ...newSignalForm, takeProfit1: e.target.value })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-2 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-gray-400 block mb-1">Risk:Reward</label>
                  <input
                    type="text"
                    value={newSignalForm.riskReward}
                    onChange={e => setNewSignalForm({ ...newSignalForm, riskReward: e.target.value })}
                    className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-2 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-gray-400 block mb-1">Market Structure</label>
                <input
                  type="text"
                  value={newSignalForm.marketStructure}
                  onChange={e => setNewSignalForm({ ...newSignalForm, marketStructure: e.target.value })}
                  className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="text-gray-400 block mb-1">Session Confluence</label>
                <input
                  type="text"
                  value={newSignalForm.sessionConfluence}
                  onChange={e => setNewSignalForm({ ...newSignalForm, sessionConfluence: e.target.value })}
                  className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="text-gray-400 block mb-1">Summary / Institutional Breakdown</label>
                <textarea
                  rows={3}
                  value={newSignalForm.summary}
                  onChange={e => setNewSignalForm({ ...newSignalForm, summary: e.target.value })}
                  className="w-full bg-[#0B0F17] border border-gray-800 rounded-xl p-3 text-white font-sans text-xs"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-bold rounded-xl transition-all shadow-[0_0_15px_rgba(16,185,129,0.3)] flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" /> Publish & Dispatch to Discord / Telegram
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CLAIM LINK MODAL */}
      {claimModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111622] border border-[#1F2937] w-full max-w-md rounded-2xl p-6 space-y-6 shadow-2xl relative text-center">
            <button
              onClick={() => setClaimModalOpen(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/40">
              <Key className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-bold text-white">Your Personal OpenMarket Claim Link</h3>
              <p className="text-xs text-gray-400">Use this link to claim your indicator access directly on OpenMarket.</p>
            </div>

            <div className="bg-[#0B0F17] p-3 rounded-xl border border-gray-800 font-mono text-xs break-all text-emerald-400 select-all">
              {claimLinkResult}
            </div>

            <button
              onClick={() => {
                navigator.clipboard.writeText(claimLinkResult);
                alert('Claim link copied to clipboard!');
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-mono font-bold text-xs transition-all flex items-center justify-center gap-1.5"
            >
              <Copy className="w-4 h-4" /> Copy Claim Link
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
