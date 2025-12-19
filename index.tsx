import React, { useState, useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import { GoogleGenAI } from "@google/genai";

// --- Types ---
type ViewMode = 'dashboard' | 'signals' | 'positions' | 'history' | 'performance' | 'settings' | 'logs' | 'code';
type BotMode = 'screener' | 'bot';
type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  delta?: number; // Estimated Order Flow Delta
}

interface Signal {
  id: string;
  time: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  stopLoss: number;
  target: number;
  rr: number;
  confidence: number;
  fvg: boolean;
  status: 'PENDING' | 'EXECUTED' | 'DISMISSED';
}

interface Position {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  currentPrice: number;
  size: number;
  stopLoss: number;
  target: number;
  entryTime: string;
}

interface TradeHistory {
  id: string;
  date: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entry: number;
  exit: number;
  pnl: number;
  pnlPercent: number;
  duration: string;
  aiRating: number;
}

interface LogEntry {
    id: string;
    timestamp: string;
    level: 'INFO' | 'WARN' | 'ERROR';
    message: string;
}

interface LiquidityLevel {
    price: number;
    type: 'EQH' | 'EQL' | 'PSYCH' | 'SWEEP_HIGH' | 'SWEEP_LOW';
    startIndex: number;
    endIndex?: number;
    strength: number; // 1-5
}

interface FVG {
    id: string;
    type: 'BULLISH' | 'BEARISH';
    top: number;
    bottom: number;
    startIdx: number;
    endIdx?: number;
    score: number; // 1-10
    mitigated: boolean;
    stopLoss: number; // 1.5 ATR buffer
}

interface VolumeNode {
    price: number;
    volume: number;
    buyVol: number;
    sellVol: number;
}

// --- Icons ---
const Icons = {
    Play: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>,
    Pause: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>,
    Stop: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>,
    Settings: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>,
    Activity: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>,
    Zap: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>,
    Target: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg>,
    AlertTriangle: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>,
    Code: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>,
    Layers: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>,
    Help: () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
};

// --- Mock Data Generators ---
const generateSignals = (count: number): Signal[] => {
    return Array.from({length: count}).map((_, i) => ({
        id: `SIG-${1000+i}`,
        time: new Date(Date.now() - i * 1000 * 60 * 15).toLocaleTimeString(),
        symbol: 'BTCUSDT',
        direction: Math.random() > 0.5 ? 'LONG' : 'SHORT',
        entry: 96000 + Math.random() * 1000,
        stopLoss: 95500 + Math.random() * 1000,
        target: 97500 + Math.random() * 1000,
        rr: 2.1,
        confidence: 70 + Math.floor(Math.random() * 25),
        fvg: Math.random() > 0.3,
        status: i === 0 ? 'PENDING' : 'DISMISSED'
    }));
};

const generatePositions = (): Position[] => [
    { id: 'POS-1', symbol: 'BTCUSDT', direction: 'LONG', entryPrice: 96250.50, currentPrice: 96300.00, size: 0.05, stopLoss: 95900, target: 97000, entryTime: '10:42:00' }
];

const generateHistory = (): TradeHistory[] => [
    { id: 'TRD-1', date: '2023-10-24', symbol: 'BTCUSDT', direction: 'SHORT', entry: 95800, exit: 95400, pnl: 200, pnlPercent: 2.1, duration: '45m', aiRating: 8.5 },
    { id: 'TRD-2', date: '2023-10-23', symbol: 'BTCUSDT', direction: 'LONG', entry: 94200, exit: 94100, pnl: -50, pnlPercent: -0.5, duration: '12m', aiRating: 6.0 },
];

// --- Sub-Components ---

const Modal = ({ isOpen, onClose, title, children, actions }: any) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 backdrop-blur-sm">
            <div className="bg-slate-800 border border-slate-700 rounded-xl shadow-2xl max-w-lg w-full m-4">
                <div className="p-4 border-b border-slate-700 flex justify-between items-center">
                    <h3 className="font-bold text-white">{title}</h3>
                    <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
                </div>
                <div className="p-6">{children}</div>
                {actions && <div className="p-4 bg-slate-800/50 border-t border-slate-700 rounded-b-xl flex justify-end gap-3">{actions}</div>}
            </div>
        </div>
    );
};

// --- Main Application ---

