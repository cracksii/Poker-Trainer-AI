import { Card, ActionType, HandRank } from '../types/index.ts';
import { evaluateHand, compareHands } from '../engine/handEvaluator.ts';
import { calculateEquity } from '../analysis/equity.ts';
import { calculatePotOdds, calculateExpectedValue } from '../analysis/potOdds.ts';
import { classifyPreflopHand, calculatePlayerPosition } from '../analysis/preflopMatrix.ts';
import { evaluateDecision } from '../analysis/decisionEvaluator.ts';

let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`✅ PASS: ${testName}`);
    passedTests++;
  } else {
    console.error(`❌ FAIL: ${testName} ${detail ? `(${detail})` : ''}`);
    failedTests++;
  }
}

console.log('====================================================');
console.log('       POKER ENGINE & EVALUATION TEST SUITE        ');
console.log('====================================================\n');

// ---------------------------------------------------------
// TEST 1: Hand Evaluator Ranks & Comparisons
// ---------------------------------------------------------
console.log('--- TEST GROUP 1: Hand Evaluator ---');

const royalFlushCards: Card[] = [
  { suit: 'spades', rank: 'A' },
  { suit: 'spades', rank: 'K' },
  { suit: 'spades', rank: 'Q' },
  { suit: 'spades', rank: 'J' },
  { suit: 'spades', rank: 'T' },
  { suit: 'hearts', rank: '2' },
  { suit: 'diamonds', rank: '3' }
];
const rfEval = evaluateHand(royalFlushCards);
assert(rfEval.rank === HandRank.ROYAL_FLUSH, 'Royal Flush Evaluation', `Got ${rfEval.rankName}`);

const fullHouseCards: Card[] = [
  { suit: 'hearts', rank: 'A' },
  { suit: 'diamonds', rank: 'A' },
  { suit: 'clubs', rank: 'A' },
  { suit: 'spades', rank: 'K' },
  { suit: 'hearts', rank: 'K' },
  { suit: 'clubs', rank: '2' },
  { suit: 'diamonds', rank: '4' }
];
const fhEval = evaluateHand(fullHouseCards);
assert(fhEval.rank === HandRank.FULL_HOUSE, 'Full House Evaluation', `Got ${fhEval.rankName}`);

const twoPairKicker1: Card[] = [
  { suit: 'hearts', rank: 'A' },
  { suit: 'diamonds', rank: 'A' },
  { suit: 'clubs', rank: '8' },
  { suit: 'spades', rank: '8' },
  { suit: 'hearts', rank: 'K' } // K kicker
];
const twoPairKicker2: Card[] = [
  { suit: 'clubs', rank: 'A' },
  { suit: 'spades', rank: 'A' },
  { suit: 'hearts', rank: '8' },
  { suit: 'diamonds', rank: '8' },
  { suit: 'hearts', rank: 'Q' } // Q kicker
];
const tp1Eval = evaluateHand(twoPairKicker1);
const tp2Eval = evaluateHand(twoPairKicker2);
assert(compareHands(tp1Eval, tp2Eval) > 0, 'Two Pair with King Kicker beats Queen Kicker');

// ---------------------------------------------------------
// TEST 2: Monte Carlo Equity Calculations
// ---------------------------------------------------------
console.log('\n--- TEST GROUP 2: Equity Calculations ---');

const aaCards: Card[] = [{ suit: 'spades', rank: 'A' }, { suit: 'hearts', rank: 'A' }];
const aaVs1Opponent = calculateEquity(aaCards, [], 1, 3000);
console.log(`AA vs 1 random hand: ${(aaVs1Opponent.equity * 100).toFixed(1)}% (Expected ~85%)`);
assert(aaVs1Opponent.equity >= 0.80 && aaVs1Opponent.equity <= 0.90, 'AA vs 1 random opponent equity is ~85%');

const aaVs5Opponents = calculateEquity(aaCards, [], 5, 3000);
console.log(`AA vs 5 random hands: ${(aaVs5Opponents.equity * 100).toFixed(1)}% (Expected ~48-52%)`);
assert(aaVs5Opponents.equity >= 0.45 && aaVs5Opponents.equity <= 0.55, 'AA vs 5 random opponents equity is ~49%');

const trashCards: Card[] = [{ suit: 'spades', rank: '7' }, { suit: 'hearts', rank: '2' }];
const trashVs5Opponents = calculateEquity(trashCards, [], 5, 3000);
console.log(`72o vs 5 random hands: ${(trashVs5Opponents.equity * 100).toFixed(1)}% (Expected ~9-14%)`);
assert(trashVs5Opponents.equity >= 0.08 && trashVs5Opponents.equity <= 0.16, '72o vs 5 opponents equity is ~11%');

