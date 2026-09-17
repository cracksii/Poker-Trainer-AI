import { create } from 'zustand';
import { 
  GameMode, HandState, TournamentState, TournamentConfig, 
  DecisionAnalysis, ActionType, HandSnapshot, 
  TournamentHistory, DecisionRecord, Player, BotStyle, HandEvaluation, AnalysisContext 
} from '../types/index';
import { TournamentManager } from '../engine/tournament';
import { BOT_PROFILES, getRandomBotNames } from '../bots/profiles';
import { makeBotDecision } from '../bots/decisionEngine';
import { evaluateDecision } from '../analysis/decisionEvaluator';
import { calculatePlayerPosition } from '../analysis/preflopMatrix';
import { 
  saveTournamentHistory, loadTournamentHistories, deleteTournamentHistory, generateTournamentId 
} from './handHistory';

export interface ShowdownResult {
  playerId: string;
  amount: number;
  handEval?: HandEvaluation;
}

export interface LiveTip {
  recommendedAction: ActionType;
  recommendedAmount: number;
  tip: string;
  reasoning: string[];
}

export interface GameStore {
  // Game state
  gameMode: GameMode | null;
  handState: HandState | null;
  tournamentState: TournamentState | null;
  tournamentConfig: TournamentConfig | null;
  
  // UI state
  isPlayerTurn: boolean;
  showdownResults: ShowdownResult[] | null;
  currentAnalysis: DecisionAnalysis | null;
  liveTip: LiveTip | null;
  gameLog: string[];
  isHandInProgress: boolean;
  isPaused: boolean;
  isProcessingBots: boolean;
  isSkipping: boolean;
  animationDelay: number;
  foldedAnimationDelay: number;
  allInRevealDelay: number;
  
  // Undo state
  preDecisionHandState: HandState | null;

  // History & review
  savedTournaments: TournamentHistory[];
  tournamentHistory: TournamentHistory | null;
  currentHandSnapshot: Partial<HandSnapshot>;
  debugBets: boolean;

  // Actions
  startTournament: (config: TournamentConfig, mode: GameMode) => void;
  startNextHand: () => void;
  handlePlayerAction: (action: ActionType, amount?: number) => void;
  undoPlayerAction: () => void;
  processBotActions: () => Promise<void>;
  requestLiveTip: () => void;
  
  // Review
  loadSavedTournaments: () => void;
  
  skipToHandComplete: () => void;
  leaveTournament: (shouldSave?: boolean) => string | null;
  // Utility
  addLog: (message: string) => void;
  reset: () => void;
  setAnimationDelay: (ms: number) => void;
  setFoldedAnimationDelay: (ms: number) => void;
  setAllInRevealDelay: (ms: number) => void;
}

