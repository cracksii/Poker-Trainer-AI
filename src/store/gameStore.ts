import { create } from 'zustand';
import { 
  GameMode, HandState, TournamentState, TournamentConfig, 
  DecisionAnalysis, ActionType, HandSnapshot, 
  TournamentHistory, Player, BotStyle, HandEvaluation, AnalysisContext 
} from '../types/index';
import { TournamentManager } from '../engine/tournament';
import { BOT_PROFILES, getRandomBotNames } from '../bots/profiles';
import { makeBotDecision } from '../bots/decisionEngine';
import { evaluateDecision } from '../analysis/decisionEvaluator';
import { generateLiveTip } from '../analysis/explanations';
import { calculatePlayerPosition } from '../analysis/preflopMatrix';
import { 
  saveTournamentHistory, loadTournamentHistories, generateTournamentId 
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
  // Utility
  addLog: (message: string) => void;
  reset: () => void;
  setAnimationDelay: (ms: number) => void;
  setFoldedAnimationDelay: (ms: number) => void;
  setAllInRevealDelay: (ms: number) => void;
}

let manager: TournamentManager | null = null;

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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
  animationDelay: 1250,
  foldedAnimationDelay: 1000,
  allInRevealDelay: 500,
  
  currentHandSnapshot: {},
  tournamentHistory: null,
  savedTournaments: [],
  preDecisionHandState: null,

  setAllInRevealDelay: (ms) => set({ allInRevealDelay: ms }),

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
      }
      return;
    }
    
    if (handState) {
      const snapshot: Partial<HandSnapshot> = {
        handNumber: handState.handNumber,
        players: handState.players.map(p => ({
          id: p.id, name: p.name, chips: p.chips, holeCards: [], botStyle: p.botStyle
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

    let analysis: DecisionAnalysis | null = null;
    if (mode === 'interactive') {
      const playerPos = calculatePlayerPosition(
        handState.dealerIndex,
        handState.activePlayerIndex,
        handState.players.length
      );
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
        blindLevel: manager.state.config.blindLevels[manager.state.currentLevelIndex]
      };
      
      analysis = evaluateDecision(context, { action, amount });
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
        currentAnalysis: analysis, 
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

        const history = get().tournamentHistory;
        if (history && snap) {
          snap.communityCards = [...handState.communityCards];
          snap.pots = JSON.parse(JSON.stringify(handState.pots));
          history.hands.push(snap);
          set({ tournamentHistory: history });
          saveTournamentHistory(history);
        }
      }

      if (mode === 'interactive') {
         set({ isPaused: true });
      } else {
         get().processBotActions();
      }
    }
  },

  undoPlayerAction: () => {
    const snapshot = get().preDecisionHandState;
    if (!snapshot || !manager || !manager.currentGame) return;

    manager.currentGame.state = JSON.parse(JSON.stringify(snapshot));
    
    // Remove recorded hand from history if it completed prior to undo
    const history = get().tournamentHistory;
    if (history && history.hands && history.hands.length > 0) {
      const lastHand = history.hands[history.hands.length - 1];
      if (lastHand.handNumber === snapshot.handNumber) {
        history.hands.pop();
        set({ tournamentHistory: history });
        saveTournamentHistory(history);
      }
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
      
      while (handState.phase !== 'hand_complete') {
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
        
        const profile = BOT_PROFILES[activePlayer.botStyle || 'balanced'];
        const decision = makeBotDecision(activePlayer, handState, profile, activePlayer.botStrength || 3);
        
        const success = engine.handleAction(activePlayer.id, decision.action, decision.amount);
        if (!success) {
           console.error(`Bot ${activePlayer.id} attempted invalid action ${decision.action}. Forcing fold.`);
           const foldSuccess = engine.handleAction(activePlayer.id, 'fold', 0);
           if (!foldSuccess) {
             if (engine.isRoundComplete()) {
               engine.advanceToNextStreet();
             } else {
               handState.activePlayerIndex = engine.getNextActiveIndex(handState.activePlayerIndex);
             }
           }
        }
        
        const logMsg = decision.amount > 0 ? `${activePlayer.name} ${decision.action}s ${decision.amount}` : `${activePlayer.name} ${decision.action}s`;
        get().addLog(logMsg);
        
        set({ handState: { ...handState } });
        
        const snap = get().currentHandSnapshot;
        if (snap && snap.actions) {
           snap.actions = JSON.parse(JSON.stringify(handState.actions));
           set({ currentHandSnapshot: snap });
        }
      }
    } catch (err) {
      console.error("Error in processBotActions:", err);
      get().addLog(`Error processing bots: ${err}`);
    } finally {
      set({ isProcessingBots: false });
    }
    
    if (handState && handState.phase === 'hand_complete') {
       const showdownResults = handState.winners || [];
       
       set({ 
          handState: { ...handState }, 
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
           history.hands.push(snap);
           set({ tournamentHistory: history });
           saveTournamentHistory(history);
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
      blindLevel: manager.state.config.blindLevels[manager.state.currentLevelIndex]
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

  addLog: (message: string) => {
    set(state => ({ gameLog: [...state.gameLog, message] }));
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
    set({ animationDelay: ms });
  },
  setFoldedAnimationDelay: (ms: number) => {
    set({ foldedAnimationDelay: ms });
  }
}));