// ---------------------------------------------------------
// TEST 3: Preflop Starting Hand Matrix & Position
// ---------------------------------------------------------
console.log('\n--- TEST GROUP 3: Starting Hand Matrix & Classification ---');

const classAA = classifyPreflopHand({ suit: 'spades', rank: 'A' }, { suit: 'diamonds', rank: 'A' });
assert(classAA.tier === 1 && classAA.notation === 'AA', 'AA classified as Tier 1 Monster Pair');

const classAKs = classifyPreflopHand({ suit: 'spades', rank: 'A' }, { suit: 'spades', rank: 'K' });
assert(classAKs.tier === 1 && classAKs.notation === 'AKs', 'AKs classified as Tier 1 Premium Suited');

const classT9s = classifyPreflopHand({ suit: 'hearts', rank: 'T' }, { suit: 'hearts', rank: '9' });
assert(classT9s.tier === 4 && classT9s.notation === 'T9s', 'T9s classified as Tier 4 Suited Connector');

const class72o = classifyPreflopHand({ suit: 'spades', rank: '7' }, { suit: 'hearts', rank: '2' });
assert(class72o.tier === 7 && class72o.notation === '72o', '72o classified as Tier 7 Trash');

const classQ4o = classifyPreflopHand({ suit: 'spades', rank: 'Q' }, { suit: 'diamonds', rank: '4' });
assert(classQ4o.tier === 7 && classQ4o.notation === 'Q4o', 'Q4o classified as Tier 7 Trash');

const posUTG = calculatePlayerPosition(0, 3, 6);
assert(posUTG === 'UTG', 'Position 3 (dealer 0, 6 players) is UTG');

const posBTN = calculatePlayerPosition(0, 0, 6);
assert(posBTN === 'BTN', 'Position 0 (dealer 0, 6 players) is BTN');

const posBB = calculatePlayerPosition(0, 2, 6);
assert(posBB === 'BB', 'Position 2 (dealer 0, 6 players) is BB');

// ---------------------------------------------------------
// TEST 4: Preflop Decision Evaluator & EV Logic
// ---------------------------------------------------------
console.log('\n--- TEST GROUP 4: Preflop Decision Evaluator & Grader ---');

// Case A: Player holds AA preflop in UTG facing unraised pot (toCall = 10, pot = 15)
const evalAA_UTG = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: 'A' }, { suit: 'hearts', rank: 'A' }],
  communityCards: [],
  pot: 15,
  toCall: 10,
  playerChips: 1000,
  opponentCount: 5,
  position: 'UTG',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 5, bigBlind: 10, ante: 0, duration: 10 }
}, { action: 'raise', amount: 30 });

console.log(`AA in UTG Decision: Optimal=${evalAA_UTG.optimalAction}, Raise EV=$${evalAA_UTG.expectedValue.raise}, Rating=${evalAA_UTG.rating}`);
assert(evalAA_UTG.optimalAction === 'raise', 'AA in UTG recommends RAISE');
assert(evalAA_UTG.expectedValue.raise > 0, 'AA in UTG Raise EV is positive');
assert(evalAA_UTG.rating === 'optimal', 'Raising AA in UTG rated OPTIMAL');

// Case B: Player holds 72o preflop in UTG facing unraised pot (toCall = 10, pot = 15)
const eval72o_UTG = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: '7' }, { suit: 'hearts', rank: '2' }],
  communityCards: [],
  pot: 15,
  toCall: 10,
  playerChips: 1000,
  opponentCount: 5,
  position: 'UTG',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 5, bigBlind: 10, ante: 0, duration: 10 }
}, { action: 'fold', amount: 0 });

console.log(`72o in UTG Decision: Optimal=${eval72o_UTG.optimalAction}, Raise EV=$${eval72o_UTG.expectedValue.raise}, Fold EV=$${eval72o_UTG.expectedValue.fold}, Rating=${eval72o_UTG.rating}`);
assert(eval72o_UTG.optimalAction === 'fold', '72o in UTG recommends FOLD');
assert(eval72o_UTG.expectedValue.raise < 0, '72o in UTG Raise EV is negative (NOT positive!)');
assert(eval72o_UTG.rating === 'optimal', 'Folding 72o in UTG rated OPTIMAL');

// Case C: Player holds 72o in BB when pot is unraised (toCall = 0, can check for free)
const eval72o_BB_FreeCheck = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: '7' }, { suit: 'hearts', rank: '2' }],
  communityCards: [],
  pot: 25,
  toCall: 0,
  playerChips: 1000,
  opponentCount: 3,
  position: 'BB',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 5, bigBlind: 10, ante: 0, duration: 10 }
}, { action: 'fold', amount: 0 });

