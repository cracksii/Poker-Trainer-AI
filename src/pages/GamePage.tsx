import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';
import { PokerTable, getDefaultBetOffsetScales, BetOffset } from '../components/PokerTable';
import { ActionPanel } from '../components/ActionPanel';
import { TournamentInfo } from '../components/TournamentInfo';
import { GameLog } from '../components/GameLog';
import { AnalysisOverlay } from '../components/AnalysisOverlay';
import { LiveAssistant } from '../components/LiveAssistant';

export const GamePage: React.FC = () => {
  const navigate = useNavigate();
  const store = useGameStore();

  // Handle redirect if no active game
  useEffect(() => {
    if (!store.gameMode || !store.handState || !store.tournamentState) {
      navigate('/');
    }
  }, [store.gameMode, store.handState, store.tournamentState, navigate]);

  // Remove GamePage processBotActions loop, it is handled internally by gameStore!

  if (!store.handState || !store.tournamentState) return null;

  const { handState, tournamentState, gameMode, currentAnalysis, liveTip } = store;
  const isTournamentOver = tournamentState.isFinished;

  // Debug: per-player bet chip offset scales (initialized from tuned presets)
  const [betOffsetScales, setBetOffsetScales] = useState<BetOffset[]>(() => 
    getDefaultBetOffsetScales(handState.players.length).map(s => ({ ...s }))
  );

  // Identify Hero strictly and compute Hero-only parameters (so the panel never switches to bot view)
  const hero = handState.players.find(p => p.id === 'human' || p.type === 'human') || handState.players[0];
  const activePlayer = handState.players[handState.activePlayerIndex];
  
  const heroStack = hero ? hero.chips : 0;
  const heroCurrentBet = hero ? hero.currentBet : 0;
  const isHeroFolded = Boolean(hero?.folded);
  const isHeroAllIn = Boolean(hero?.allIn || (hero && hero.chips === 0 && !hero.folded));
  const heroPlacement = tournamentState?.placements?.find(p => p.playerId === 'human');
  const isHeroEliminated = Boolean(
    hero?.isEliminated || 
    (hero && hero.chips <= 0 && handState.phase === 'hand_complete') ||
    Boolean(heroPlacement)
  );
  const heroPlacementPosition = heroPlacement?.position || 
    (typeof store.tournamentHistory?.finalPlacement === 'number' ? store.tournamentHistory.finalPlacement : null);
  const isPlayerTurn = Boolean(store.isPlayerTurn && !isHeroFolded && !isHeroAllIn && !isHeroEliminated);

  const maxBet = Math.max(0, ...handState.players.map(p => p.currentBet));
  const rawToCall = Math.max(0, maxBet - heroCurrentBet);
  // Hero can never call more chips than they actually possess in their stack
  const effectiveToCall = Math.min(heroStack, rawToCall);
  
  // Hero's total maximum bet is their current bet plus remaining chips
  const maxTotalBet = heroCurrentBet + heroStack;
  const canCheck = rawToCall === 0;
  
  // Legal min raise calculation
  const minRaiseDelta = handState.minRaise || handState.bigBlind || 50;
  const legalMinTotalBet = canCheck
    ? Math.min(maxTotalBet, minRaiseDelta)
    : maxBet + minRaiseDelta;
    
  // If Hero doesn't have enough chips to reach legalMinTotalBet, but has more than toCall,
  // Hero's only legal raise is an all-in shove (maxTotalBet).
  const effectiveMinRaise = legalMinTotalBet > maxTotalBet ? maxTotalBet : legalMinTotalBet;
  const minRaise = effectiveMinRaise;
  const maxRaise = maxTotalBet;
  
  const totalPot = handState.pots.reduce((sum, p) => sum + p.amount, 0);

  const handleNextHand = () => {
    if (isHeroEliminated) {
      const savedId = store.leaveTournament(true);
      if (savedId) navigate(`/review/${savedId}`);
      else navigate('/review');
      return;
    }
    store.startNextHand();
  };

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if ((document.documentElement as any).webkitRequestFullscreen) {
        (document.documentElement as any).webkitRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen();
      }
    }
  };

  // Keyboard shortcut listener (Space / Enter / V)
  useEffect(() => {
    if (isTournamentOver || currentAnalysis) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Space' || e.key === ' ' || e.code === 'Enter' || e.key === 'Enter') {
        e.preventDefault();
        
        if (handState?.phase === 'hand_complete') {
          handleNextHand();
        } else {
          // Check if human is folded or eliminated
          const hero = handState?.players.find(p => p.id === 'human');
          if (hero && (hero.folded || hero.isEliminated)) {
             store.skipToHandComplete();
          }
        }
      }
      // Fullscreen toggle with 'V' (F is reserved for Fold)
      if (e.key === 'v' || e.key === 'V') {
        toggleFullscreen();
      }
      // Debug: toggle all-bets display with 'D'
      if (e.key === 'd' || e.key === 'D') {
        useGameStore.setState(s => ({ debugBets: !s.debugBets }));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handState?.phase, isTournamentOver, currentAnalysis, store]);

  return (
    <div className="h-screen w-screen bg-[#0a0a0a] overflow-hidden flex flex-col relative">
      
      {/* Background radial glow based on phase */}
      <div className={`absolute inset-0 pointer-events-none transition-colors duration-1000 opacity-20 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] ${
        handState.phase === 'showdown' ? 'from-blue-900 to-transparent' :
        handState.phase === 'hand_complete' ? 'from-green-900 to-transparent' :
        'from-transparent to-transparent'
      }`} />

      {/* Top Right Controls (Settings, Fullscreen & Leave) */}
      <div className="fixed top-3 right-4 z-40 flex items-center gap-2">
        {/* Settings Button */}
        <button
          onClick={() => setShowSettings(true)}
          title="Turnier-Einstellungen"
          className="bg-gray-900/85 hover:bg-gray-800 text-gray-300 hover:text-white border border-gray-700/60 rounded-lg px-2.5 py-1.5 transition-all shadow-lg flex items-center gap-1.5 text-xs font-semibold backdrop-blur-md cursor-pointer group"
        >
          <span className="text-sm leading-none">⚙️</span>
          <span className="hidden sm:inline">Settings</span>
        </button>

        {/* Fullscreen Toggle Button */}
        <button
          onClick={toggleFullscreen}
          title={isFullscreen ? "Vollbild beenden (Taste V)" : "Vollbildmodus (Taste V)"}
          className="bg-gray-900/85 hover:bg-gray-800 text-gray-300 hover:text-white border border-gray-700/60 rounded-lg px-2.5 py-1.5 transition-all shadow-lg flex items-center gap-1.5 text-xs font-semibold backdrop-blur-md cursor-pointer group"
        >
          {isFullscreen ? (
            <>
              <svg className="w-3.5 h-3.5 text-gray-400 group-hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 9L4 4m0 0h4m-4 0v4m7 7l5 5m0 0h-4m4 0v-4m-7-3l5-5m0 0h-4m4 0v4M9 15l-5 5m0 0h4m-4 0v-4" />
              </svg>
              <span className="hidden sm:inline">Normal</span>
            </>
          ) : (
            <>
              <svg className="w-3.5 h-3.5 text-gray-400 group-hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
              <span className="hidden sm:inline">Vollbild</span>
            </>
          )}
        </button>

        {/* Leave Tournament Button */}
        <button
          onClick={() => setShowExitModal(true)}
          title="Turnier verlassen"
          className="bg-rose-950/70 hover:bg-rose-900 text-rose-300 hover:text-white border border-rose-800/60 rounded-lg px-2.5 py-1.5 transition-all shadow-lg flex items-center gap-1.5 text-xs font-semibold backdrop-blur-md cursor-pointer group"
        >
          <span className="text-sm leading-none">🚪</span>
          <span className="hidden sm:inline">Verlassen</span>
        </button>
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setShowSettings(false)}
        >
          <div 
            className="!p-2 bg-gray-900 border border-gray-700 rounded-2xl shadow-2xl max-w-md w-full p-6 text-white relative animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-800">
              <div className="flex items-center gap-2">
                <span className="text-xl">⚙️</span>
                <h3 className="text-lg font-bold text-white">Turnier-Einstellungen</h3>
              </div>
              <button 
                onClick={() => setShowSettings(false)}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-gray-800 transition-colors cursor-pointer text-lg leading-none"
              >
                ✕
              </button>
            </div>

            <div className="space-y-5 pt-4">
              {/* Bot Speed In-Game */}
              <div className="!p-1">
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-sm font-semibold text-gray-200">
                    Bot-Bedenkzeit (im Spiel)
                  </label>
                  <span className="text-xs font-mono font-bold text-blue-400 bg-blue-950/60 border border-blue-800/60 px-2 py-0.5 rounded">
                    {(store.animationDelay / 1000).toFixed(2)}s ({store.animationDelay}ms)
                  </span>
                </div>
                <input 
                  type="range"
                  min="200"
                  max="3000"
                  step="50"
                  value={store.animationDelay}
                  onChange={(e) => store.setAnimationDelay(parseInt(e.target.value, 10))}
                  className="!m-2 w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                />
                <div className="flex justify-between gap-2 mt-2">
                  <button 
                    onClick={() => store.setAnimationDelay(600)}
                    className={`flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.animationDelay === 600 ? 'bg-blue-900 border-blue-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    0.6s Schnell
                  </button>
                  <button 
                    onClick={() => store.setAnimationDelay(1250)}
                    className={`!p-1 flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.animationDelay === 1250 ? 'bg-blue-900 border-blue-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    1.25s Standard
                  </button>
                  <button 
                    onClick={() => store.setAnimationDelay(2000)}
                    className={`flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.animationDelay === 2000 ? 'bg-blue-900 border-blue-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    2.0s Gemütlich
                  </button>
                </div>
              </div>

              {/* Bot Speed After Fold */}
              <div className="!p-1">
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-sm font-semibold text-gray-200">
                    Bot-Bedenkzeit (nach eigenem Fold)
                  </label>
                  <span className="text-xs font-mono font-bold text-amber-400 bg-amber-950/60 border border-amber-800/60 px-2 py-0.5 rounded">
                    {(store.foldedAnimationDelay / 1000).toFixed(2)}s ({store.foldedAnimationDelay}ms)
                  </span>
                </div>
                <input 
                  type="range"
                  min="100"
                  max="2500"
                  step="50"
                  value={store.foldedAnimationDelay}
                  onChange={(e) => store.setFoldedAnimationDelay(parseInt(e.target.value, 10))}
                  className="!m-2 w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                />
                <div className="flex justify-between gap-2 mt-2">
                  <button 
                    onClick={() => store.setFoldedAnimationDelay(300)}
                    className={`flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.foldedAnimationDelay === 300 ? 'bg-amber-900 border-amber-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    0.3s Turbo
                  </button>
                  <button 
                    onClick={() => store.setFoldedAnimationDelay(1000)}
                    className={`!p-1 flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.foldedAnimationDelay === 1000 ? 'bg-amber-900 border-amber-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    1.0s Standard
                  </button>
                  <button 
                    onClick={() => store.setFoldedAnimationDelay(1500)}
                    className={`flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.foldedAnimationDelay === 1500 ? 'bg-amber-900 border-amber-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    1.5s Gemütlich
                  </button>
                </div>
              </div>

              {/* All-In Reveal Delay */}
              <div className="!p-1">
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-sm font-semibold text-gray-200">
                    All-In Kartenaufdeckung (Delay)
                  </label>
                  <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded">
                    {(store.allInRevealDelay / 1000).toFixed(2)}s ({store.allInRevealDelay}ms)
                  </span>
                </div>
                <input 
                  type="range"
                  min="100"
                  max="2000"
                  step="50"
                  value={store.allInRevealDelay}
                  onChange={(e) => store.setAllInRevealDelay(parseInt(e.target.value, 10))}
                  className="!m-2 w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />
                <div className="flex justify-between gap-2 mt-2">
                  <button 
                    onClick={() => store.setAllInRevealDelay(200)}
                    className={`flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.allInRevealDelay === 200 ? 'bg-emerald-900 border-emerald-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    0.2s Schnell
                  </button>
                  <button 
                    onClick={() => store.setAllInRevealDelay(500)}
                    className={`!p-1 flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.allInRevealDelay === 500 ? 'bg-emerald-900 border-emerald-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    0.5s Empfohlen
                  </button>
                  <button 
                    onClick={() => store.setAllInRevealDelay(1000)}
                    className={`flex-1 py-1 text-xs font-semibold rounded border transition-colors ${
                      store.allInRevealDelay === 1000 ? 'bg-emerald-900 border-emerald-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                    }`}
                  >
                    1.0s Dramatisch
                  </button>
                </div>
              </div>

              {/* Vollbild Toggle in Settings */}
              <div className="pt-3 border-t border-gray-800 flex items-center justify-between">
                <div>
                  <span className="text-sm font-semibold text-gray-200 block">Vollbildmodus</span>
                  <span className="text-xs text-gray-500">Shortcut: Taste V</span>
                </div>
                <button
                  onClick={toggleFullscreen}
                  className="!p-1 px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-lg text-xs font-semibold border border-gray-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isFullscreen ? 'Normalansicht' : 'Vollbild aktivieren'}
                </button>
              </div>

              {/* Leave Tournament in Settings */}
              <div className="pt-3 border-t border-gray-800 flex items-center justify-between">
                <div>
                  <span className="text-sm font-semibold text-rose-400 block">Turnier beenden</span>
                  <span className="text-xs text-gray-500">Hände werden gespeichert</span>
                </div>
                <button
                  onClick={() => {
                    setShowSettings(false);
                    setShowExitModal(true);
                  }}
                  className="!p-1 px-3 py-1.5 bg-rose-950/80 hover:bg-rose-900 text-rose-300 hover:text-white rounded-lg text-xs font-semibold border border-rose-800 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  🚪 Verlassen
                </button>
              </div>

              {/* Shortcuts Legend */}
              <div className="bg-black/40 rounded-xl p-3 border border-gray-800/80 text-xs space-y-1.5">
                <span className="font-bold text-gray-400 block text-[11px] uppercase tracking-wider">Tastenbelegung:</span>
                <div className="!p-1 grid grid-cols-2 gap-x-3 gap-y-1 text-gray-300 font-mono text-[11px]">
                  <div><kbd className="!p-0.5 bg-gray-800 border border-gray-700 px-1 rounded text-white">F</kbd> = Fold</div>
                  <div><kbd className="!p-0.5 bg-gray-800 border border-gray-700 px-1 rounded text-white">C</kbd> = Check / Call</div>
                  <div><kbd className="!p-0.5 bg-gray-800 border border-gray-700 px-1 rounded text-white">R</kbd> = Raise / Bet</div>
                  <div><kbd className="!p-0.5 bg-gray-800 border border-gray-700 px-1 rounded text-white">V</kbd> = Vollbild</div>
                  <div className="col-span-2"><kbd className="!p-0.5 bg-gray-800 border border-gray-700 px-1 rounded text-white">Space</kbd> = Nächste Hand / Skip (40ms)</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Exit Confirmation Modal */}
      {showExitModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setShowExitModal(false)}
        >
          <div 
            className="bg-gray-900 border border-gray-700 rounded-3xl shadow-2xl max-w-lg w-full !p-6 text-white relative animate-in fade-in zoom-in-95 duration-150 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 pb-3 border-b border-gray-800">
              <div className="w-10 h-10 rounded-xl bg-rose-950/80 border border-rose-800/80 flex items-center justify-center text-xl">
                {isHeroEliminated ? '💀' : '🚪'}
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">
                  {isHeroEliminated ? 'Turnier beendet' : 'Turnier verlassen?'}
                </h3>
                <p className="text-xs text-gray-400">
                  {isHeroEliminated 
                    ? (heroPlacementPosition ? `Du hast den ${heroPlacementPosition}. Platz belegt.` : 'Du bist aus dem Turnier ausgeschieden.')
                    : store.tournamentHistory?.hands && store.tournamentHistory.hands.length > 0
                    ? `${store.tournamentHistory.hands.length} gespielte Hände in dieser Session.`
                    : 'Das aktuelle Spiel wird beendet.'}
                </p>
              </div>
            </div>

            <p className="text-sm text-gray-300 leading-relaxed">
              {isHeroEliminated 
                ? 'Dein Turnier ist beendet. Klicke auf Speichern, um alle Hände und deine Statistiken in der Review- & Analytics-Ansicht zu analysieren.'
                : 'Möchtest du das laufende Spiel wirklich vorzeitig verlassen? Nicht beendete Runden werden nur gespeichert, wenn du auf Speichern & Direkt zum Review klickst. Beim Verlassen ohne Speichern wird die Runde verworfen.'}
            </p>

            <div className="space-y-2.5 pt-2">
              {store.tournamentHistory?.hands && store.tournamentHistory.hands.length > 0 && (
                <button
                  onClick={() => {
                    const savedId = store.leaveTournament(true);
                    setShowExitModal(false);
                    if (savedId) {
                      navigate(`/review/${savedId}`);
                    } else {
                      navigate('/review');
                    }
                  }}
                  className="w-full !py-3 !px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-950/50"
                >
                  <span>📊 Speichern & Direkt zum Review</span>
                  <span>→</span>
                </button>
              )}

              <button
                onClick={() => {
                  store.leaveTournament(false);
                  setShowExitModal(false);
                  navigate('/');
                }}
                className="w-full !py-3 !px-4 bg-gray-800 hover:bg-gray-700 text-gray-200 hover:text-white font-bold text-sm rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer border border-gray-700"
              >
                <span>🏠 Ohne Speichern zum Hauptmenü</span>
              </button>

              <button
                onClick={() => setShowExitModal(false)}
                className="w-full !py-2.5 !px-4 bg-transparent hover:bg-gray-800/50 text-gray-400 hover:text-gray-200 font-semibold text-xs rounded-xl transition-all cursor-pointer"
              >
                Abbrechen & Weiterspielen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Bar */}
      <TournamentInfo 
        tournamentState={tournamentState}
        players={handState.players}
        handNumber={handState.handNumber}
      />

      {/* Left Log */}
      <GameLog logs={store.gameLog} />

      {/* Live Assistant (Assisted Mode) */}
      {gameMode === 'assisted' && (
        <LiveAssistant tip={liveTip} onClose={() => { /* maybe add a clearTip action in store */ }} />
      )}

      {/* Main Table Area */}
      <div className="flex-1 flex items-center justify-center p-8 mt-12 pb-40 md:pb-48">
        <PokerTable
          players={store.debugBets ? handState.players.map(p => ({ ...p, currentBet: 1000, folded: false })) : handState.players}
          communityCards={handState.communityCards}
          pots={handState.pots}
          dealerIndex={handState.dealerIndex}
          activePlayerIndex={handState.activePlayerIndex}
          showAllCards={
            handState.phase === 'showdown' || 
            handState.phase === 'hand_complete' ||
            (
              // Face-up runout: only after all-in bets have been fully called/settled (currentBet === 0)
              handState.players.filter(p => !p.isEliminated && !p.folded).length >= 2 &&
              handState.players.filter(p => !p.isEliminated && !p.folded && !p.allIn && p.chips > 0).length <= 1 &&
              handState.players.some(p => p.allIn) &&
              Math.max(...handState.players.map(p => p.currentBet)) === 0
            )
          }
          betOffsetScales={store.debugBets ? betOffsetScales : undefined}
        />
      </div>

      {/* Debug Slider Panel */}
      {store.debugBets && (
        <div className="fixed top-14 right-2 z-50 bg-gray-900/95 border border-red-500 rounded-xl shadow-2xl backdrop-blur-md" style={{ width: '280px', maxHeight: '80vh', overflowY: 'auto', padding: '12px' }}>
          <div className="flex justify-between items-center mb-3">
            <span className="text-red-400 font-bold text-sm">🔧 Bet Offset Tuner</span>
            <button 
              onClick={() => {
                console.log('betOffsetScales:', JSON.stringify(betOffsetScales, null, 2));
                alert('Scales logged to console!\n' + betOffsetScales.map((s, i) => `P${i}: dx=${s.dx} dy=${s.dy}`).join('\n'));
              }}
              className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-2 py-1 rounded cursor-pointer"
            >
              📋 Export
            </button>
          </div>
          
          {handState.players.map((p, i) => {
            const s = betOffsetScales[i] || { x: 1, y: 1 };
            return (
              <div key={i} className="mb-3 bg-black/40 rounded-lg" style={{ padding: '8px' }}>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-white text-xs font-bold">{p.name} (P{i})</span>
                  <span className="text-gray-400 text-[10px] font-mono">dx:{s.dx} dy:{s.dy}</span>
                </div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-gray-500 text-[10px] w-4">dX</span>
                  <input 
                    type="range" 
                    min="-250" max="250" step="1"
                    value={s.dx}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setBetOffsetScales(prev => prev.map((old, idx) => idx === i ? { ...old, dx: val } : old));
                    }}
                    className="flex-1 h-2 accent-red-500 cursor-pointer"
                  />
                </div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-gray-500 text-[10px] w-4">dY</span>
                  <input 
                    type="range" 
                    min="-250" max="250" step="1"
                    value={s.dy}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setBetOffsetScales(prev => prev.map((old, idx) => idx === i ? { ...old, dy: val } : old));
                    }}
                    className="flex-1 h-2 accent-blue-500 cursor-pointer"
                  />
                </div>
              </div>
            );
          })}
          
          <div className="text-gray-500 text-[10px] text-center mt-1">Press D to close</div>
        </div>
      )}

      {/* Hand Complete Overlay has been removed to skip immediately to next hand! */}

      {/* Interactive Mode Analysis */}
      {currentAnalysis && (
        <AnalysisOverlay 
          analysis={currentAnalysis} 
          onContinue={() => {
              useGameStore.setState({ currentAnalysis: null, isPaused: false, preDecisionHandState: null });
              if (handState.phase === 'hand_complete') {
                if (handState.winners && (!store.showdownResults || store.showdownResults.length === 0)) {
                  useGameStore.setState({ showdownResults: handState.winners as any, isHandInProgress: false });
                }
              } else {
                store.processBotActions();
              }
          }} 
          onUndo={store.undoPlayerAction}
        />
      )}

      {/* Hand Complete Button & Keyboard Shortcut Hint */}
      {handState.phase === 'hand_complete' && !isTournamentOver && !currentAnalysis && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50">
          {isHeroEliminated ? (
            <button
              onClick={handleNextHand}
              className="!px-8 !py-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-lg rounded-2xl shadow-2xl transition-all transform hover:scale-105 active:scale-95 flex items-center gap-3 cursor-pointer"
            >
              <span>💀 Ausgeschieden ({heroPlacementPosition ? `${heroPlacementPosition}. Platz` : 'Ergebnis'}) – Zur Analyse</span>
              <span className="!p-1 text-xs bg-emerald-950/80 px-2.5 py-1 rounded-md border border-emerald-400/40 text-emerald-200 font-mono uppercase tracking-wider">
                Space / Enter ↵
              </span>
            </button>
          ) : (
            <button
              onClick={handleNextHand}
              className="!px-8 !py-4 bg-green-600 hover:bg-green-500 text-white font-black text-lg rounded-2xl shadow-2xl transition-all transform hover:scale-105 active:scale-95 flex items-center gap-3 cursor-pointer"
            >
              <span>Nächste Hand spielen</span>
              <span className="!p-1 text-xs bg-green-900/80 px-2.5 py-1 rounded-md border border-green-400/40 text-green-200 font-mono uppercase tracking-wider">
                Space / Enter ↵
              </span>
            </button>
          )}
        </div>
      )}

      {/* Tournament Over Modal */}
      {isTournamentOver && (
        <div className="absolute inset-0 bg-black/90 z-50 flex items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-700 p-10 rounded-3xl shadow-2xl max-w-lg w-full text-center flex flex-col items-center">
            <div className="text-6xl mb-6">🏆</div>
            <h2 className="text-4xl font-black text-white mb-2 uppercase">Tournament Over</h2>
            
            {tournamentState.placements && tournamentState.placements.length > 0 && (
              <div className="my-8 w-full bg-black/50 rounded-xl p-6 border border-gray-800">
                <span className="text-gray-400 text-sm uppercase tracking-widest block mb-2">Your Result</span>
                <div className="text-5xl font-black text-yellow-500">
                  {tournamentState.placements.find(p => p.playerId === 'human')?.position === 1 ? '1st Place!' : 
                   `${tournamentState.placements.find(p => p.playerId === 'human')?.position}th Place`}
                </div>
              </div>
            )}

            <div className="flex gap-4 w-full">
              <button 
                onClick={() => { store.reset(); navigate('/'); }}
                className="flex-1 bg-gray-700 hover:bg-gray-600 text-white font-bold py-4 rounded-xl transition-colors"
              >
                Main Menu
              </button>
              <button 
                onClick={() => { store.reset(); navigate('/review'); }}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-bold py-4 rounded-xl transition-colors"
              >
                Review Hands
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Action Panel */}
      {handState.phase !== 'hand_complete' && !isTournamentOver && (
        <ActionPanel 
          isPlayerTurn={isPlayerTurn}
          toCall={effectiveToCall}
          rawToCall={rawToCall}
          minRaise={minRaise}
          maxRaise={maxRaise}
          potSize={totalPot}
          smallBlind={handState.smallBlind || tournamentState.config.blindLevels[tournamentState.currentLevelIndex]?.smallBlind || 25}
          playerStack={heroStack}
          activePlayerName={activePlayer?.name}
          isHeroFolded={isHeroFolded}
          isHeroAllIn={isHeroAllIn}
          isHeroEliminated={isHeroEliminated}
          onAction={store.handlePlayerAction}
          onSkip={() => store.skipToHandComplete()}
          onRequestTip={store.requestLiveTip}
          showTipButton={gameMode === 'assisted'}
        />
      )}
    </div>
  );
};
