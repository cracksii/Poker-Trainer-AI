import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';
import { GameMode, TournamentConfig, BlindLevel } from '../types';

interface SavedSettings {
  selectedMode?: GameMode | null;
  playerCount?: number;
  startingChips?: number;
  startBigBlind?: number;
  handsPerLevel?: number;
  useAnte?: boolean;
  postflopTrainer?: boolean;
}

const SETTINGS_STORAGE_KEY = 'poker_trainer_settings';

function getInitialSettings(): SavedSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return {};
}

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const startTournament = useGameStore(state => state.startTournament);
  
  const initialSettings = useMemo(() => getInitialSettings(), []);

  const [selectedMode, setSelectedMode] = useState<GameMode | null>(() => initialSettings.selectedMode || null);
  
  // Config state
  const [playerCount, setPlayerCount] = useState<number>(() => initialSettings.playerCount ?? 6);
  const [startingChips, setStartingChips] = useState<number>(() => initialSettings.startingChips ?? 5000);
  const [startBigBlind, setStartBigBlind] = useState<number>(() => initialSettings.startBigBlind ?? 50);
  const [handsPerLevel, setHandsPerLevel] = useState<number>(() => initialSettings.handsPerLevel ?? 10);
  const [useAnte, setUseAnte] = useState<boolean>(() => initialSettings.useAnte ?? false);
  const [postflopTrainer, setPostflopTrainer] = useState<boolean>(() => initialSettings.postflopTrainer ?? false);

  useEffect(() => {
    try {
      const toSave: SavedSettings = {
        selectedMode,
        playerCount,
        startingChips,
        startBigBlind,
        handsPerLevel,
        useAnte,
        postflopTrainer
      };
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(toSave));
    } catch (e) {}
  }, [selectedMode, playerCount, startingChips, startBigBlind, handsPerLevel, useAnte, postflopTrainer]);

  const effectiveBBs = Math.round(startingChips / startBigBlind);

  const handleStart = () => {
    if (!selectedMode) return;

    // Dynamically generate progressive blind levels based on starting BB and ante choice
    const multipliers = [1, 2, 3, 4, 6, 8, 12, 20, 40, 80];
    const blindLevels: BlindLevel[] = multipliers.map((mult, index) => {
      const bb = startBigBlind * mult;
      const sb = Math.round(bb / 2);
      let ante = 0;
      if (useAnte && index >= 3) {
        if (index < 5) ante = Math.max(5, Math.round(startBigBlind * 0.5));
        else if (index < 7) ante = Math.max(10, Math.round(startBigBlind * 1));
        else if (index < 8) ante = Math.max(25, Math.round(startBigBlind * 2));
        else ante = Math.max(50, Math.round(startBigBlind * 4));
      }
      return {
        smallBlind: sb,
        bigBlind: bb,
        ante,
        duration: handsPerLevel
      };
    });
    
    const config: TournamentConfig = {
      playerCount,
      startingChips,
      handsPerLevel,
      useAnte,
      startBigBlind,
      postflopTrainer: selectedMode === 'interactive' && postflopTrainer,
      blindLevels
    };

    startTournament(config, selectedMode);
    navigate('/game');
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 md:!p-12 relative overflow-hidden">
      
      {/* Background Decor */}
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none" 
           style={{ backgroundImage: 'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)', backgroundSize: '4rem 4rem' }}>
      </div>
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-900/20 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-900/20 blur-[120px] rounded-full pointer-events-none" />

      <div className="max-w-7xl w-full relative z-10">
        
        {/* Header */}
        <div className="!p-3 text-center mb-16 space-y-4">
          <div className="!p-2 inline-block px-4 py-1.5 rounded-full bg-slate-800/50 border border-slate-700 text-blue-400 text-xs font-bold tracking-widest uppercase mb-2">
            Advanced Simulation & Analysis Engine
          </div>
          <h1 className="text-5xl md:text-7xl font-black text-transparent bg-clip-text bg-gradient-to-br from-white via-slate-300 to-slate-600 tracking-tighter drop-shadow-sm">
            POKER TRAINER
          </h1>
          <p className="text-base md:text-lg text-slate-400 font-light max-w-2xl mx-auto leading-relaxed">
            Meistere No-Limit Texas Hold'em gegen KI-Gegner mit Echtzeit-Feedback, tiefgehender Datenanalyse und interaktiven Replays.
          </p>
        </div>

        {/* 4 Modes in the Same Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
          
          {/* 1: Tournament */}
          <button 
            onClick={() => setSelectedMode('standard')}
            className={`!p-6 rounded-3xl border-2 transition-all duration-300 text-left flex flex-col h-full group cursor-pointer ${
              selectedMode === 'standard' 
                ? 'bg-blue-900/25 border-blue-500 shadow-[0_0_40px_rgba(59,130,246,0.2)] transform -translate-y-2' 
                : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-800/80'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-blue-900/30 flex items-center justify-center text-3xl mb-5 group-hover:scale-110 transition-transform">
              🎮
            </div>
            <h3 className="text-xl font-bold text-slate-100 mb-2">Tournament</h3>
            <p className="text-slate-400 text-xs leading-relaxed flex-1">
              Spiele ein realistisches Turnier gegen Bots mit variablen Blinds und verfolge deine Platzierung.
            </p>
            <div className="mt-5 pt-3 border-t border-slate-800/60 flex items-center justify-between text-blue-400 text-xs font-bold uppercase tracking-wider">
              <span>Konfigurieren</span>
              <span className="text-sm group-hover:translate-x-1 transition-transform">↓</span>
            </div>
          </button>

          {/* 2: Interactive Training */}
          <button 
            onClick={() => setSelectedMode('interactive')}
            className={`!p-6 rounded-3xl border-2 transition-all duration-300 text-left flex flex-col h-full group cursor-pointer ${
              selectedMode === 'interactive' 
                ? 'bg-purple-900/25 border-purple-500 shadow-[0_0_40px_rgba(168,85,247,0.2)] transform -translate-y-2' 
                : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-800/80'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-purple-900/30 flex items-center justify-center text-3xl mb-5 group-hover:scale-110 transition-transform">
              📚
            </div>
            <h3 className="text-xl font-bold text-slate-100 mb-2">Interactive Training</h3>
            <p className="text-slate-400 text-xs leading-relaxed flex-1">
              Erhalte sofortiges Feedback und GTO-Score zu jedem Zug. Inklusive speziellem Postflop-Trainingsmodus.
            </p>
            <div className="mt-5 pt-3 border-t border-slate-800/60 flex items-center justify-between text-purple-400 text-xs font-bold uppercase tracking-wider">
              <span>Konfigurieren</span>
              <span className="text-sm group-hover:translate-x-1 transition-transform">↓</span>
            </div>
          </button>

          {/* 3: Assisted Play */}
          <button 
            onClick={() => setSelectedMode('assisted')}
            className={`!p-6 rounded-3xl border-2 transition-all duration-300 text-left flex flex-col h-full group cursor-pointer ${
              selectedMode === 'assisted' 
                ? 'bg-amber-900/25 border-amber-500 shadow-[0_0_40px_rgba(245,158,11,0.2)] transform -translate-y-2' 
                : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-800/80'
            }`}
          >
            <div className="w-14 h-14 rounded-2xl bg-amber-900/30 flex items-center justify-center text-3xl mb-5 group-hover:scale-110 transition-transform">
              🤝
            </div>
            <h3 className="text-xl font-bold text-slate-100 mb-2">Assisted Play</h3>
            <p className="text-slate-400 text-xs leading-relaxed flex-1">
              Normales Turnierspiel mit Coach auf Abruf. Lass dir bei kniffligen Spots Empfehlungen & Pot Odds anzeigen.
            </p>
            <div className="mt-5 pt-3 border-t border-slate-800/60 flex items-center justify-between text-amber-400 text-xs font-bold uppercase tracking-wider">
              <span>Konfigurieren</span>
              <span className="text-sm group-hover:translate-x-1 transition-transform">↓</span>
            </div>
          </button>

          {/* 4: Hand Review & Analytics (Prominent in same row) */}
          <button 
            onClick={() => navigate('/review')}
            className="!p-6 rounded-3xl border-2 border-emerald-900/60 bg-gradient-to-b from-emerald-950/40 to-slate-900/90 hover:border-emerald-500 transition-all duration-300 text-left flex flex-col h-full group cursor-pointer hover:shadow-[0_0_40px_rgba(16,185,129,0.2)] transform hover:-translate-y-2"
          >
            <div className="w-14 h-14 rounded-2xl bg-emerald-900/40 border border-emerald-700/50 flex items-center justify-center text-3xl mb-5 group-hover:scale-110 transition-transform">
              📊
            </div>
            <h3 className="text-xl font-bold text-emerald-300 group-hover:text-emerald-200 transition-colors mb-2">
              Review & Analytics
            </h3>
            <p className="text-slate-400 text-xs leading-relaxed flex-1">
              3-Spalten Hand-Replays, interaktiver Turnierverlauf, Chip-Swings, Fehleranalysen und umfassende Statistiken.
            </p>
            <div className="mt-5 pt-3 border-t border-emerald-800/40 flex items-center justify-between text-emerald-400 text-xs font-bold uppercase tracking-wider">
              <span>Review öffnen</span>
              <span className="text-sm group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </button>

        </div>

        {/* Configuration Section */}
        <div className={`transition-all duration-500 overflow-hidden ${selectedMode ? 'max-h-[1200px] opacity-100 transform translate-y-0' : 'max-h-0 opacity-0 transform translate-y-10'}`}>
          <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800 !p-8 md:!p-10 rounded-3xl shadow-2xl relative overflow-hidden">
            
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 via-purple-500 to-amber-500 opacity-50" />
            
            <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
              <h3 className="text-xl font-bold text-slate-200 flex items-center gap-3">
                <span className="text-blue-500">⚙️</span> Turnier & Spiel-Einstellungen
              </h3>
              <div className="text-xs font-mono text-gray-400 bg-slate-950 !px-3 !py-1 rounded-lg border border-slate-800 flex items-center gap-2">
                <span>Modus:</span>
                <b className="text-white uppercase">
                  {selectedMode === 'standard' ? '🎮 Tournament' : selectedMode === 'interactive' ? '📚 Interactive' : '🤝 Assisted'}
                </b>
              </div>
            </div>

            {/* Postflop Trainer Option (Available for Interactive Mode) */}
            {selectedMode === 'interactive' && (
              <div className="!p-4 mb-8 bg-purple-950/40 rounded-2xl border border-purple-500/30 flex flex-col md:flex-row items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">🎯</span>
                    <h4 className="text-white font-bold text-sm">Postflop Trainer Mode</h4>
                  </div>
                  <p className="text-slate-400 text-xs mt-1">
                    Erhalte automatisch Top 25% Starthände, starte direkt auf dem Flop mit Pot-Chips und resette Stacks jede Hand.
                  </p>
                </div>
                <div className="flex bg-slate-950 rounded-xl p-1.5 border border-slate-800 shrink-0">
                  <button
                    onClick={() => setPostflopTrainer(false)}
                    className={`!px-4 !py-2 text-xs font-bold rounded-lg transition-all ${!postflopTrainer ? 'bg-purple-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    Full Game
                  </button>
                  <button
                    onClick={() => setPostflopTrainer(true)}
                    className={`!px-4 !py-2 text-xs font-bold rounded-lg transition-all ${postflopTrainer ? 'bg-purple-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    ⚡ Direkt Flop (Top 25%)
                  </button>
                </div>
              </div>
            )}
            
            {/* Grid of Settings */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
              
              {/* 1: Players / Opponents */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl !p-5 space-y-3">
                <label className="flex justify-between text-slate-300 text-sm font-semibold">
                  <span>Spieler am Tisch</span>
                  <span className="text-blue-400 font-bold">{playerCount} Spieler ({playerCount - 1} Bots)</span>
                </label>
                <input 
                  type="range" 
                  min="2" max="9" 
                  value={playerCount} 
                  onChange={(e) => setPlayerCount(Number(e.target.value))}
                  className="w-full accent-blue-500 h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer"
                />
                <div className="flex justify-between text-xs text-slate-500 font-mono">
                  <span>Heads-Up (2)</span><span>9-Max (9)</span>
                </div>
              </div>

              {/* 2: Starting Chips */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl !p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <label className="text-slate-300 text-sm font-semibold">Starting Stack</label>
                  <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 !px-2 !py-0.5 rounded">
                    ${startingChips}
                  </span>
                </div>
                <div className="flex bg-slate-950 rounded-xl p-1 border border-slate-800 shadow-inner gap-1">
                  {[1000, 2000, 5000, 10000, 20000].map(val => (
                    <button 
                      key={val}
                      onClick={() => setStartingChips(val)}
                      className={`flex-1 !py-2 text-xs font-bold rounded-lg transition-all ${startingChips === val ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                    >
                      {val >= 1000 ? `${val/1000}k` : val}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  Ausgangs-Chipmenge für alle Spieler.
                </p>
              </div>

              {/* 3: Start Big Blind */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl !p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <label className="text-slate-300 text-sm font-semibold">Start Big Blind</label>
                  <span className="text-xs font-mono font-bold text-blue-400 bg-blue-950/60 border border-blue-800/60 !px-2 !py-0.5 rounded">
                    ${startBigBlind / 2} / ${startBigBlind}
                  </span>
                </div>
                <div className="flex bg-slate-950 rounded-xl p-1 border border-slate-800 shadow-inner gap-1">
                  {[20, 50, 100, 200].map(val => (
                    <button 
                      key={val}
                      onClick={() => setStartBigBlind(val)}
                      className={`flex-1 !py-2 text-xs font-bold rounded-lg transition-all ${startBigBlind === val ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                    >
                      {val} BB
                    </button>
                  ))}
                </div>
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Tiefe zum Start:</span>
                  <span className="font-bold text-amber-400 font-mono">{effectiveBBs} BBs Deep</span>
                </div>
              </div>

              {/* 4: Blind-Geschwindigkeit (Hands per Level) */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl !p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <label className="text-slate-300 text-sm font-semibold">Blind-Geschwindigkeit</label>
                  <span className="text-xs font-mono font-bold text-purple-400 bg-purple-950/60 border border-purple-800/60 !px-2 !py-0.5 rounded">
                    Alle {handsPerLevel} Hände
                  </span>
                </div>
                <div className="flex bg-slate-950 rounded-xl p-1 border border-slate-800 shadow-inner gap-1">
                  {[
                    { val: 5, label: 'Turbo (5)' },
                    { val: 10, label: 'Standard (10)' },
                    { val: 15, label: 'Deep (15)' },
                    { val: 20, label: 'Slow (20)' }
                  ].map(opt => (
                    <button 
                      key={opt.val}
                      onClick={() => setHandsPerLevel(opt.val)}
                      className={`flex-1 !py-2 text-xs font-bold rounded-lg transition-all ${handsPerLevel === opt.val ? 'bg-purple-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  Bestimmt, wie viele Hände auf jeder Blind-Stufe gespielt werden.
                </p>
              </div>

              {/* 5: Ante-Regelung */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl !p-5 space-y-3 lg:col-span-2">
                <div className="flex justify-between items-center">
                  <label className="text-slate-300 text-sm font-semibold">Ante (Zwangseinsatz vor dem Deal)</label>
                  <span className={`text-xs font-bold !px-2.5 !py-0.5 rounded border ${
                    useAnte 
                      ? 'bg-amber-950/60 text-amber-400 border-amber-800/60' 
                      : 'bg-emerald-950/60 text-emerald-400 border-emerald-800/60'
                  }`}>
                    {useAnte ? '🪙 Mit Ante' : '🚫 Ohne Ante (Homegame)'}
                  </span>
                </div>
                <div className="flex bg-slate-950 rounded-xl p-1 border border-slate-800 shadow-inner gap-2">
                  <button 
                    onClick={() => setUseAnte(false)}
                    className={`flex-1 !py-2.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 ${
                      !useAnte ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>🚫 Ohne Ante</span>
                    <span className="text-[10px] opacity-80">(Homegame Style)</span>
                  </button>
                  <button 
                    onClick={() => setUseAnte(true)}
                    className={`flex-1 !py-2.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 ${
                      useAnte ? 'bg-amber-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>🪙 Mit Ante</span>
                    <span className="text-[10px] opacity-80">(Ab Level 4)</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  {useAnte 
                    ? 'Ab Level 4 zahlen alle Spieler vor jeder Hand eine Ante in den Pot (erhöht Action in späteren Phasen).' 
                    : 'Keine Zwangseinsätze vor dem Austeilen der Karten – genau wie in typischen Homegames.'}
                </p>
              </div>

            </div>

            {/* Live Summary Bar */}
            <div className="bg-slate-950/80 border border-slate-800 rounded-2xl !p-4 mb-8 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 flex-wrap text-slate-300">
                <span className="font-bold text-white">Zusammenfassung:</span>
                <span className="bg-slate-900 border border-slate-800 !px-2 !py-0.5 rounded font-mono text-blue-400">
                  Level 1: ${startBigBlind / 2} / ${startBigBlind}
                </span>
                <span className="bg-slate-900 border border-slate-800 !px-2 !py-0.5 rounded font-mono text-emerald-400">
                  {effectiveBBs} BBs Deep (${startingChips})
                </span>
                <span className="bg-slate-900 border border-slate-800 !px-2 !py-0.5 rounded font-mono text-purple-400">
                  Level alle {handsPerLevel} Hände
                </span>
                <span className={`border !px-2 !py-0.5 rounded font-mono ${
                  useAnte 
                    ? 'bg-amber-950/60 text-amber-400 border-amber-800/60' 
                    : 'bg-emerald-950/60 text-emerald-400 border-emerald-800/60'
                }`}>
                  {useAnte ? 'Ante aktiv (ab Lvl 4)' : 'Keine Ante'}
                </span>
              </div>
            </div>

            {/* Launch Button */}
            <div className="flex justify-center launch-game-wrapper">
              <button 
                onClick={handleStart}
                className="bg-blue-600 hover:bg-blue-500 text-white font-black text-xl !px-16 !py-5 rounded-2xl transition-all transform hover:-translate-y-1 hover:shadow-[0_15px_40px_-10px_rgba(37,99,235,0.7)] active:translate-y-0 cursor-pointer flex items-center gap-3"
              >
                <span>Spiel starten</span>
                <span>→</span>
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