console.log(`72o in BB (Free check) Decision: Optimal=${eval72o_BB_FreeCheck.optimalAction}, Rating on Fold=${eval72o_BB_FreeCheck.rating}`);
assert(eval72o_BB_FreeCheck.optimalAction === 'check', '72o in BB with toCall=0 recommends CHECK');
assert(eval72o_BB_FreeCheck.rating === 'blunder', 'Folding for free in BB is rated BLUNDER');

// Case D: Player holds Q4o in MP (toCall = 10, pot = 15)
const evalQ4o_MP = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: 'Q' }, { suit: 'diamonds', rank: '4' }],
  communityCards: [],
  pot: 15,
  toCall: 10,
  playerChips: 1000,
  opponentCount: 4,
  position: 'MP',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 5, bigBlind: 10, ante: 0, duration: 10 }
}, { action: 'raise', amount: 30 });

console.log(`Q4o in MP Decision: Optimal=${evalQ4o_MP.optimalAction}, Raise EV=$${evalQ4o_MP.expectedValue.raise}, Rating on Raise=${evalQ4o_MP.rating}`);
assert(evalQ4o_MP.optimalAction === 'fold', 'Q4o in MP recommends FOLD');
assert(evalQ4o_MP.expectedValue.raise < 0, 'Q4o in MP Raise EV is strictly negative');
assert(evalQ4o_MP.rating === 'blunder', 'Raising Q4o in MP rated BLUNDER');

// ---------------------------------------------------------
// TEST 5: Pot Odds and Postflop Decision
// ---------------------------------------------------------
console.log('\n--- TEST GROUP 5: Pot Odds & Postflop Scenarios ---');

// Flush draw on flop: pot = 100, bet to call = 50. Pot odds = 50 / (100 + 50) = 33.3%
const potOddsVal = calculatePotOdds(100, 50);
assert(Math.abs(potOddsVal - (50 / 150)) < 0.001, 'Pot Odds calculated correctly as 33.3%');

const evProfitableCall = calculateExpectedValue(0.40, 100, 50); // 40% equity vs 33.3% pot odds -> +10 EV
assert(evProfitableCall === 10, 'Expected Value formula gives exact +$10 for 40% equity on $50 call into $100 pot');

console.log('\n====================================================');
console.log(`TEST RESULTS: ${passedTests} PASSED, ${failedTests} FAILED`);
console.log('====================================================');

if (failedTests > 0) {
  (globalThis as any).process?.exit?.(1);
}

// ---------------------------------------------------------
// TEST 6: Qualitative Hand Structure & Outs Breakdown
// ---------------------------------------------------------
import { analyzeHandStructure } from '../analysis/handStructure.ts';

console.log('\n--- TEST GROUP 6: Hand Structure & Outs Analysis ---');

// Scenario from User: Flop 5-6-7 with Hole 7-4
const hole74: Card[] = [{ suit: 'spades', rank: '7' }, { suit: 'hearts', rank: '4' }];
const flop567: Card[] = [{ suit: 'diamonds', rank: '5' }, { suit: 'clubs', rank: '6' }, { suit: 'hearts', rank: '7' }];

const structAnalysis = analyzeHandStructure(hole74, flop567, 'flop', 60, 0);

console.log(`Made Hand Title: ${structAnalysis.madeHandTitle}`);
console.log(`Total Outs: ${structAnalysis.totalOuts}`);
console.log(`Out Categories:`, structAnalysis.outCategories.map(c => `${c.name} (${c.outsCount} Outs)`));
console.log(`Rule of Thumb: ${structAnalysis.ruleOfThumbExplanation}`);
console.log(`Bet Sizing Rationale: ${structAnalysis.betSizingRationale}`);

assert(structAnalysis.madeHandTitle.includes('Top Pair'), 'Identified Top Pair on 5-6-7 with 7-4');
assert(structAnalysis.outCategories.some(c => c.name.includes('Open-Ended') && c.outsCount === 8), 'Identified 8 OESD Outs (3s and 8s)');
assert(structAnalysis.totalOuts >= 10, 'Total Outs >= 10 including pair improvements and straight');
assert(structAnalysis.ruleOfThumbEquity > 0.40, 'Rule of 4 calculates >40% equity on Flop');

// ---------------------------------------------------------
// TEST 7: KK in BB facing Limp (User Bug Scenario)
// ---------------------------------------------------------
console.log('\n--- TEST GROUP 7: KK in BB facing SB Limp ---');

