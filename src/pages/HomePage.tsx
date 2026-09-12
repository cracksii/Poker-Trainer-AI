import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';
import { GameMode, TournamentConfig } from '../types';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const startTournament = useGameStore(state => state.startTournament);
  
  const [selectedMode, setSelectedMode] = useState<GameMode | null>(null);
  
  // Config state
  const [playerCount, setPlayerCount] = useState<number>(6);
  const [startingChips, setStartingChips] = useState<number>(5000);
  const [speed, setSpeed] = useState<'fast' | 'normal' | 'slow'>('normal');
  const [postflopTrainer, setPostflopTrainer] = useState<boolean>(false);

  const handleStart = () => {
    if (!selectedMode) return;

    // Build config based on inputs
    const handsMultiplier = speed === 'fast' ? 5 : speed === 'normal' ? 10 : 20;
    
    const config: TournamentConfig = {
      playerCount,
      startingChips,
      handsPerLevel: handsMultiplier,
      postflopTrainer: selectedMode === 'interactive' && postflopTrainer,
      blindLevels: [
        { smallBlind: 25, bigBlind: 50, ante: 0, duration: handsMultiplier },
        { smallBlind: 50, bigBlind: 100, ante: 0, duration: handsMultiplier },
        { smallBlind: 75, bigBlind: 150, ante: 0, duration: handsMultiplier },
        { smallBlind: 100, bigBlind: 200, ante: 25, duration: handsMultiplier },
        { smallBlind: 150, bigBlind: 300, ante: 25, duration: handsMultiplier },
        { smallBlind: 200, bigBlind: 400, ante: 50, duration: handsMultiplier },
        { smallBlind: 300, bigBlind: 600, ante: 50, duration: handsMultiplier },
        { smallBlind: 500, bigBlind: 1000, ante: 100, duration: handsMultiplier },
        { smallBlind: 1000, bigBlind: 2000, ante: 200, duration: handsMultiplier },
      ]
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

      <div className="max-w-5xl w-full relative z-10">
        
        {/* Header */}
        <div className="!p-3 text-center mb-24 space-y-4">
          <div className="!p-2 inline-block px-4 py-1.5 rounded-full bg-slate-800/50 border border-slate-700 text-blue-400 text-xs font-bold tracking-widest uppercase mb-4">
            Advanced Simulation Engine
          </div>
          <h1 className="text-6xl md:text-7xl font-black text-transparent bg-clip-text bg-gradient-to-br from-white via-slate-300 to-slate-600 tracking-tighter drop-shadow-sm">
            POKER TRAINER
          </h1>
          <p className="text-lg md:text-xl text-slate-400 font-light max-w-2xl mx-auto leading-relaxed">
            Master No-Limit Texas Hold'em against diverse AI personalities and get real-time feedback on every decision.
          </p>
        </div>

        {/* Modes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 mb-24">
          
          <button 
            onClick={() => setSelectedMode('standard')}
            className={`!p-8 rounded-3xl border-2 transition-all duration-300 text-left flex flex-col h-full group ${
              selectedMode === 'standard' 
                ? 'bg-blue-900/20 border-blue-500 shadow-[0_0_40px_rgba(59,130,246,0.15)] transform -translate-y-2' 
                : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-800/80'
            }`}
          >
            <div className="w-16 h-16 rounded-2xl bg-blue-900/30 flex items-center justify-center text-3xl mb-6 group-hover:scale-110 transition-transform">
              🎮
            </div>
            <h3 className="text-2xl font-bold text-slate-100 mb-3">Tournament</h3>
            <p className="text-slate-400 text-sm leading-relaxed flex-1">
              Play a realistic tournament against AI bots. Review your decisions afterwards in the history log.
            </p>
          </button>

          <button 
            onClick={() => setSelectedMode('interactive')}
            className={`!p-8 rounded-3xl border-2 transition-all duration-300 text-left flex flex-col h-full group ${
              selectedMode === 'interactive' 
                ? 'bg-purple-900/20 border-purple-500 shadow-[0_0_40px_rgba(168,85,247,0.15)] transform -translate-y-2' 
                : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-800/80'
            }`}
          >
            <div className="w-16 h-16 rounded-2xl bg-purple-900/30 flex items-center justify-center text-3xl mb-6 group-hover:scale-110 transition-transform">
              📚
            </div>
            <h3 className="text-2xl font-bold text-slate-100 mb-3">Interactive Training</h3>
            <p className="text-slate-400 text-sm leading-relaxed flex-1">
              Get instant, detailed feedback on every decision you make. Learn optimal play interactively.
            </p>
          </button>

          <button 
            onClick={() => setSelectedMode('assisted')}
            className={`!p-8 rounded-3xl border-2 transition-all duration-300 text-left flex flex-col h-full group ${
              selectedMode === 'assisted' 
                ? 'bg-amber-900/20 border-amber-500 shadow-[0_0_40px_rgba(245,158,11,0.15)] transform -translate-y-2' 
                : 'bg-slate-900/80 border-slate-800 hover:border-slate-600 hover:bg-slate-800/80'
            }`}
          >
            <div className="w-16 h-16 rounded-2xl bg-amber-900/30 flex items-center justify-center text-3xl mb-6 group-hover:scale-110 transition-transform">
              🤝
            </div>
            <h3 className="text-2xl font-bold text-slate-100 mb-3">Assisted Play</h3>
            <p className="text-slate-400 text-sm leading-relaxed flex-1">
              Play a normal tournament but with on-demand hints available. Request help when you're unsure.
            </p>
          </button>

        </div>

        {/* Configuration */}
        <div className={`transition-all duration-500 overflow-hidden ${selectedMode ? 'max-h-[900px] opacity-100 transform translate-y-0' : 'max-h-0 opacity-0 transform translate-y-10'}`}>
          <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800 !p-8 md:!p-12 rounded-3xl shadow-2xl relative overflow-hidden">
            
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 via-purple-500 to-amber-500 opacity-50" />
            
            <h3 className="!p-3 text-xl font-bold text-slate-200 mb-10 flex items-center gap-3">
              <span className="text-blue-500">⚙️</span> Tournament Configuration
            </h3>

            {/* Postflop Trainer Option (Available for Interactive Mode) */}
            {selectedMode === 'interactive' && (
              <div className="!p-2 mb-10 bg-purple-950/40 rounded-2xl p-4 border border-purple-500/30 flex flex-col md:flex-row items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">🎯</span>
                    <h4 className="text-white font-bold text-sm">Postflop Trainer Mode</h4>
                  </div>
                  <p className="text-slate-400 text-xs mt-1">
                    Erhalte automatisch Top 25% Starthände, starte direkt auf dem Flop mit Pot-Chips und resette Stacks jede Hand.
                  </p>
                </div>
                <div className="!p-2 flex bg-slate-950 rounded-xl p-1.5 border border-slate-800 shrink-0">
                  <button
                    onClick={() => setPostflopTrainer(false)}
                    className={`!p-1 px-4 py-2 text-xs font-bold rounded-lg transition-all ${!postflopTrainer ? 'bg-purple-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    Full Game
                  </button>
                  <button
                    onClick={() => setPostflopTrainer(true)}
                    className={`!p-1 px-4 py-2 text-xs font-bold rounded-lg transition-all ${postflopTrainer ? 'bg-purple-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
                  >
                    ⚡ Direkt Flop (Top 25%)
                  </button>
                </div>
              </div>
            )}
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-12 mb-20">
              {/* Players */}
              <div className="space-y-4">
                <label className="!p-2 flex justify-between text-slate-300 text-sm font-semibold">
                  <span>Opponents</span>
                  <span className="text-blue-400">{playerCount - 1} Bots</span>
                </label>
                <input 
                  type="range" 
                  min="2" max="9" 
                  value={playerCount} 
                  onChange={(e) => setPlayerCount(Number(e.target.value))}
                  className="w-full accent-blue-500 h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer"
                />
                <div className="flex justify-between text-xs text-slate-500 font-mono">
                  <span>2 Total</span><span>9 Total</span>
                </div>
              </div>

              {/* Chips */}
              <div className="space-y-4">
                <label className="!p-2 block text-slate-300 text-sm font-semibold">Starting Chips</label>
                <div className="!p-1 flex bg-slate-950 rounded-xl p-2 border border-slate-800 shadow-inner">
                  {[1000, 2000, 5000, 10000].map(val => (
                    <button 
                      key={val}
                      onClick={() => setStartingChips(val)}
                      className={`flex-1 !py-4 text-sm font-bold rounded-lg transition-all ${startingChips === val ? 'bg-slate-700 text-white shadow-md scale-105' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                      {val >= 1000 ? `${val/1000}k` : val}
                    </button>
                  ))}
                </div>
              </div>

              {/* Speed */}
              <div className="space-y-4">
                <label className="!p-2 block text-slate-300 text-sm font-semibold">Blind Speed</label>
                <div className="!p-1 flex bg-slate-950 rounded-xl p-2 border border-slate-800 shadow-inner">
                  {['fast', 'normal', 'slow'].map(val => (
                    <button 
                      key={val}
                      onClick={() => setSpeed(val as 'fast' | 'normal' | 'slow')}
                      className={`flex-1 !py-4 text-sm font-bold capitalize rounded-lg transition-all ${speed === val ? 'bg-slate-700 text-white shadow-md scale-105' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-center launch-game-wrapper">
              <button 
                onClick={handleStart}
                className="bg-blue-600 hover:bg-blue-500 text-white font-black text-xl !px-20 !py-6 rounded-2xl transition-all transform hover:-translate-y-1 hover:shadow-[0_15px_40px_-10px_rgba(37,99,235,0.7)] active:translate-y-0"
              >
                Launch Game
              </button>
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="mt-16 text-center pb-12">
          <button onClick={() => navigate('/review')} className="text-slate-500 hover:text-slate-300 transition-colors text-sm underline underline-offset-4 font-medium tracking-wide">
            View Hand History & Stats
          </button>
        </div>

      </div>
    </div>
  );
};
