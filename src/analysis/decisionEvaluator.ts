import { 
  AnalysisContext, 
  ActionType, 
  DecisionAnalysis, 
  HandRank 
} from '../types';
import { calculateEquity } from './equity';
import { calculatePotOdds, calculateExpectedValue } from './potOdds';
import { classifyPreflopHand, calculatePlayerPosition } from './preflopMatrix';
import { generateExplanation } from './explanations';
import { analyzeHandStructure } from './handStructure';
import { generateCoachTheory } from './coach';

export function evaluateDecision(
  context: AnalysisContext,
  playerAction: { action: ActionType; amount: number }
): DecisionAnalysis {
  const { 
    holeCards, 
    communityCards, 
    pot, 
    toCall, 
    opponentCount, 
    playerChips,
    street,
    blindLevel
  } = context;

  const isPreflop = street === 'preflop';
  const bigBlind = blindLevel?.bigBlind || 10;
  const smallBlind = blindLevel?.smallBlind || 5;

  // 1. Calculate raw equity (reuse context.equity if provided, e.g. for fast historical re-evaluations)
  let equity = context.equity !== undefined 
    ? context.equity 
    : calculateEquity(holeCards, communityCards, opponentCount, 10000).equity;
  const handStructure = analyzeHandStructure(holeCards, communityCards, street, pot, toCall);

  // Range adjustment postflop: Opponents don't hold random 52 cards on Flop/Turn/River;
  // they hold filtered continuation ranges. High Card holdings lose most value vs active callers or bettors.
  if (handStructure.madeHandRank === HandRank.HIGH_CARD) {
    if (street === 'turn' || street === 'river') {
      const rangeDiscount = street === 'river' ? 0.35 : 0.60;
      equity = Math.round(equity * rangeDiscount * 1000) / 1000;
    } else if (street === 'flop' && toCall > 0) {
      // On flop facing a bet: pure High Card without an Ace or without at least 6 outs (solid draw/overcards)
      // cannot realize equity against a betting range.
      const isAceHigh = holeCards.some(c => c.rank === 'A');
      const hasSolidDrawOrOvercards = handStructure.totalOuts >= 6;
      if (!isAceHigh && !hasSolidDrawOrOvercards) {
        const rangeDiscount = 0.55;
        equity = Math.round(equity * rangeDiscount * 1000) / 1000;
      }
    }
  }

  // 2. Calculate Pot Odds & Break-even Equity
  const potOdds = calculatePotOdds(pot, toCall);
  const impliedOdds = 0;

  // Determine if raising/betting is legally possible (e.g. not facing an all-in heads up)
  const canRaise = context.canRaise !== undefined 
    ? context.canRaise 
    : (context.validActions 
        ? (context.validActions.includes('raise') || context.validActions.includes('bet'))
        : (playerChips > toCall));

  let optimalAction: ActionType = 'fold';
  let optimalAmount = 0;
  let foldEv = 0;
  let callEv = 0;
  let raiseEv = 0;

  if (isPreflop && holeCards.length === 2) {
    const preflopInfo = classifyPreflopHand(holeCards[0], holeCards[1]);
    const pos = (context.position && context.position !== 'Unknown')
      ? (context.position as any)
      : 'CO'; // Default to late position if unknown

    const isPlayableFromPosition = preflopInfo.playableFrom.includes(pos);
    const isFacingRaise = toCall > bigBlind;
    const canCheck = toCall === 0;

    // Realistic fold equity preflop: each opponent has ~35% chance to call a standard raise
    const probAllFold = Math.pow(0.65, Math.max(1, opponentCount));
    const standardRaiseSize = toCall > 0 ? toCall * 3 : Math.max(bigBlind * 3, Math.round(pot * 0.75 / smallBlind) * smallBlind);

    if (canCheck) {
      // Big blind free option / completed blind
      foldEv = 0;
      callEv = 0; // Check is $0 cost
      
      if (preflopInfo.tier <= 2) {
        // Monster hand: Raise for value
        optimalAction = 'raise';
        optimalAmount = standardRaiseSize;
        raiseEv = Math.round((probAllFold * pot + (1 - probAllFold) * calculateExpectedValue(equity, pot + standardRaiseSize, standardRaiseSize)) * 10) / 10;
      } else {
        optimalAction = 'check';
        optimalAmount = 0;
        raiseEv = Math.round((callEv - 2) * 10) / 10;
      }
    } else if (!isFacingRaise) {
      // Unopened or limped pot (toCall <= bigBlind)
      const canStealFromLatePos = preflopInfo.tier <= 5 && ['CO', 'BTN', 'SB'].includes(pos);
      const canStealBtnTier6 = preflopInfo.tier <= 6 && isPlayableFromPosition && pos === 'BTN';
      // Blind vs Blind (SB vs BB unopened): Stealing range is very wide against only 1 remaining opponent
      const isBlindVsBlind = pos === 'SB' && opponentCount === 1;
      const canStealBvB = isBlindVsBlind && (preflopInfo.tier <= 6 || equity >= 0.50);

      if (preflopInfo.tier <= 3 || (preflopInfo.tier <= 4 && isPlayableFromPosition) || canStealFromLatePos || canStealBtnTier6 || canStealBvB) {
        optimalAction = 'raise';
        optimalAmount = standardRaiseSize;
        raiseEv = Math.round((probAllFold * pot + (1 - probAllFold) * ((equity * (pot + standardRaiseSize)) - ((1 - equity) * standardRaiseSize))) * 10) / 10;
        // Ensure raise EV is distinctly positive for recommended hands
        if (raiseEv <= 0) raiseEv = Math.round((preflopInfo.score / 10) * 10) / 10;
        callEv = Math.round(calculateExpectedValue(equity, pot, toCall) * 10) / 10;
      } else {
        // Junk / weak hand out of position (e.g. 72o, Q4o, T3o)
        optimalAction = 'fold';
        optimalAmount = 0;
        raiseEv = -Math.round((standardRaiseSize * (1 - equity) * (1 - probAllFold)) * 10) / 10;
        callEv = -Math.round(toCall * (1 - equity) * 10) / 10;
      }
    } else {
      // Facing a raise (toCall > bigBlind)
      if (preflopInfo.tier === 1) {
        // 3-Bet premium
        if (canRaise) {
          optimalAction = 'raise';
          optimalAmount = standardRaiseSize;
          raiseEv = Math.round((probAllFold * pot + (1 - probAllFold) * ((equity * (pot + standardRaiseSize)) - ((1 - equity) * standardRaiseSize))) * 10) / 10;
          if (raiseEv <= 0) raiseEv = 15.0;
          callEv = Math.round(calculateExpectedValue(equity, pot, toCall) * 10) / 10;
        } else {
          // Cannot raise (e.g. opponent is all-in) -> Call is optimal
          optimalAction = 'call';
          optimalAmount = toCall;
          callEv = Math.round(calculateExpectedValue(equity, pot, toCall) * 10) / 10;
          raiseEv = callEv;
        }
      } else if (preflopInfo.tier <= 3 || (preflopInfo.tier <= 4 && equity >= potOdds)) {
        // Flat call or 3-bet
        optimalAction = 'call';
        optimalAmount = toCall;
        callEv = Math.round(calculateExpectedValue(equity, pot, toCall) * 10) / 10;
        raiseEv = Math.round((callEv - 2) * 10) / 10;
      } else {
        // Weak hand facing raise -> Fold
        optimalAction = 'fold';
        optimalAmount = 0;
        callEv = Math.round(calculateExpectedValue(equity, pot, toCall) * 10) / 10;
        if (callEv >= 0) callEv = -Math.round(toCall * 0.4 * 10) / 10;
        raiseEv = -Math.round(standardRaiseSize * 0.7 * 10) / 10;
      }
    }
  } else {
    // Postflop Evaluation
    foldEv = 0;
    
    // Check/Call EV
    // If toCall == 0 (Check): EV is expected share of pot (equity * pot)
    // If toCall > 0 (Call): EV is equity * (pot + toCall) - (1 - equity) * toCall
    callEv = Math.round(calculateExpectedValue(equity, pot, toCall) * 10) / 10;
    
    const raiseAmount = toCall > 0 ? toCall * 3 : Math.max(bigBlind * 2, Math.round(pot * 0.6 / smallBlind) * smallBlind);
    
    // Realistic Fold Equity postflop
    let baseFoldEquity = 0.22;
    if (street === 'river') {
      // On river, missed draws have lower fold equity against committed callers
      baseFoldEquity = equity < 0.3 ? 0.15 : 0.20;
    } else if (opponentCount > 2) {
      baseFoldEquity = Math.pow(0.25, opponentCount - 1);
    }

    // When called, opponent range is tighter so effective equity is slightly lower for marginal hands
    const equityWhenCalled = equity >= 0.7 ? equity : Math.max(0.05, equity * 0.80);
    const raiseEvRaw = baseFoldEquity * pot + (1 - baseFoldEquity) * calculateExpectedValue(equityWhenCalled, pot + raiseAmount, raiseAmount);
    raiseEv = Math.round(raiseEvRaw * 10) / 10;

    if (toCall === 0) {
      // Can check for free (callEv = equity * pot)
      // Bet only if Bet EV > Check EV and hand has sufficient strength or strong draw
      const isStrongHandOrDraw = equity >= 0.55 || (handStructure && handStructure.totalOuts >= 8);
      if (raiseEv > callEv && isStrongHandOrDraw && canRaise) {
        optimalAction = 'bet';
        optimalAmount = raiseAmount;
      } else {
        optimalAction = 'check';
        optimalAmount = 0;
        // Keep raiseEv realistic relative to checkEv so UI isn't misleading
        if (raiseEv > callEv) {
          raiseEv = Math.round((callEv - 2) * 10) / 10;
        }
      }
    } else {
      // Facing a bet (toCall > 0)
      if (raiseEv > callEv + 5 && equity >= 0.65 && canRaise) {
        optimalAction = 'raise';
        optimalAmount = raiseAmount;
      } else if (equity >= potOdds) {
        optimalAction = 'call';
        optimalAmount = toCall;
      } else {
        optimalAction = 'fold';
        optimalAmount = 0;
      }
    }
  }

  // Cap calculated optimalAmount to player's actual stack
  if (optimalAmount > 0 && playerChips > 0) {
    optimalAmount = Math.min(optimalAmount, playerChips);
  }

  // Absolute safety guard: If optimalAction is aggressive but raising/betting is impossible, fall back to call or check
  if (['raise', 'bet'].includes(optimalAction) && !canRaise) {
    optimalAction = toCall > 0 ? 'call' : 'check';
    optimalAmount = toCall > 0 ? toCall : 0;
  }

  // 4. Rate Player Action
  let rating: DecisionAnalysis['rating'] = 'blunder';
  let ratingScore = 0;

  const isPlayerAggressive = ['bet', 'raise', 'all_in'].includes(playerAction.action);
  const isOptimalAggressive = ['bet', 'raise', 'all_in'].includes(optimalAction);

  const isPlayerPassive = ['call', 'check'].includes(playerAction.action);
  const isOptimalPassive = ['call', 'check'].includes(optimalAction);

  const isFold = playerAction.action === 'fold';
  const isPlayerAllIn = playerAction.action === 'all_in' || (playerAction.amount > 0 && playerAction.amount >= playerChips);

  // Special Case 0: Player goes all-in when aggressive action is optimal or when calling puts player all-in
  if (isPlayerAllIn && (isOptimalAggressive || (optimalAction === 'call' && toCall >= playerChips))) {
    rating = 'optimal';
    ratingScore = 100;
  }
  // Special Case 0b: Facing an all-in or cannot raise (canRaise === false), calling with sufficient equity is optimal
  else if (!canRaise && playerAction.action === 'call' && optimalAction === 'call') {
    rating = 'optimal';
    ratingScore = 100;
  }
  // Case 1: Both chose an aggressive action (bet / raise / all_in)
  else if (isPlayerAggressive && isOptimalAggressive) {
    if (optimalAmount > 0 && playerAction.amount > 0) {
      const diffRatio = Math.abs(playerAction.amount - optimalAmount) / optimalAmount;
      if (diffRatio <= 0.35) {
        rating = 'optimal';
        ratingScore = 100;
      } else if (diffRatio <= 0.70) {
        rating = 'good';
        ratingScore = 80;
      } else if (diffRatio <= 1.25) {
        rating = 'acceptable';
        ratingScore = 65;
      } else {
        rating = 'suboptimal';
        ratingScore = 50;
      }
    } else {
      rating = 'optimal';
      ratingScore = 100;
    }
  } 
  // Case 2: Exact non-aggressive action match or passive match when checking is free
  else if (playerAction.action === optimalAction || (isPlayerPassive && isOptimalPassive && toCall === 0)) {
    rating = 'optimal';
    ratingScore = 100;
  } 
  // Case 3: Action divergence
  else {
    if (optimalAction === 'fold') {
      if (isFold) {
        rating = 'optimal';
        ratingScore = 100;
      } else if (isPlayerPassive) {
        rating = 'mistake';
        ratingScore = 30;
      } else {
        rating = 'blunder';
        ratingScore = 10;
      }
    } else if (optimalAction === 'check') {
      if (isFold) {
        // Folding when checking was free!
        rating = 'blunder';
        ratingScore = 5;
      } else if (isPlayerAggressive) {
        rating = 'acceptable';
        ratingScore = 70;
      } else if (isPlayerPassive) {
        rating = 'optimal';
        ratingScore = 100;
      }
    } else if (optimalAction === 'call') {
      if (isFold) {
        rating = (equity - potOdds > 0.15) ? 'blunder' : 'mistake';
        ratingScore = (equity - potOdds > 0.15) ? 15 : 35;
      } else if (isPlayerAggressive) {
        rating = 'acceptable';
        ratingScore = 70;
      }
    } else if (isOptimalAggressive) {
      if (isFold) {
        rating = 'blunder';
        ratingScore = 5;
      } else if (isPlayerPassive) {
        rating = 'suboptimal';
        ratingScore = 55;
      }
    }
  }

  let finalBetSizingRationale = handStructure.betSizingRationale;

  // Dynamically align rationale percentage with calculated optimalAmount to prevent contradictions
  if (optimalAmount > 0 && pot > 0 && ['bet', 'raise'].includes(optimalAction)) {
    const betPct = Math.round((optimalAmount / pot) * 100);
    if (street === 'river') {
      if (betPct >= 60) {
        finalBetSizingRationale = `River Value Bet (~${betPct}% Pot / $${optimalAmount}): Maximalen Showdown-Value aus schwächeren Made-Hands extrahieren (keine verbleibenden Draws).`;
      } else {
        finalBetSizingRationale = `River Sizing (~${betPct}% Pot / $${optimalAmount}): Dünner Value / Pot-Control. Maximiert gegnerische Calls von marginalen Händen.`;
      }
    } else {
      if (betPct >= 65) {
        finalBetSizingRationale = `Große Bet (~${betPct}% Pot / $${optimalAmount}): Starke Hand / Schutz auf koordiniertem Board. Macht gegnerische Draws unprofitabel.`;
      } else if (betPct >= 45) {
        finalBetSizingRationale = `Standard Bet (~${betPct}% Pot / $${optimalAmount}): Ausgewogenes Sizing für Value und Schutz gegen ziehende Hände.`;
      } else {
        finalBetSizingRationale = `Kleine Bet (~${betPct}% Pot / $${optimalAmount}): Günstiges Sizing für Pot-Control und Range-Advantage.`;
      }
    }
  }

  const analysisResult: DecisionAnalysis = {
    rating,
    ratingScore,
    optimalAction,
    optimalAmount,
    equity,
    potOdds,
    impliedOdds,
    expectedValue: { fold: foldEv, call: callEv, raise: raiseEv },
    explanation: "",
    detailedBreakdown: [],
    handStructure,
    betSizingRationale: finalBetSizingRationale
  };

  const explanationObj = generateExplanation(context, analysisResult, playerAction, true);
  analysisResult.explanation = explanationObj.summary;
  analysisResult.detailedBreakdown = explanationObj.details;
  analysisResult.coachTheory = generateCoachTheory(context, analysisResult);

  return analysisResult;
}