const evalKK_BB_Bet = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: 'K' }, { suit: 'hearts', rank: 'K' }],
  communityCards: [],
  pot: 200,
  toCall: 0,
  playerChips: 1000,
  opponentCount: 1,
  position: 'BB',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 50, bigBlind: 100, ante: 0, duration: 10 }
}, { action: 'bet', amount: 300 });

console.log(`KK in BB (action=bet $300): Optimal=${evalKK_BB_Bet.optimalAction} $${evalKK_BB_Bet.optimalAmount}, Rating=${evalKK_BB_Bet.rating} (${evalKK_BB_Bet.ratingScore}/100)`);
assert(evalKK_BB_Bet.rating === 'optimal', 'Betting $300 with KK in BB is rated OPTIMAL (not blunder!)');
assert(evalKK_BB_Bet.ratingScore === 100, 'Betting $300 with KK in BB gets 100/100 score');

const evalKK_BB_Raise = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: 'K' }, { suit: 'hearts', rank: 'K' }],
  communityCards: [],
  pot: 200,
  toCall: 0,
  playerChips: 1000,
  opponentCount: 1,
  position: 'BB',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 50, bigBlind: 100, ante: 0, duration: 10 }
}, { action: 'raise', amount: 300 });

console.log(`KK in BB (action=raise $300): Rating=${evalKK_BB_Raise.rating} (${evalKK_BB_Raise.ratingScore}/100)`);
assert(evalKK_BB_Raise.rating === 'optimal', 'Raising $300 with KK in BB is rated OPTIMAL');
assert(evalKK_BB_Raise.ratingScore === 100, 'Raising $300 with KK in BB gets 100/100 score');

const evalKK_BB_200 = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: 'K' }, { suit: 'hearts', rank: 'K' }],
  communityCards: [],
  pot: 200,
  toCall: 0,
  playerChips: 1000,
  opponentCount: 1,
  position: 'BB',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 50, bigBlind: 100, ante: 0, duration: 10 }
}, { action: 'bet', amount: 200 });

console.log(`KK in BB (action=bet $200): Rating=${evalKK_BB_200.rating} (${evalKK_BB_200.ratingScore}/100)`);
assert(evalKK_BB_200.rating === 'optimal' || evalKK_BB_200.rating === 'good', 'Betting $200 is within tolerance');
assert(evalKK_BB_200.ratingScore >= 80, 'Betting $200 score >= 80');

// Case G: Player calls an all-in bet with a monster hand when no raise is possible
const evalAA_FacingAllIn = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: 'A' }, { suit: 'hearts', rank: 'A' }],
  communityCards: [],
  pot: 700,
  toCall: 400,
  playerChips: 1500,
  opponentCount: 1,
  position: 'BB',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 50, bigBlind: 100, ante: 0, duration: 10 },
  canRaise: false,
  validActions: ['fold', 'call']
}, { action: 'call', amount: 400 });

console.log(`AA facing All-In (canRaise=false, action=call $400): Optimal=${evalAA_FacingAllIn.optimalAction}, Rating=${evalAA_FacingAllIn.rating}`);
assert(evalAA_FacingAllIn.optimalAction === 'call', 'When opponent is all-in, optimal action is CALL, NOT RAISE');
assert(evalAA_FacingAllIn.rating === 'optimal', 'Calling all-in with AA is rated OPTIMAL');
assert(evalAA_FacingAllIn.ratingScore === 100, 'Calling all-in with AA gets 100/100 score');

// Case H: Player opens K7s from SB in Blind vs Blind unopened
const evalK7s_SB_BvB = evaluateDecision({
  holeCards: [{ suit: 'spades', rank: 'K' }, { suit: 'spades', rank: '7' }],
  communityCards: [],
  pot: 150,
  toCall: 50,
  playerChips: 1000,
  opponentCount: 1,
  position: 'SB',
  street: 'preflop',
  actions: [[], [], [], []],
  blindLevel: { smallBlind: 50, bigBlind: 100, ante: 0, duration: 10 },
  canRaise: true,
  validActions: ['fold', 'call', 'raise']
}, { action: 'raise', amount: 300 });

console.log(`K7s in SB vs BB unopened: Optimal=${evalK7s_SB_BvB.optimalAction}, Rating=${evalK7s_SB_BvB.rating}`);
assert(evalK7s_SB_BvB.optimalAction === 'raise', 'K7s in SB vs BB recommends RAISE');
assert(evalK7s_SB_BvB.rating === 'optimal' || evalK7s_SB_BvB.rating === 'acceptable', 'Raising K7s in SB vs BB is rated OPTIMAL/ACCEPTABLE');



