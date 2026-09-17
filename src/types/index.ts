// Card types
export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';
export interface Card { rank: Rank; suit: Suit; }

// Hand rankings
export const HandRank = {
  HIGH_CARD: 0,
  PAIR: 1,
  TWO_PAIR: 2,
  THREE_OF_A_KIND: 3,
  STRAIGHT: 4,
  FLUSH: 5,
  FULL_HOUSE: 6,
  FOUR_OF_A_KIND: 7,
  STRAIGHT_FLUSH: 8,
  ROYAL_FLUSH: 9
} as const;

export type HandRank = (typeof HandRank)[keyof typeof HandRank];

export interface HandEvaluation {
  rank: HandRank;
  rankName: string;
  score: number;      // numeric score for comparison (higher = better)
  bestCards: Card[];   // the 5 cards making the best hand
  kickers: number[];   // kicker values for tiebreaking
}

// Player types
export type PlayerType = 'human' | 'bot';
export type BotStyle = 'rock' | 'shark' | 'lag' | 'calling_station' | 'balanced';

export interface Player {
  id: string;
  name: string;
  type: PlayerType;
  chips: number;
  holeCards: Card[];
  folded: boolean;
  allIn: boolean;
  currentBet: number;
  seatIndex: number;
  isEliminated: boolean;
  botStyle?: BotStyle;
  botStrength?: number; // 1-5
}

// Action types
export type ActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in';

export interface PlayerAction {
  playerId: string;
  action: ActionType;
  amount: number;
  timestamp: number;
}

// Game state
export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
export type GamePhase = 'waiting' | 'dealing' | 'betting' | 'showdown' | 'hand_complete';

export interface Pot {
  amount: number;
  eligiblePlayerIds: string[];
}

export interface HandState {
  handNumber: number;
  players: Player[];
  communityCards: Card[];
  pots: Pot[];
  currentStreet: Street;
  phase: GamePhase;
  dealerIndex: number;
  activePlayerIndex: number;
  actions: PlayerAction[][];   // actions per street [preflop[], flop[], turn[], river[]]
  minRaise: number;
  lastRaiseAmount: number;
  deck: Card[];
  winners?: { playerId: string; amount: number; handEval?: HandEvaluation }[];
  smallBlind: number;
  bigBlind: number;
}

// Tournament
export interface BlindLevel {
  smallBlind: number;
  bigBlind: number;
  ante: number;
  duration: number; // in hands (not time-based for simplicity)
}

export interface TournamentConfig {
  playerCount: number;    // 2-9
  startingChips: number;
  blindLevels: BlindLevel[];
  handsPerLevel: number;
  postflopTrainer?: boolean;
  useAnte?: boolean;
  startBigBlind?: number;
}

export interface TournamentState {
  config: TournamentConfig;
  currentLevelIndex: number;
  handsPlayedInLevel: number;
  totalHandsPlayed: number;
  placements: { playerId: string; position: number }[];
  isFinished: boolean;
}

// Game mode
export type GameMode = 'standard' | 'interactive' | 'assisted';

// Hand History (for review)
export interface HandSnapshot {
  handNumber: number;
  players: { id: string; name: string; chips: number; holeCards: Card[]; botStyle?: BotStyle; isEliminated?: boolean }[];
  communityCards: Card[];
  pots: Pot[];
  actions: PlayerAction[][];
  dealerIndex: number;
  blindLevel: BlindLevel;
  winners: { playerId: string; amount: number; handEval?: HandEvaluation }[];
}

export interface TournamentHistory {
  id: string;
  date: string;
  mode: GameMode;
  config: TournamentConfig;
  hands: HandSnapshot[];
  finalPlacement: number | 'DNF';
  isDNF?: boolean;
  playerDecisions: DecisionRecord[];
}

export interface DecisionRecord {
  handNumber: number;
  street: Street;
  action: PlayerAction;
  gameState: {
    communityCards: Card[];
    holeCards: Card[];
    pot: number;
    playerChips: number;
    toCall: number;
    activePlayers: number;
    position: string;
  };
  analysis?: DecisionAnalysis;
}

export interface OutCardInfo {
  card: Card;
  reason: string;
}

export interface OutCategoryInfo {
  name: string;
  outsCount: number;
  description: string;
  cards: Card[];
}

export interface HandStructureInfo {
  madeHandTitle: string;
  madeHandRank: HandRank;
  madeHandTier: string;
  hasDraw: boolean;
  totalOuts: number;
  outCategories: OutCategoryInfo[];
  outCards: OutCardInfo[];
  ruleOfThumbEquity: number;
  ruleOfThumbExplanation: string;
  betSizingRationale: string;
}

export interface DecisionAnalysis {
  rating: 'optimal' | 'good' | 'acceptable' | 'suboptimal' | 'mistake' | 'blunder';
  ratingScore: number;  // 0-100
  optimalAction: ActionType;
  optimalAmount?: number;
  equity: number;
  potOdds: number;
  impliedOdds?: number;
  expectedValue: { fold: number; call: number; raise: number };
  explanation: string;
  detailedBreakdown: string[];
  handStructure?: HandStructureInfo;
  betSizingRationale?: string;
  coachTheory?: string;
}

// Analysis request
export interface AnalysisContext {
  holeCards: Card[];
  communityCards: Card[];
  pot: number;
  toCall: number;
  playerChips: number;
  opponentCount: number;
  position: string;
  street: Street;
  actions: PlayerAction[][];  // history of actions this hand
  blindLevel: BlindLevel;
  canRaise?: boolean;
  validActions?: ActionType[];
  equity?: number;
}