let manager: TournamentManager | null = null;

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const getInitialDelay = (key: string, defaultVal: number): number => {
  try {
    const v = localStorage.getItem(key);
    if (v) {
      const parsed = parseInt(v, 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
  } catch (e) {}
  return defaultVal;
};

export const useGameStore = create<GameStore>((set, get) => ({
  gameMode: null,
  handState: null,
  tournamentState: null,
  tournamentConfig: null,
  
  isPlayerTurn: false,
  showdownResults: null,
  currentAnalysis: null,
  liveTip: null,
  gameLog: [],
  isHandInProgress: false,
  isPaused: false,
  isProcessingBots: false,
  isSkipping: false,
  debugBets: false,
  animationDelay: getInitialDelay('poker_animation_delay', 1250),
  foldedAnimationDelay: getInitialDelay('poker_folded_delay', 1000),
  allInRevealDelay: getInitialDelay('poker_allin_delay', 500),
  
  currentHandSnapshot: {},
  tournamentHistory: null,
  savedTournaments: [],
  preDecisionHandState: null,

  setAllInRevealDelay: (ms) => {
    try { localStorage.setItem('poker_allin_delay', ms.toString()); } catch (e) {}
    set({ allInRevealDelay: ms });
  },

  startTournament: (config, mode) => {
    manager = new TournamentManager(config);
    
    const human: Player = {
      id: 'human',
      name: 'You',
      type: 'human',
      chips: config.startingChips,
      holeCards: [],
      folded: false,
      allIn: false,
      currentBet: 0,
      seatIndex: 0,
      isEliminated: false
    };
    
    const botNames = getRandomBotNames(config.playerCount - 1);
    const botStyles: BotStyle[] = ['rock', 'shark', 'lag', 'calling_station', 'balanced'];
    
    const bots: Player[] = botNames.map((name, i) => {
      const style = botStyles[Math.floor(Math.random() * botStyles.length)];
      return {
        id: `bot_${i+1}`,
        name,
        type: 'bot',
        chips: config.startingChips,
        holeCards: [],
        folded: false,
        allIn: false,
        currentBet: 0,
        seatIndex: i + 1,
        isEliminated: false,
        botStyle: style,
        botStrength: Math.floor(Math.random() * 3) + 2
      };
    });
    
    const players = [human, ...bots];
    manager.startTournament(players);
    
    const history: TournamentHistory = {
      id: generateTournamentId(),
      date: new Date().toISOString(),
      mode,
      config,
      hands: [],
      finalPlacement: 0,
      playerDecisions: []
    };
    
    set({
      gameMode: mode,
      tournamentConfig: config,
      tournamentState: { ...manager.state },
      tournamentHistory: history,
      gameLog: ['Tournament started.']
    });
    
    get().startNextHand();
  },

  startNextHand: () => {
    if (!manager) return;
    
    set({ showdownResults: null, currentAnalysis: null, liveTip: null, isSkipping: false });
    
    manager.startNextHand();
    const handState = manager.currentGame?.state;
    const tournamentState = manager.state;
    
    if (tournamentState.isFinished) {
      set({ 
        tournamentState: { ...tournamentState },
        handState: handState ? { ...handState } : null,
        isHandInProgress: false,
        isPlayerTurn: false 
      });
      get().addLog('Tournament finished!');
      
      const history = get().tournamentHistory;
      if (history) {
        history.finalPlacement = tournamentState.placements.find(p => p.playerId === 'human')?.position || 0;
        saveTournamentHistory(history);
        get().loadSavedTournaments();
      }
      return;
    }
    
    if (handState) {
      const snapshot: Partial<HandSnapshot> = {
        handNumber: handState.handNumber,
        players: handState.players.map(p => ({
          id: p.id, name: p.name, chips: p.chips, holeCards: [...p.holeCards], botStyle: p.botStyle, isEliminated: p.isEliminated
        })),
        communityCards: [],
        pots: [],
        actions: [[], [], [], []],
        dealerIndex: handState.dealerIndex,
        blindLevel: tournamentState.config.blindLevels[tournamentState.currentLevelIndex],
        winners: []
      };
      
      set({ 
        handState: { ...handState }, 
        tournamentState: { ...tournamentState },
        currentHandSnapshot: snapshot,
        isHandInProgress: true,
        isPlayerTurn: false
      });
      
      get().addLog(`Hand #${handState.handNumber} started. Level ${tournamentState.currentLevelIndex + 1}.`);
      
      const activePlayer = handState.players[handState.activePlayerIndex];
      if (activePlayer && activePlayer.type === 'human' && !activePlayer.isEliminated && !activePlayer.folded && !activePlayer.allIn && activePlayer.chips > 0) {
        set({ isPlayerTurn: true });
        if (get().gameMode === 'assisted') {
          get().requestLiveTip();
        }
      } else {
        set({ isPlayerTurn: false });
        get().processBotActions();
      }
    }
  },

  handlePlayerAction: (action, amount = 0) => {
    if (!manager || !manager.currentGame) return;
    const engine = manager.currentGame;
    const handState = engine.state;
    const mode = get().gameMode;
    
    const activePlayer = handState.players[handState.activePlayerIndex];
    if (activePlayer.type !== 'human') return;

    const playerPos = calculatePlayerPosition(
      handState.dealerIndex,
      handState.activePlayerIndex,
      handState.players.length
    );
    const validActions = engine.getValidActions(activePlayer.id);
    const canRaise = validActions.includes('raise') || validActions.includes('bet');

    const context: AnalysisContext = {
      holeCards: activePlayer.holeCards,
      communityCards: handState.communityCards,
      pot: handState.pots.reduce((sum, p) => sum + p.amount, 0) + handState.players.reduce((sum, p) => sum + p.currentBet, 0),
      toCall: Math.max(...handState.players.map(p => p.currentBet)) - activePlayer.currentBet,
      playerChips: activePlayer.chips,
      opponentCount: handState.players.filter(p => !p.isEliminated && !p.folded && p.id !== activePlayer.id).length,
      position: playerPos,
      street: handState.currentStreet,
      actions: handState.actions,
      blindLevel: manager.state.config.blindLevels[manager.state.currentLevelIndex],
      validActions,
      canRaise
    };
    
    const analysis = evaluateDecision(context, { action, amount });

    const decisionRecord: DecisionRecord = {
      handNumber: handState.handNumber,
      street: handState.currentStreet,
      action: { playerId: 'human', action, amount, timestamp: Date.now() },
      gameState: {
        communityCards: [...handState.communityCards],
        holeCards: [...activePlayer.holeCards],
        pot: context.pot,
        playerChips: activePlayer.chips,
        toCall: context.toCall,
        activePlayers: context.opponentCount + 1,
        position: playerPos
      },
      analysis
    };

    const history = get().tournamentHistory;
    if (history) {
      if (!history.playerDecisions) history.playerDecisions = [];
      history.playerDecisions.push(decisionRecord);
      set({ tournamentHistory: history });
    }

    const preDecisionSnapshot = JSON.parse(JSON.stringify(engine.state));
    const success = engine.handleAction('human', action, amount);
    
    if (success) {
      const logMsg = amount > 0 ? `You ${action} ${amount}` : `You ${action}`;
      get().addLog(logMsg);
      
      const isHandComplete = handState.phase === 'hand_complete';
      const showdownResults = isHandComplete ? (handState.winners || []) : null;

      set({ 
        handState: { ...handState }, 
        currentAnalysis: mode === 'interactive' ? analysis : null, 
        liveTip: null, 
        isPlayerTurn: false,
        preDecisionHandState: preDecisionSnapshot,
        ...(isHandComplete ? { 
          showdownResults: showdownResults as any, 
          isHandInProgress: false,
          isSkipping: false
        } : {})
      });
      
      const snap = get().currentHandSnapshot;
      if (snap && snap.actions) {
         snap.actions = JSON.parse(JSON.stringify(handState.actions));
         set({ currentHandSnapshot: snap });
      }

      if (isHandComplete && showdownResults) {
        const winStrs = showdownResults.map(w => {
          const p = handState.players.find(pl => pl.id === w.playerId);
          return p ? `${p.name} won $${w.amount}` : '';
        }).filter(s => s).join(', ');
        get().addLog(`Hand finished. ${winStrs}`);

        const currentHistory = get().tournamentHistory;
        if (currentHistory && snap) {
          snap.communityCards = [...handState.communityCards];
          snap.pots = JSON.parse(JSON.stringify(handState.pots));
          snap.winners = JSON.parse(JSON.stringify(handState.winners || []));
          snap.players = handState.players.map(p => ({
            id: p.id,
            name: p.name,
            chips: p.chips,
            holeCards: [...p.holeCards],
            botStyle: p.botStyle
          }));
          snap.actions = JSON.parse(JSON.stringify(handState.actions));
          
          const completedSnap = snap as HandSnapshot;
          const existingIdx = currentHistory.hands.findIndex(h => h.handNumber === completedSnap.handNumber);
          if (existingIdx >= 0) {
            currentHistory.hands[existingIdx] = completedSnap;
          } else {
            currentHistory.hands.push(completedSnap);
          }
          currentHistory.hands.sort((a, b) => a.handNumber - b.handNumber);
          set({ tournamentHistory: currentHistory });
        }
      }

      if (!isHandComplete) {
        if (mode === 'interactive') {
          set({ isPaused: true });
        } else {
          get().processBotActions();
        }
      }
    }
  },

  undoPlayerAction: () => {
    const snapshot = get().preDecisionHandState;
    if (!snapshot || !manager || !manager.currentGame) return;

    manager.currentGame.state = JSON.parse(JSON.stringify(snapshot));
    
    // Remove recorded hand from history if it completed prior to undo
    const history = get().tournamentHistory;
    if (history) {
      if (history.hands && history.hands.length > 0) {
        const lastHand = history.hands[history.hands.length - 1];
        if (lastHand.handNumber === snapshot.handNumber) {
          history.hands.pop();
        }
      }
      if (history.playerDecisions && history.playerDecisions.length > 0) {
        history.playerDecisions.pop();
      }
      set({ tournamentHistory: history });
    }

    set({
      handState: { ...manager.currentGame.state },
      currentAnalysis: null,
      showdownResults: null,
      isHandInProgress: true,
      isPaused: false,
      isPlayerTurn: true,
      isSkipping: false,
      preDecisionHandState: null
    });
    get().addLog('Entscheidung zurückgesetzt. Treffe deine Aktion neu.');
  },

  processBotActions: async () => {
    if (!manager || !manager.currentGame || get().isPaused || get().isProcessingBots) return;
    set({ isProcessingBots: true });
    
    const engine = manager.currentGame;
    let handState = engine.state;
    
    try {
      let loopCount = 0;
      const MAX_LOOPS = 60;
      
      while (handState.phase !== 'hand_complete' && loopCount < MAX_LOOPS) {
        loopCount++;
        if (engine.isAllInRunout()) {
          const runoutDelay = get().isSkipping ? 40 : get().allInRevealDelay;
          if (runoutDelay > 0) {
            await delay(runoutDelay);
          }
          const hasMore = engine.dealNextRunoutStreet();
          set({ handState: { ...engine.state } });
          handState = engine.state;
          if (!hasMore) {
            break;
          }
          continue;
        }

        const activePlayer = handState.players[handState.activePlayerIndex];
        
        // Safety guard: If active player is eliminated, folded, all-in, or broke, they cannot act!
        if (!activePlayer || activePlayer.isEliminated || activePlayer.folded || activePlayer.allIn || activePlayer.chips <= 0) {
          if (engine.isRoundComplete()) {
            engine.advanceToNextStreet();
            set({ handState: { ...engine.state } });
            handState = engine.state;
            continue;
          } else {
            const nextIdx = engine.getNextActiveIndex(handState.activePlayerIndex);
            if (nextIdx === handState.activePlayerIndex) {
              engine.advanceToNextStreet();
              set({ handState: { ...engine.state } });
              handState = engine.state;
              continue;
            }
            handState.activePlayerIndex = nextIdx;
            continue;
          }
        }
        
        if (activePlayer.type === 'human') {
          set({ isPlayerTurn: true });
          if (get().gameMode === 'assisted') {
            get().requestLiveTip();
          }
          return;
        }
        
        const hero = handState.players.find(p => p.id === 'human');
        const heroFolded = hero ? (hero.folded || hero.isEliminated) : false;
        // Pacing: configurable foldedAnimationDelay (default 1000ms), animationDelay (default 1250ms), or 40ms on skip
        const currentDelay = get().isSkipping ? 40 : (heroFolded ? get().foldedAnimationDelay : get().animationDelay);
        
        if (currentDelay > 0) {
          await delay(currentDelay);
        }
        
        const validActions = engine.getValidActions(activePlayer.id);
        if (validActions.length === 0) {
          if (engine.isRoundComplete()) {
            engine.advanceToNextStreet();
          } else {
            engine.state.activePlayerIndex = engine.getNextActiveIndex(engine.state.activePlayerIndex);
          }
          set({ handState: { ...engine.state } });
          handState = engine.state;
          continue;
        }

        const profile = BOT_PROFILES[activePlayer.botStyle || 'balanced'];
        const decision = makeBotDecision(activePlayer, handState, profile, activePlayer.botStrength || 3);
        
        let actionToExecute = decision.action;
        let amountToExecute = decision.amount;

        // Ensure chosen action is strictly within validActions
        if (!validActions.includes(actionToExecute)) {
          if (validActions.includes('check')) {
            actionToExecute = 'check';
            amountToExecute = 0;
          } else if (validActions.includes('call')) {
            actionToExecute = 'call';
            const maxBet = Math.max(...engine.state.players.map(p => p.currentBet));
            amountToExecute = Math.min(activePlayer.chips, maxBet - activePlayer.currentBet);
          } else if (validActions.includes('fold')) {
            actionToExecute = 'fold';
            amountToExecute = 0;
          } else {
            actionToExecute = validActions[0];
            amountToExecute = 0;
          }
        }

        const success = engine.handleAction(activePlayer.id, actionToExecute, amountToExecute);
        if (!success) {
          console.warn(`Action ${actionToExecute} failed for ${activePlayer.name}. Falling back.`);
          const fallback = validActions.includes('check') ? 'check' : (validActions.includes('call') ? 'call' : 'fold');
          const fallbackSuccess = engine.handleAction(activePlayer.id, fallback, 0);
          if (fallbackSuccess) {
            actionToExecute = fallback;
            amountToExecute = 0;
          } else {
            if (engine.isRoundComplete()) {
              engine.advanceToNextStreet();
            } else {
              engine.state.activePlayerIndex = engine.getNextActiveIndex(engine.state.activePlayerIndex);
            }
          }
        }
        
        const logMsg = amountToExecute > 0 ? `${activePlayer.name} ${actionToExecute}s ${amountToExecute}` : `${activePlayer.name} ${actionToExecute}s`;
        get().addLog(logMsg);
        
        set({ handState: { ...engine.state } });
        handState = engine.state;
        
        const snap = get().currentHandSnapshot;
        if (snap && snap.actions) {
           snap.actions = JSON.parse(JSON.stringify(handState.actions));
           set({ currentHandSnapshot: snap });
        }
      }

      // Safety check: if hand is in showdown or community cards are complete, determine winners
      if (handState.phase === 'showdown' || (handState.phase !== 'hand_complete' && (engine.state.communityCards.length >= 5 || loopCount >= MAX_LOOPS))) {
        engine.determineWinners();
        set({ handState: { ...engine.state } });
        handState = engine.state;
      }
    } catch (err) {
      console.error("Error in processBotActions:", err);
      get().addLog(`Error processing bots: ${err}`);
      // Safety recovery: force winner determination to prevent freeze
      try {
        engine.determineWinners();
        set({ handState: { ...engine.state } });
        handState = engine.state;
      } catch (recoveryErr) {
        console.error("Recovery failed:", recoveryErr);
      }
    } finally {
      set({ isProcessingBots: false });
    }
    
    if (handState && handState.phase === 'hand_complete') {
      if (manager) {
        manager.eliminatePlayers();
      }
      const tournamentState = manager?.state || get().tournamentState;
      const showdownResults = handState.winners || [];
      
      const hero = handState.players.find(p => p.id === 'human');
      const heroPlacement = tournamentState?.placements.find(p => p.playerId === 'human');
      const isHeroBusted = hero ? (hero.chips <= 0 || hero.isEliminated) : false;
      
      set({ 
         handState: { ...handState }, 
         tournamentState: tournamentState ? { ...tournamentState } : null,
         isHandInProgress: false,
         isPlayerTurn: false,
         isSkipping: false,
         showdownResults: showdownResults as any
      });
      
      const winStrs = showdownResults.map(w => {
        const p = handState.players.find(pl => pl.id === w.playerId);
        return p ? `${p.name} won $${w.amount}` : '';
      }).filter(s => s).join(', ');
      get().addLog(`Hand finished. ${winStrs}`);
      
      const history = get().tournamentHistory;
      const snap = get().currentHandSnapshot as HandSnapshot;
      if (history && snap) {
           snap.communityCards = [...handState.communityCards];
           snap.pots = JSON.parse(JSON.stringify(handState.pots));
           snap.winners = JSON.parse(JSON.stringify(handState.winners || []));
           snap.players = handState.players.map(p => ({
             id: p.id,
             name: p.name,
             chips: p.chips,
             holeCards: [...p.holeCards],
             botStyle: p.botStyle,
             isEliminated: p.isEliminated
           }));
           snap.actions = JSON.parse(JSON.stringify(handState.actions));
           
           const existingIdx = history.hands.findIndex(h => h.handNumber === snap.handNumber);
           if (existingIdx >= 0) {
             history.hands[existingIdx] = snap;
           } else {
             history.hands.push(snap);
           }
           history.hands.sort((a, b) => a.handNumber - b.handNumber);
           
           // If hero busted in this hand, update placement immediately
           if (isHeroBusted || heroPlacement) {
             history.isDNF = false;
             if (heroPlacement) {
               history.finalPlacement = heroPlacement.position;
             } else {
               const remainingWithChips = handState.players.filter(p => !p.isEliminated && p.chips > 0 && p.id !== 'human').length;
               history.finalPlacement = remainingWithChips + 1;
             }
             saveTournamentHistory(history);
             get().loadSavedTournaments();
           }
           
           set({ tournamentHistory: history });
      }
    }
  },

  requestLiveTip: () => {
    if (!manager || !manager.currentGame) return;
    const handState = manager.currentGame.state;
    const activePlayer = handState.players[handState.activePlayerIndex];
    
    if (activePlayer.type !== 'human') return;
    
    const playerPos = calculatePlayerPosition(
      handState.dealerIndex,
      handState.activePlayerIndex,
      handState.players.length
    );
    const validActions = manager.currentGame.getValidActions(activePlayer.id);
    const canRaise = validActions.includes('raise') || validActions.includes('bet');

    const context: AnalysisContext = {
      holeCards: activePlayer.holeCards,
      communityCards: handState.communityCards,
      pot: handState.pots.reduce((sum, p) => sum + p.amount, 0) + handState.players.reduce((sum, p) => sum + p.currentBet, 0),
      toCall: Math.max(...handState.players.map(p => p.currentBet)) - activePlayer.currentBet,
      playerChips: activePlayer.chips,
      opponentCount: handState.players.filter(p => !p.isEliminated && !p.folded && p.id !== activePlayer.id).length,
      position: playerPos,
      street: handState.currentStreet,
      actions: handState.actions,
      blindLevel: manager.state.config.blindLevels[manager.state.currentLevelIndex],
      validActions,
      canRaise
    };
    
    // In assisted mode, we just want to know the EV and best play (pass a dummy action)
    const analysis = evaluateDecision(context, { action: 'fold', amount: 0 });
    
    // Transform to liveTip format but include the full analysis object
    set({ liveTip: { 
      recommendedAction: analysis.optimalAction, 
      recommendedAmount: analysis.optimalAmount || 0, 
      reasoning: analysis.explanation,
      analysis: analysis // Add full analysis for the Kontrollzentrale
    } as any });
  },

  loadSavedTournaments: () => {
    const saved = loadTournamentHistories();
    set({ savedTournaments: saved });
  },
  
  skipToHandComplete: () => {
    set({ isSkipping: true });
  },

  leaveTournament: (shouldSave = false) => {
    const history = get().tournamentHistory;
    let savedId: string | null = null;
    const tournamentState = get().tournamentState;
    const handState = get().handState;
    const hero = handState?.players.find(p => p.id === 'human');

    if (manager) {
      manager.eliminatePlayers();
    }

    const currentPlacements = manager?.state?.placements || tournamentState?.placements || [];
    const heroPlacement = currentPlacements.find(p => p.playerId === 'human');
    const isHeroEliminated = (hero && (hero.chips <= 0 || hero.isEliminated)) || Boolean(heroPlacement);

    if (history && history.hands && history.hands.length > 0) {
      if (isHeroEliminated) {
        // Hero was eliminated! This is a LEGITIMATE tournament finish, NEVER a DNF!
        history.isDNF = false;
        if (heroPlacement) {
          history.finalPlacement = heroPlacement.position;
        } else {
          const remainingWithChips = (handState?.players || []).filter(p => !p.isEliminated && p.chips > 0 && p.id !== 'human').length;
          history.finalPlacement = remainingWithChips + 1;
        }
        saveTournamentHistory(history);
        savedId = history.id;
        get().loadSavedTournaments();
      } else if (!tournamentState?.isFinished) {
        // Hero voluntarily left while still possessing chips: DNF
        if (shouldSave) {
          history.isDNF = true;
          history.finalPlacement = 'DNF';
          saveTournamentHistory(history);
          savedId = history.id;
          get().loadSavedTournaments();
        } else {
          deleteTournamentHistory(history.id);
          get().loadSavedTournaments();
        }
      } else {
        // Tournament fully finished
        history.isDNF = false;
        if (!history.finalPlacement || history.finalPlacement === 'DNF' || history.finalPlacement === 0) {
          history.finalPlacement = heroPlacement?.position || 1;
        }
        saveTournamentHistory(history);
        savedId = history.id;
        get().loadSavedTournaments();
      }
    }

    get().reset();
    return savedId;
  },

  addLog: (message: string) => {
    set(state => ({
      gameLog: [message, ...state.gameLog.slice(0, 49)]
    }));
  },
  
  reset: () => {
    manager = null;
    set({
      gameMode: null,
      handState: null,
      tournamentState: null,
      tournamentConfig: null,
      isPlayerTurn: false,
      showdownResults: null,
      currentAnalysis: null,
      liveTip: null,
      gameLog: [],
      isHandInProgress: false,
      isPaused: false,
      isProcessingBots: false,
      currentHandSnapshot: {},
      tournamentHistory: null,
      isSkipping: false
    });
  },
  
  setAnimationDelay: (ms: number) => {
    try { localStorage.setItem('poker_animation_delay', ms.toString()); } catch (e) {}
    set({ animationDelay: ms });
  },
  setFoldedAnimationDelay: (ms: number) => {
    try { localStorage.setItem('poker_folded_delay', ms.toString()); } catch (e) {}
    set({ foldedAnimationDelay: ms });
  }
}));