const App = () => {
    // --- State ---
    const [view, setView] = useState<ViewMode>('dashboard');
    const [botMode, setBotMode] = useState<BotMode>('screener');
    const [isRunning, setIsRunning] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [showBacktest, setShowBacktest] = useState(false);
    const [showOrderFlow, setShowOrderFlow] = useState(true); // Toggle Order Flow
    const [showGuide, setShowGuide] = useState(false); // Strategy Guide Modal

    const [wsStatus, setWsStatus] = useState<ConnectionStatus>('connecting');
    const [price, setPrice] = useState(0);
    const [candles, setCandles] = useState<Candle[]>([]);
    const [liquidityLevels, setLiquidityLevels] = useState<LiquidityLevel[]>([]);
    const [fvgs, setFvgs] = useState<FVG[]>([]);
    const [volumeProfile, setVolumeProfile] = useState<VolumeNode[]>([]);
    const [logs, setLogs] = useState<LogEntry[]>([]);
    
    // Code Generator State
    const [generatedCode, setGeneratedCode] = useState<string | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);

    // Mock Data State
    const [signals, setSignals] = useState<Signal[]>(generateSignals(5));
    const [positions, setPositions] = useState<Position[]>(generatePositions());
    const [history, setHistory] = useState<TradeHistory[]>(generateHistory());

    // Config State
    const [config, setConfig] = useState({
        riskPerTrade: 2,
        maxPositions: 3,
        maxDailyLoss: 6,
        leverage: '3x',
        filterAtr: true,
        filterAdx: true,
        filterVolume: true,
        filterRanging: false,
        confidenceThreshold: 70,
        minRR: '2:1',
        requireFvg: true,
        requireSweep: true,
        requireBos: true,
        aiMode: 'API',
        aiThreshold: 7,
        telegramEnabled: false,
        scanInterval: 60,
        // Mainnet specific
        apiKey: '',
        apiSecret: '',
        rateLimitBuffer: 50, // requests
        maxRetries: 5,
    });

    const wsRef = useRef<WebSocket | null>(null);
    const retryCount = useRef(0);

    // --- Logging ---
    const addLog = (level: 'INFO' | 'WARN' | 'ERROR', message: string) => {
        setLogs(prev => [{
            id: Math.random().toString(36).substr(2,9),
            timestamp: new Date().toLocaleTimeString(),
            level,
            message
        }, ...prev.slice(0, 99)]);
    };

    // --- Advanced Logic: Order Flow & Liquidity ---
    
    // 1. Calculate Volume Profile
    const calculateVolumeProfile = (data: Candle[]) => {
        if (data.length < 20) return;
        const profile: {[price: string]: VolumeNode} = {};
        const step = 50; // Bin size for BTC

        data.forEach(c => {
            const center = Math.round(c.close / step) * step;
            if (!profile[center]) {
                profile[center] = { price: center, volume: 0, buyVol: 0, sellVol: 0 };
            }
            profile[center].volume += c.volume;
            
            // Estimate delta based on close relative to open
            const isGreen = c.close >= c.open;
            if (isGreen) profile[center].buyVol += c.volume * 0.6; // Approximation
            else profile[center].sellVol += c.volume * 0.6;
        });

        // Convert to array and sort
        const sorted = Object.values(profile).sort((a,b) => b.price - a.price);
        // Normalize for display
        const maxVol = Math.max(...sorted.map(n => n.volume));
        setVolumeProfile(sorted.map(n => ({...n, volume: (n.volume / maxVol) * 100})));
    };

    // 2. Calculate ATR (Average True Range)
    const calculateATR = (data: Candle[], period: number = 14): number[] => {
        if (data.length < period + 1) return new Array(data.length).fill(0);
        
        // Calculate TRs
        const trs: number[] = [];
        for (let i = 1; i < data.length; i++) {
            const high = data[i].high;
            const low = data[i].low;
            const prevClose = data[i-1].close;
            const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
            trs.push(tr);
        }

        const atrValues: number[] = new Array(data.length).fill(0);
        let sum = 0;
        
        // Initialize first period
        for(let i=0; i<period; i++) {
            sum += trs[i] || 0;
        }
        
        // Rolling Simple Moving Average
        for(let i=period; i<trs.length; i++) {
             sum += trs[i];
             sum -= trs[i-period];
             atrValues[i+1] = sum / period; // i+1 because trs index 0 matches candle index 1
        }
        
        return atrValues;
    };

    // 3. Detect Liquidity (Sweeps, EQH/EQL, Psych Levels)
    const detectLiquidity = (data: Candle[]) => {
        if (data.length < 5) return;
        const levels: LiquidityLevel[] = [];
        const threshold = 0.0005; // 0.05% tolerance

        // A. Swing Points
        const swingHighs: {price: number, index: number}[] = [];
        const swingLows: {price: number, index: number}[] = [];

        for(let i=2; i<data.length-2; i++) {
            const cur = data[i];
            if (cur.high > data[i-1].high && cur.high > data[i-2].high && cur.high > data[i+1].high && cur.high > data[i+2].high) {
                swingHighs.push({price: cur.high, index: i});
            }
            if (cur.low < data[i-1].low && cur.low < data[i-2].low && cur.low < data[i+1].low && cur.low < data[i+2].low) {
                swingLows.push({price: cur.low, index: i});
            }
        }

        // B. Equal Highs (EQH)
        for(let i=0; i<swingHighs.length; i++) {
            const sh = swingHighs[i];
            let isEqh = false;
            for(let j=i+1; j<swingHighs.length; j++) {
                const other = swingHighs[j];
                if (Math.abs(sh.price - other.price) / sh.price < threshold) isEqh = true;
            }
            if (isEqh && sh.index > data.length - 120) {
                 levels.push({ price: sh.price, type: 'EQH', startIndex: sh.index, strength: 3 });
            }
        }

        // C. Equal Lows (EQL)
        for(let i=0; i<swingLows.length; i++) {
            const sl = swingLows[i];
            let isEql = false;
            for(let j=i+1; j<swingLows.length; j++) {
                const other = swingLows[j];
                if (Math.abs(sl.price - other.price) / sl.price < threshold) isEql = true;
            }
            if (isEql && sl.index > data.length - 120) {
                 levels.push({ price: sl.price, type: 'EQL', startIndex: sl.index, strength: 3 });
            }
        }
        
        // D. Liquidity Sweeps (SFP)
        const recentCandles = data.slice(-20);
        swingHighs.forEach(sh => {
            if (sh.index < data.length - 20) {
                recentCandles.forEach((c, idx) => {
                    const realIdx = data.length - 20 + idx;
                    if (c.high > sh.price && c.close < sh.price && realIdx > sh.index) {
                         levels.push({ price: sh.price, type: 'SWEEP_HIGH', startIndex: realIdx, strength: 5 });
                    }
                });
            }
        });
        swingLows.forEach(sl => {
            if (sl.index < data.length - 20) {
                 recentCandles.forEach((c, idx) => {
                    const realIdx = data.length - 20 + idx;
                    if (c.low < sl.price && c.close > sl.price && realIdx > sl.index) {
                         levels.push({ price: sl.price, type: 'SWEEP_LOW', startIndex: realIdx, strength: 5 });
                    }
                });
            }
        });

        // E. Round Numbers (Psychological)
        const currentPrice = data[data.length-1].close;
        const lowerBound = Math.min(...data.slice(-50).map(c=>c.low));
        const upperBound = Math.max(...data.slice(-50).map(c=>c.high));
        
        for(let p = Math.floor(lowerBound/500)*500; p <= Math.ceil(upperBound/500)*500; p+=500) {
            if(p >= lowerBound && p <= upperBound) {
                levels.push({ price: p, type: 'PSYCH', startIndex: data.length-50, strength: 1});
            }
        }

        setLiquidityLevels(levels);
        return levels;
    };

    // 4. FVG Scoring & Detection with ATR Stop Loss
    const detectFVG = (data: Candle[], existingLiquidity: LiquidityLevel[]) => {
        if (data.length < 5) return;
        
        const detectedFvgs: FVG[] = [];
        const avgBodySize = data.slice(-50).reduce((acc, c) => acc + Math.abs(c.close - c.open), 0) / 50;
        const avgVolume = data.slice(-50).reduce((acc, c) => acc + c.volume, 0) / 50;
        
        // Calculate ATR series for stop loss buffer
        const atrs = calculateATR(data, 14);

        for (let i = 2; i < data.length - 1; i++) {
            const c0 = data[i-2]; 
            const c1 = data[i-1]; 
            const c2 = data[i];   

            let isBullish = c2.low > c0.high;
            let isBearish = c2.high < c0.low;

            if (isBullish || isBearish) {
                const top = isBullish ? c2.low : c0.low;
                const bottom = isBullish ? c0.high : c2.high;
                
                let mitigated = false;
                for (let j = i + 1; j < data.length; j++) {
                    if (isBullish && data[j].low < bottom) mitigated = true;
                    if (isBearish && data[j].high > top) mitigated = true;
                }

                // --- SCORING ---
                let score = 5;
                const displacementBody = Math.abs(c1.close - c1.open);
                if (displacementBody > avgBodySize * 2.5) score += 2;
                else if (displacementBody > avgBodySize * 1.5) score += 1;
                if (c1.volume > avgVolume * 1.5) score += 1;
                const hasConfluence = existingLiquidity.some(l => 
                    Math.abs(l.price - ((top + bottom) / 2)) / l.price < 0.001 
                );
                if (hasConfluence) score += 2;
                if (!mitigated && (data.length - i) < 10) score += 1;
                if (mitigated) score -= 3;
                score = Math.max(1, Math.min(10, score));

                // --- STOP LOSS CALCULATION (ATR BUFFER) ---
                const currentATR = atrs[i] || atrs[atrs.length-1];
                let stopLoss = 0;
                if (isBullish) {
                    // For Long, SL is below the swing low created before the expansion + buffer
                    // Using lowest of c0/c1 as conservative swing point
                    const swingLow = Math.min(c0.low, c1.low);
                    stopLoss = swingLow - (1.5 * currentATR);
                } else {
                    // For Short, SL is above swing high + buffer
                    const swingHigh = Math.max(c0.high, c1.high);
                    stopLoss = swingHigh + (1.5 * currentATR);
                }

                detectedFvgs.push({
                    id: `FVG-${i}`,
                    type: isBullish ? 'BULLISH' : 'BEARISH',
                    top,
                    bottom,
                    startIdx: i-1,
                    score,
                    mitigated,
                    stopLoss
                });
            }
        }
        setFvgs(detectedFvgs.filter(f => !f.mitigated || showBacktest));
    };

    // --- WebSocket Logic (Binance Futures) ---
    useEffect(() => {
        const symbol = 'btcusdt';
        const interval = '1m';
        const wsUrl = `wss://fstream.binance.com/ws/${symbol}@kline_${interval}`;
        let isMounted = true;
        let reconnectTimeout: any;

        const connectWithRetry = () => {
            if (!isMounted) return;

            setWsStatus('connecting');
            const ws = new WebSocket(wsUrl);
            wsRef.current = ws;

            ws.onopen = () => {
                if (!isMounted) return;
                setWsStatus('connected');
                retryCount.current = 0; 
                addLog('INFO', `Connected to Binance Futures Stream (${symbol.toUpperCase()})`);
            };

            ws.onmessage = (evt) => {
                if (!isMounted) return;
                try {
                    const msg = JSON.parse(evt.data);
                    if (msg.e === 'kline') {
                        const k = msg.k;
                        const newPrice = parseFloat(k.c);
                        setPrice(newPrice);
                        
                        const candle: Candle = {
                            time: k.t,
                            open: parseFloat(k.o),
                            high: parseFloat(k.h),
                            low: parseFloat(k.l),
                            close: parseFloat(k.c),
                            volume: parseFloat(k.v),
                            delta: parseFloat(k.v) * (parseFloat(k.c) >= parseFloat(k.o) ? 1 : -1) // Rough delta estimate
                        };

                        setCandles(prev => {
                            let newCandles;
                            const last = prev[prev.length - 1];
                            if (!last || candle.time > last.time) {
                                newCandles = [...prev.slice(-149), candle];
                            } else {
                                const updated = [...prev];
                                updated[updated.length - 1] = candle;
                                newCandles = updated;
                            }
                            
                            // Detect liquidity on update (throttled)
                            if (Math.random() > 0.8) {
                                const liq = detectLiquidity(newCandles);
                                if(liq) detectFVG(newCandles, liq);
                                calculateVolumeProfile(newCandles);
                            }
                            return newCandles;
                        });
                    }
                } catch (e) {
                    console.error(e);
                }
            };

            ws.onclose = () => {
                if (!isMounted) return;
                setWsStatus('disconnected');
                
                const delay = Math.min(1000 * Math.pow(2, retryCount.current), 30000);
                retryCount.current += 1;
                
                addLog('WARN', `Connection lost. Reconnecting in ${delay/1000}s (Attempt ${retryCount.current})`);
                reconnectTimeout = setTimeout(connectWithRetry, delay);
            };

            ws.onerror = () => {
                if (!isMounted) return;
                setWsStatus('error');
                ws.close(); 
            };
        };

        connectWithRetry();
        
        // Initial Fetch
        fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${symbol.toUpperCase()}&interval=${interval}&limit=150`)
            .then(res => res.json())
            .then(data => {
                if(!isMounted) return;
                const hist = data.map((d: any) => ({
                    time: d[0],
                    open: parseFloat(d[1]),
                    high: parseFloat(d[2]),
                    low: parseFloat(d[3]),
                    close: parseFloat(d[4]),
                    volume: parseFloat(d[5]),
                    delta: parseFloat(d[5]) * (parseFloat(d[4]) >= parseFloat(d[1]) ? 1 : -1)
                }));
                setCandles(hist);
                const liq = detectLiquidity(hist); 
                if(liq) detectFVG(hist, liq);
                calculateVolumeProfile(hist);
                if (hist.length) setPrice(hist[hist.length-1].close);
            })
            .catch(err => {
                if(isMounted) addLog('ERROR', 'Failed to fetch historical data');
            });

        return () => {
            isMounted = false;
            clearTimeout(reconnectTimeout);
            wsRef.current?.close();
        };
    }, []);

    // --- Generator Logic ---
    const handleGenerateArchitecture = async () => {
        setIsGenerating(true);
        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const prompt = `
            Generate a COMPLETE, Mainnet-Compatible Python architecture for an ICT Crypto Bot connecting to Binance Futures.
            Use 'ccxt', 'pandas', 'asyncio', and 'fastapi'.

            Critically, implement these specific patterns:
            1. **RateLimiter Class**: Use a Token Bucket algorithm to manage request weights strictly.
            2. **BinanceClient**: Async wrapper around ccxt handling 'ExchangeError' with exponential backoff.
            
            3. **SmartMoneyConcepts Class (ICT Logic)**:
               - **Liquidity Detection**: Identify Equal Highs (EQH) and Equal Lows (EQL) within a 0.05% tolerance.
               - **Liquidity Sweeps (SFP)**: Detect Swing Failure Patterns (wick sweep, close inside) on 15M and 4H.
               - **FVG Scoring (New)**: Detect Fair Value Gaps and assign a score (1-10) using vectorized pandas operations. 
                 - Bonus points for strong displacement (candle body > 1.5x avg).
                 - Bonus points for high volume.
                 - Bonus points for confluence with EQH/EQL levels.
               - **Round Numbers**: Identify psychological levels (ending in 00 or 50) as confluence.
               - **Stop Loss Logic**: DO NOT place stops exactly at the swing low/high. Use an **ATR (Average True Range) Buffer** (e.g., 1.5 * ATR) below the sweep candle to avoid getting stopped out by volatility.

            4. **OrderFlowAnalyzer Class**:
               - **Volume Profile**: Calculate Value Area High (VAH), Value Area Low (VAL), and Point of Control (POC).
               - **Delta Analysis**: Estimate buying/selling pressure from candle ticks or volume.
               - **Imbalance**: Detect Fair Value Gaps (FVG) combined with Volume Spikes.

            5. **FastAPI**: Endpoints for React frontend communication.
            
            Return the response as a single markdown code block containing multiple files (main.py, ict_strategy.py, order_flow.py, execution.py).
            `;

            const response = await ai.models.generateContent({
                model: 'gemini-3-pro-preview',
                contents: prompt,
            });
            setGeneratedCode(response.text);
            addLog('INFO', 'Advanced ICT & Order Flow logic generated successfully.');
        } catch (e) {
            addLog('ERROR', 'Failed to generate code. Check API Key.');
        } finally {
            setIsGenerating(false);
        }
    };

    // --- Handlers ---
    const handleStartBot = () => {
        if (botMode === 'bot') {
            if (confirm("⚠️ REAL MONEY TRADING WARNING\n\nThis will execute trades on your account using the Mainnet Architecture. Are you sure?")) {
                setIsRunning(true);
                addLog('WARN', 'Bot started in LIVE TRADING mode');
            }
        } else {
            setIsRunning(true);
            addLog('INFO', 'Screener started');
        }
    };

    const handleStopBot = () => {
        setIsRunning(false);
        setIsPaused(false);
        addLog('INFO', 'Bot stopped');
    };

    const handleEmergencyStop = () => {
        if(confirm("EMERGENCY STOP: Close all positions immediately?")) {
            setIsRunning(false);
            setPositions([]);
            addLog('ERROR', 'Emergency Stop triggered. All positions closed.');
        }
    };

    // --- Render Helpers ---

    const renderChart = () => {
        if (candles.length < 2) return <div className="h-64 flex items-center justify-center text-slate-500 bg-slate-900 rounded-lg">Loading Chart Data...</div>;

        const h = 350;
        const w = 800; // viewBox width
        const min = Math.min(...candles.map(c => c.low)) * 0.9995;
        const max = Math.max(...candles.map(c => c.high)) * 1.0005;
        const range = max - min;
        
        const getY = (val: number) => h - ((val - min) / range) * h;
        const getX = (i: number) => (i / (candles.length - 1)) * w;
        const candleW = (w / candles.length) * 0.7;

        return (
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-4 relative overflow-hidden">
                <div className="absolute top-4 left-4 z-10 flex gap-4">
                    <div className="bg-slate-800/80 px-3 py-1 rounded text-xs text-slate-300 backdrop-blur-sm">
                        <span className="text-slate-500">O</span> {candles[candles.length-1].open.toFixed(2)}
                        <span className="mx-2 text-slate-500">H</span> {candles[candles.length-1].high.toFixed(2)}
                        <span className="mx-2 text-slate-500">L</span> {candles[candles.length-1].low.toFixed(2)}
                        <span className="mx-2 text-slate-500">C</span> {candles[candles.length-1].close.toFixed(2)}
                    </div>
                </div>
                
                {/* Controls */}
                <div className="absolute top-4 right-4 z-20 flex gap-2">
                    <button 
                        onClick={() => setShowOrderFlow(!showOrderFlow)}
                        className={`text-xs px-2 py-1 rounded border transition-colors flex items-center gap-1 ${showOrderFlow ? 'bg-blue-900/50 border-blue-500 text-blue-300' : 'bg-slate-800 border-slate-700 text-slate-400'}`}
                    >
                        <Icons.Layers /> Order Flow
                    </button>
                    <button 
                        onClick={() => setShowGuide(true)}
                        className="text-xs px-2 py-1 rounded border bg-slate-800 border-slate-700 text-slate-400 hover:text-white transition-colors flex items-center gap-1"
                    >
                        <Icons.Help /> Guide
                    </button>
                </div>

                {/* Chart Legend Overlay (Visual Guide) */}
                <div className="absolute bottom-4 left-4 z-10 bg-slate-950/90 backdrop-blur border border-slate-700 p-3 rounded-lg text-[10px] text-slate-300 shadow-xl pointer-events-none">
                    <div className="font-bold mb-2 border-b border-slate-700 pb-1 text-slate-200 uppercase tracking-wider">Map Key</div>
                    <div className="flex items-center gap-2 mb-1.5">
                        <div className="w-4 h-0 border-t border-dashed border-red-400"></div>
                        <span>EQH (Buy-side Liq)</span>
                    </div>
                    <div className="flex items-center gap-2 mb-1.5">
                        <div className="w-4 h-0 border-t border-dashed border-emerald-400"></div>
                        <span>EQL (Sell-side Liq)</span>
                    </div>
                    <div className="flex items-center gap-2 mb-1.5">
                        <div className="w-3 h-3 bg-teal-500/20 border border-teal-500 rounded-sm"></div>
                        <span>High Quality FVG</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-amber-400 font-bold px-1">X</span>
                        <span>Liquidity Sweep / SFP</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                        <div className="w-3 h-0 border-t border-dotted border-white/50"></div>
                        <span>Stop Loss (1.5x ATR)</span>
                    </div>
                </div>

                {/* Liquidity Labels Overlay */}
                <div className="absolute top-14 right-4 z-10 flex flex-col items-end gap-1 pointer-events-none">
                     {liquidityLevels.slice(-5).map((lvl, idx) => (
                         <div key={idx} className={`px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900/80 backdrop-blur border 
                            ${lvl.type === 'EQH' ? 'border-red-500/50 text-red-400' : 
                              lvl.type === 'EQL' ? 'border-emerald-500/50 text-emerald-400' :
                              lvl.type.includes('SWEEP') ? 'border-amber-500/50 text-amber-400' :
                              'border-purple-500/50 text-purple-400'}`}>
                             {lvl.type.replace('_',' ')} ${lvl.price.toFixed(0)}
                         </div>
                     ))}
                </div>

                <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
                    {/* Grid */}
                    {[0.2, 0.4, 0.6, 0.8].map(p => (
                        <line key={p} x1="0" y1={h*p} x2={w} y2={h*p} stroke="#1e293b" strokeDasharray="4 4" />
                    ))}
                    
                    {/* Order Flow: Volume Profile (Right Side) */}
                    {showOrderFlow && volumeProfile.map((vp, i) => {
                        const y = getY(vp.price);
                        const barW = (vp.volume / 100) * (w * 0.2); // max 20% width
                        return (
                            <g key={`vp-${i}`} opacity="0.3">
                                <rect x={w - barW} y={y - 2} width={barW} height={4} fill="#64748b" />
                            </g>
                        )
                    })}
                    
                    {/* FVGs (Scored Rectangles) */}
                    {fvgs.map((fvg, i) => {
                         const topY = getY(fvg.top);
                         const bottomY = getY(fvg.bottom);
                         const startX = getX(fvg.startIdx);
                         const height = Math.abs(bottomY - topY);
                         const opacity = fvg.score / 15; // Max score 10 roughly maps to 0.6 opacity
                         const color = fvg.type === 'BULLISH' ? '#14b8a6' : '#f43f5e'; // teal / rose
                         
                         const slY = getY(fvg.stopLoss);

                         return (
                             <g key={fvg.id}>
                                 <rect 
                                    x={startX} 
                                    y={Math.min(topY, bottomY)} 
                                    width={w - startX} // Extend to edge
                                    height={height} 
                                    fill={color} 
                                    opacity={opacity}
                                    stroke={color}
                                    strokeWidth="0.5"
                                    strokeOpacity="0.8"
                                 />
                                 {/* Score Label */}
                                 {fvg.score >= 7 && (
                                     <>
                                         <text x={startX + 5} y={Math.min(topY, bottomY) - 5} fill={color} fontSize="9" fontWeight="bold">
                                             FVG {fvg.score.toFixed(1)}
                                         </text>
                                         {/* Draw Stop Loss Line for High Score setups */}
                                         <line 
                                            x1={startX} y1={slY} 
                                            x2={w} y2={slY} 
                                            stroke={color} 
                                            strokeWidth="1" 
                                            strokeDasharray="2 2" 
                                            opacity="0.7" 
                                         />
                                         <text x={w - 30} y={slY - 2} fill={color} fontSize="8" opacity="0.7">SL</text>
                                     </>
                                 )}
                             </g>
                         )
                    })}

                    {/* Liquidity Lines & Markers */}
                    {liquidityLevels.map((lvl, i) => {
                         const y = getY(lvl.price);
                         const startX = getX(lvl.startIndex);
                         
                         let color = '#94a3b8';
                         let dash = "4 2";
                         if (lvl.type === 'EQH') color = '#f87171';
                         else if (lvl.type === 'EQL') color = '#34d399';
                         else if (lvl.type === 'PSYCH') { color = '#a855f7'; dash = "1 4"; }
                         else if (lvl.type.includes('SWEEP')) color = '#fbbf24';

                         // Don't draw full lines for sweeps, just markers
                         if (lvl.type.includes('SWEEP')) {
                             return (
                                 <g key={`liq-${i}`}>
                                     <text x={startX} y={y + (lvl.type==='SWEEP_HIGH' ? -10 : 20)} fill={color} fontSize="12" textAnchor="middle" fontWeight="bold">X</text>
                                     <line x1={startX} y1={y} x2={startX} y2={y + (lvl.type==='SWEEP_HIGH' ? -5 : 5)} stroke={color} strokeWidth="2" />
                                 </g>
                             )
                         }

                         return (
                             <g key={`liq-${i}`}>
                                 <line x1={startX} y1={y} x2={w} y2={y} stroke={color} strokeWidth={lvl.type === 'PSYCH' ? 0.5 : 1} strokeDasharray={dash} opacity="0.6" />
                             </g>
                         );
                    })}

                    {/* Candles */}
                    {candles.map((c, i) => {
                        const color = c.close >= c.open ? '#10b981' : '#ef4444';
                        return (
                            <g key={c.time}>
                                <line x1={getX(i)} y1={getY(c.low)} x2={getX(i)} y2={getY(c.high)} stroke={color} strokeWidth="1" />
                                <rect 
                                    x={getX(i) - candleW/2} 
                                    y={Math.min(getY(c.open), getY(c.close))} 
                                    width={candleW} 
                                    height={Math.max(1, Math.abs(getY(c.open) - getY(c.close)))} 
                                    fill={color} 
                                />
                            </g>
                        );
                    })}
                </svg>
            </div>
        );
    };

    return (
        <>
            {/* --- Top Navigation --- */}
            <header className="bg-slate-900 border-b border-slate-800 h-16 flex items-center justify-between px-6 shrink-0">
                <div className="flex items-center gap-6">
                    <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-emerald-400 to-cyan-500">
                        Hybrid ICT Bot <span className="text-xs text-slate-500 font-mono ml-2">v2.0</span>
                    </h1>
                    <nav className="hidden md:flex gap-1">
                        {[
                            { id: 'dashboard', label: 'Dashboard', icon: Icons.Activity },
                            { id: 'signals', label: 'Signals', icon: Icons.Zap },
                            { id: 'positions', label: 'Positions', icon: Icons.Target },
                            { id: 'history', label: 'History', icon: Icons.Play }, 
                            { id: 'code', label: 'Architecture', icon: Icons.Code },
                            { id: 'settings', label: 'Config', icon: Icons.Settings },
                        ].map(item => (
                            <button
                                key={item.id}
                                onClick={() => setView(item.id as ViewMode)}
                                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${view === item.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'}`}
                            >
                                <item.icon /> {item.label}
                            </button>
                        ))}
                    </nav>
                </div>
                <div className="flex items-center gap-4">
                     <div className="bg-slate-800 rounded-lg p-1 flex text-xs font-semibold">
                        <button 
                            onClick={() => setBotMode('screener')}
                            className={`px-3 py-1.5 rounded ${botMode === 'screener' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                        >
                            SCREENER
                        </button>
                        <button 
                            onClick={() => setBotMode('bot')}
                            className={`px-3 py-1.5 rounded ${botMode === 'bot' ? 'bg-red-600 text-white shadow-lg animate-pulse' : 'text-slate-400 hover:text-white'}`}
                        >
                            AUTO BOT
                        </button>
                    </div>
                    
                    <div className="flex items-center gap-3 pl-4 border-l border-slate-800">
                        <div className="text-right">
                            <div className="text-xs text-slate-400">BTCUSDT</div>
                            <div className="text-sm font-mono font-bold text-emerald-400">${price.toFixed(2)}</div>
                        </div>
                    </div>
                </div>
            </header>

            {/* --- Main Content Area --- */}
            <main className="flex-1 overflow-hidden flex bg-slate-950">
                <div className="flex-1 overflow-y-auto p-6">
                    
                    {/* DASHBOARD VIEW */}
                    {view === 'dashboard' && (
                        <div className="space-y-6 max-w-7xl mx-auto">
                            {/* Status Cards */}
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col justify-between">
                                    <div className="text-slate-400 text-xs uppercase font-bold tracking-wider">Status</div>
                                    <div className="flex items-center gap-2 mt-2">
                                        <div className={`w-3 h-3 rounded-full ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`}></div>
                                        <span className="text-lg font-bold text-white">{isRunning ? (isPaused ? 'PAUSED' : 'RUNNING') : 'STOPPED'}</span>
                                    </div>
                                </div>
                                <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col justify-between">
                                    <div className="text-slate-400 text-xs uppercase font-bold tracking-wider">Total PnL</div>
                                    <div className="text-lg font-bold text-emerald-400 mt-2">+$1,240.50 <span className="text-xs text-emerald-600 bg-emerald-900/30 px-1.5 py-0.5 rounded ml-2">+12.4%</span></div>
                                </div>
                                <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col justify-between">
                                    <div className="text-slate-400 text-xs uppercase font-bold tracking-wider">Active Positions</div>
                                    <div className="text-lg font-bold text-white mt-2">{positions.length} <span className="text-slate-500 text-sm">/ {config.maxPositions}</span></div>
                                </div>
                                <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col justify-between">
                                    <div className="text-slate-400 text-xs uppercase font-bold tracking-wider">Win Rate</div>
                                    <div className="text-lg font-bold text-amber-400 mt-2">68.5% <span className="text-xs text-slate-500 ml-2">Last 50</span></div>
                                </div>
                            </div>

                            {/* Chart Section */}
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                                <div className="lg:col-span-2 space-y-4">
                                    {renderChart()}
                                    <div className="flex justify-between items-center">
                                        <div className="flex gap-2">
                                            {!isRunning ? (
                                                <button onClick={handleStartBot} className="bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-2 rounded-lg font-bold shadow-lg shadow-emerald-900/20 flex items-center gap-2">
                                                    <Icons.Play /> Start {botMode === 'bot' ? 'Trading' : 'Screener'}
                                                </button>
                                            ) : (
                                                <>
                                                    <button onClick={() => setIsPaused(!isPaused)} className="bg-amber-600 hover:bg-amber-500 text-white px-6 py-2 rounded-lg font-bold flex items-center gap-2">
                                                        <Icons.Pause /> {isPaused ? 'Resume' : 'Pause'}
                                                    </button>
                                                    <button onClick={handleStopBot} className="bg-slate-700 hover:bg-slate-600 text-white px-4 py-2 rounded-lg font-bold">
                                                        Stop
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                        <button onClick={handleEmergencyStop} className="text-red-500 hover:text-red-400 text-sm font-bold border border-red-900/50 bg-red-900/10 px-4 py-2 rounded hover:bg-red-900/30 transition-colors">
                                            ⚠️ EMERGENCY STOP ALL
                                        </button>
                                    </div>
                                </div>

                                {/* Quick Signals Feed */}
                                <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[450px]">
                                    <div className="p-4 border-b border-slate-800 flex justify-between items-center">
                                        <h3 className="font-bold text-slate-200">Recent Signals</h3>
                                        <span className="text-xs text-slate-500">Auto-refresh</span>
                                    </div>
                                    <div className="overflow-y-auto flex-1 p-2 space-y-2">
                                        {signals.map(sig => (
                                            <div key={sig.id} className="bg-slate-950/50 p-3 rounded border border-slate-800 hover:border-slate-700 transition-colors">
                                                <div className="flex justify-between mb-1">
                                                    <span className="font-bold text-sm text-slate-200">{sig.symbol}</span>
                                                    <span className="text-xs text-slate-500">{sig.time}</span>
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <span className={`text-xs font-bold px-2 py-0.5 rounded ${sig.direction === 'LONG' ? 'bg-emerald-900/50 text-emerald-400' : 'bg-red-900/50 text-red-400'}`}>
                                                        {sig.direction}
                                                    </span>
                                                    <div className="flex items-center gap-2">
                                                        {sig.fvg && <span className="text-[10px] bg-indigo-900/50 text-indigo-300 px-1 rounded border border-indigo-900">FVG</span>}
                                                        <span className="text-xs font-mono text-slate-300">Conf: {sig.confidence}%</span>
                                                    </div>
                                                </div>
                                                <div className="mt-2 text-xs text-slate-400 flex justify-between font-mono">
                                                    <span>Ep: {sig.entry.toFixed(0)}</span>
                                                    <span>Tp: {sig.target.toFixed(0)}</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* CODE ARCHITECTURE VIEW */}
                    {view === 'code' && (
                        <div className="max-w-7xl mx-auto h-full flex flex-col">
                            <div className="flex justify-between items-start mb-6">
                                <div>
                                    <h2 className="text-2xl font-bold text-white">Mainnet Architecture Generator</h2>
                                    <p className="text-slate-400 text-sm mt-1">
                                        Generate a production-ready Python backend using patterns inspired by Hummingbot (State Machines, Rate Limiting, AsyncIO).
                                    </p>
                                </div>
                                <button 
                                    onClick={handleGenerateArchitecture}
                                    disabled={isGenerating}
                                    className={`px-6 py-2 rounded-lg font-bold flex items-center gap-2 ${isGenerating ? 'bg-slate-700 cursor-not-allowed text-slate-400' : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/20'}`}
                                >
                                    {isGenerating ? (
                                        <>
                                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                            Generating Engine...
                                        </>
                                    ) : (
                                        <>
                                            <Icons.Code /> Generate Python Engine
                                        </>
                                    )}
                                </button>
                            </div>
                            
                            <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col relative">
                                {!generatedCode && !isGenerating && (
                                    <div className="absolute inset-0 flex items-center justify-center flex-col text-slate-500">
                                        <Icons.Code />
                                        <p className="mt-4 max-w-md text-center">
                                            Click generate to create the <code>asyncio</code> powered backend with robust error handling and order state management.
                                        </p>
                                    </div>
                                )}
                                {generatedCode && (
                                    <div className="flex-1 overflow-auto p-4">
                                        <pre className="text-xs font-mono text-blue-300 whitespace-pre-wrap">
                                            {generatedCode.replace(/```python|```/g, '')}
                                        </pre>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* CONFIGURATION VIEW */}
                    {view === 'settings' && (
                        <div className="max-w-4xl mx-auto space-y-8 pb-10">
                            
                            {/* Mainnet Configuration */}
                            <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 border-l-4 border-l-amber-500">
                                <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
                                    Binance Mainnet Settings
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="col-span-2">
                                        <label className="block text-sm text-slate-400 mb-2">API Key (Read/Trade)</label>
                                        <input 
                                            type="password" 
                                            value={config.apiKey}
                                            onChange={(e) => setConfig({...config, apiKey: e.target.value})}
                                            className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                                            placeholder="Enter Binance Futures API Key"
                                        />
                                    </div>
                                     <div className="col-span-2">
                                        <label className="block text-sm text-slate-400 mb-2">API Secret</label>
                                        <input 
                                            type="password" 
                                            value={config.apiSecret}
                                            onChange={(e) => setConfig({...config, apiSecret: e.target.value})}
                                            className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                                            placeholder="Enter Binance Futures API Secret"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm text-slate-400 mb-2">Max Retries (Exponential Backoff)</label>
                                        <input 
                                            type="number" 
                                            value={config.maxRetries}
                                            onChange={(e) => setConfig({...config, maxRetries: parseInt(e.target.value)})}
                                            className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-white"
                                        />
                                    </div>
                                     <div>
                                        <label className="block text-sm text-slate-400 mb-2">Rate Limit Buffer (Req/Min)</label>
                                        <input 
                                            type="number" 
                                            value={config.rateLimitBuffer}
                                            onChange={(e) => setConfig({...config, rateLimitBuffer: parseInt(e.target.value)})}
                                            className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-white"
                                        />
                                    </div>
                                </div>
                            </section>

                            {/* Risk Management */}
                            <section className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                                <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                                    <Icons.Target /> Risk Management
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-sm text-slate-400 mb-2">Risk per trade (%)</label>
                                        <div className="flex items-center gap-4">
                                            <input 
                                                type="range" min="0.5" max="5" step="0.5" 
                                                value={config.riskPerTrade}
                                                onChange={(e) => setConfig({...config, riskPerTrade: parseFloat(e.target.value)})}
                                                className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                                            />
                                            <span className="text-emerald-400 font-mono font-bold w-12">{config.riskPerTrade}%</span>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-sm text-slate-400 mb-2">Max Daily Drawdown (%)</label>
                                        <div className="flex items-center gap-4">
                                            <input 
                                                type="range" min="3" max="15" step="1" 
                                                value={config.maxDailyLoss}
                                                onChange={(e) => setConfig({...config, maxDailyLoss: parseFloat(e.target.value)})}
                                                className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-red-500"
                                            />
                                            <span className="text-red-400 font-mono font-bold w-12">{config.maxDailyLoss}%</span>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-sm text-slate-400 mb-2">Max Open Positions</label>
                                        <select 
                                            value={config.maxPositions} 
                                            onChange={(e) => setConfig({...config, maxPositions: parseInt(e.target.value)})}
                                            className="w-full bg-slate-800 border border-slate-700 text-white rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                                        >
                                            <option value={1}>1</option>
                                            <option value={3}>3</option>
                                            <option value={5}>5</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm text-slate-400 mb-2">Leverage</label>
                                        <select 
                                            value={config.leverage}
                                            onChange={(e) => setConfig({...config, leverage: e.target.value})}
                                            className="w-full bg-slate-800 border border-slate-700 text-white rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                                        >
                                            <option value="1x">1x (Spot)</option>
                                            <option value="2x">2x</option>
                                            <option value="3x">3x</option>
                                            <option value="5x">5x</option>
                                            <option value="10x">10x (Degen)</option>
                                        </select>
                                    </div>
                                </div>
                            </section>

                            {/* AI */}
                            <section className="bg-slate-900 border border-slate-800 rounded-xl p-6 relative overflow-hidden">
                                <div className="absolute top-0 right-0 p-4 opacity-10">
                                    <svg width="100" height="100" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2M7.5 13A2.5 2.5 0 1 0 5 15.5 2.5 2.5 0 0 0 7.5 13m9 0a2.5 2.5 0 1 0-2.5 2.5 2.5 2.5 0 0 0 2.5-2.5"/></svg>
                                </div>
                                <h3 className="text-lg font-bold text-white mb-4">AI Validation (LLM)</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-sm text-slate-400 mb-2">AI Mode</label>
                                        <select 
                                            value={config.aiMode}
                                            onChange={(e) => setConfig({...config, aiMode: e.target.value})}
                                            className="w-full bg-slate-800 border border-slate-700 text-white rounded px-3 py-2 text-sm"
                                        >
                                            <option value="NONE">Disabled</option>
                                            <option value="API">Cloud API (Gemini/Claude)</option>
                                            <option value="LOCAL">Local LLM (Ollama)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm text-slate-400 mb-2">Minimum AI Score (1-10)</label>
                                        <div className="flex items-center gap-4">
                                            <input 
                                                type="range" min="1" max="10" step="1"
                                                value={config.aiThreshold}
                                                onChange={(e) => setConfig({...config, aiThreshold: parseInt(e.target.value)})}
                                                className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
                                            />
                                            <span className="text-purple-400 font-mono font-bold w-8">{config.aiThreshold}</span>
                                        </div>
                                    </div>
                                </div>
                            </section>
                        </div>
                    )}

                    {/* POSITIONS & HISTORY (Shared Layout) */}
                    {(view === 'positions' || view === 'history') && (
                        <div className="max-w-7xl mx-auto">
                            <h2 className="text-2xl font-bold text-white mb-6">{view === 'positions' ? 'Active Positions' : 'Trade History'}</h2>
                            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm text-left text-slate-400">
                                        <thead className="text-xs uppercase bg-slate-950 text-slate-500">
                                            <tr>
                                                <th className="px-6 py-4">Symbol</th>
                                                <th className="px-6 py-4">Side</th>
                                                <th className="px-6 py-4">Entry</th>
                                                <th className="px-6 py-4">{view === 'positions' ? 'Current' : 'Exit'}</th>
                                                <th className="px-6 py-4">PnL</th>
                                                <th className="px-6 py-4">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(view === 'positions' ? positions : history).map((row: any) => (
                                                <tr key={row.id} className="border-b border-slate-800 hover:bg-slate-800/50">
                                                    <td className="px-6 py-4 font-bold text-white">{row.symbol}</td>
                                                    <td className="px-6 py-4">
                                                        <span className={`px-2 py-1 rounded text-xs font-bold ${row.direction === 'LONG' ? 'bg-emerald-900/30 text-emerald-400' : 'bg-red-900/30 text-red-400'}`}>
                                                            {row.direction}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-4 font-mono">{row.entry}</td>
                                                    <td className="px-6 py-4 font-mono">{view === 'positions' ? row.currentPrice : row.exit}</td>
                                                    <td className={`px-6 py-4 font-mono font-bold ${row.pnl || (row.currentPrice - row.entryPrice)*(row.direction==='LONG'?1:-1) > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                                        {view === 'positions' ? 
                                                            ((row.currentPrice - row.entryPrice) * (row.direction === 'LONG' ? 1 : -1) * row.size * 1000).toFixed(2) 
                                                            : row.pnl}
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        {view === 'positions' ? (
                                                            <button className="text-xs bg-slate-700 hover:bg-slate-600 text-white px-2 py-1 rounded">Close</button>
                                                        ) : (
                                                            <span className="text-xs text-slate-500">{row.duration}</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* --- Bottom Status Bar & Logs (Collapsed by default, can expand) --- */}
                <div className="h-10 shrink-0 bg-slate-900 border-t border-slate-800 flex items-center justify-between px-4 text-xs text-slate-500 select-none">
                    <div className="flex items-center gap-4">
                        <span className={`flex items-center gap-1.5 ${wsStatus === 'connected' ? 'text-emerald-500' : wsStatus === 'error' ? 'text-red-500' : 'text-amber-500'}`}>
                            <div className={`w-2 h-2 rounded-full ${wsStatus === 'connected' ? 'bg-emerald-500' : wsStatus === 'error' ? 'bg-red-500' : 'bg-amber-500'}`}></div>
                            {wsStatus.toUpperCase()}
                        </span>
                        <span>Latency: 45ms</span>
                        <span>Next Scan: 42s</span>
                    </div>
                    <div className="flex items-center gap-4">
                        <button onClick={() => setShowBacktest(true)} className="hover:text-white transition-colors flex items-center gap-1">
                            <span className="text-blue-500">◆</span> Backtest
                        </button>
                        <button className="hover:text-white transition-colors" onClick={() => addLog('INFO', 'Logs cleared')}>
                            Logs ({logs.length})
                        </button>
                    </div>
                </div>
            </main>

            {/* --- Modals --- */}
            
            {/* Strategy Guide Modal */}
            <Modal title="ICT Strategy Guide" isOpen={showGuide} onClose={() => setShowGuide(false)}
                actions={
                    <button onClick={() => setShowGuide(false)} className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded font-bold">Got it</button>
                }
            >
                <div className="space-y-6">
                    <div className="flex gap-4 items-start">
                        <div className="w-1 h-12 bg-red-400 rounded shrink-0 mt-1"></div>
                        <div>
                            <h4 className="font-bold text-red-400 mb-1">EQH (Equal Highs) - Buy-Side Liquidity</h4>
                            <p className="text-sm text-slate-300 leading-relaxed">
                                Retail traders typically place Stop-Loss orders just above double tops. Smart Money often pushes price 
                                <strong> through</strong> these levels to trigger buy-stops (providing liquidity for their shorts) before reversing.
                            </p>
                        </div>
                    </div>

                    <div className="flex gap-4 items-start">
                        <div className="w-1 h-12 bg-emerald-400 rounded shrink-0 mt-1"></div>
                        <div>
                            <h4 className="font-bold text-emerald-400 mb-1">EQL (Equal Lows) - Sell-Side Liquidity</h4>
                            <p className="text-sm text-slate-300 leading-relaxed">
                                Similar to EQH but for longs. Stops accumulate below double bottoms. A wick below this level (Liquidity Grab) followed by a strong close back inside range is a bullish signal.
                            </p>
                        </div>
                    </div>

                    <div className="flex gap-4 items-start">
                        <div className="w-1 h-12 bg-teal-500 rounded shrink-0 mt-1"></div>
                        <div>
                            <h4 className="font-bold text-teal-400 mb-1">High Quality FVG (Score 8-10)</h4>
                            <p className="text-sm text-slate-300 leading-relaxed">
                                A Fair Value Gap created with <strong>Strong Displacement</strong> and <strong>High Volume</strong>. 
                                These are the most reliable zones for price to revisit and bounce from.
                            </p>
                        </div>
                    </div>

                    <div className="flex gap-4 items-start">
                        <div className="w-1 h-12 bg-amber-400 rounded shrink-0 mt-1"></div>
                        <div>
                            <h4 className="font-bold text-amber-400 mb-1">Liquidity Sweep / SFP</h4>
                            <p className="text-sm text-slate-300 leading-relaxed">
                                A <strong>Swing Failure Pattern (SFP)</strong> occurs when price pierces a previous swing high/low but the candle closes <em>without</em> breaking the structure. This indicates a "Stop Hunt" rather than a true breakout.
                            </p>
                        </div>
                    </div>

                    <div className="flex gap-4 items-start">
                        <div className="w-1 h-12 bg-purple-400 rounded shrink-0 mt-1"></div>
                        <div>
                            <h4 className="font-bold text-purple-400 mb-1">Psychological Levels</h4>
                            <p className="text-sm text-slate-300 leading-relaxed">
                                Round numbers ending in 00 or 50 (e.g., $96,000, $96,500). Large institutional orders are often clustered here, acting as magnets for price action.
                            </p>
                        </div>
                    </div>
                </div>
            </Modal>

            {/* Backtest Modal */}
            <Modal title="Backtest Strategy" isOpen={showBacktest} onClose={() => setShowBacktest(false)}
                actions={
                    <>
                        <button onClick={() => setShowBacktest(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white">Cancel</button>
                        <button onClick={() => { setShowBacktest(false); addLog('INFO', 'Backtest started...'); }} className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded font-bold">Run Backtest</button>
                    </>
                }
            >
                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs text-slate-400 mb-1">Start Date</label>
                            <input type="date" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-white" />
                        </div>
                        <div>
                            <label className="block text-xs text-slate-400 mb-1">End Date</label>
                            <input type="date" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-white" />
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs text-slate-400 mb-1">Timeframe</label>
                        <div className="flex gap-2">
                            {['1m', '5m', '15m', '1h', '4h'].map(t => (
                                <button key={t} className="px-3 py-1 bg-slate-900 border border-slate-700 rounded text-xs hover:border-slate-500 focus:bg-slate-800 focus:border-blue-500 text-white transition-colors">{t}</button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs text-slate-400 mb-1">Initial Capital</label>
                        <input type="number" defaultValue={10000} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-white" />
                    </div>
                </div>
            </Modal>
        </>
    );
};

const root = createRoot(document.getElementById("root")!);
root.render(<App />);