import { Player, HandState, ActionType, BotStyle } from '../types';
import { BotProfile } from './profiles';
import { getHandTier, evaluatePostflopStrength } from './handStrength';

export function makeBotDecision(
  player: Player,
  handState: HandState,
  profile: BotProfile,
  strength: number
): { action: ActionType; amount: number } {
  const { currentStreet, minRaise, players } = handState;
  
  const potSize = handState.pots.reduce((sum, pot) => sum + pot.amount, 0) + 
                  players.reduce((sum, p) => sum + (p.currentBet || 0), 0);
  
  const maxCurrentBet = Math.max(...players.map(p => p.currentBet || 0));
  const amountToCall = maxCurrentBet - (player.currentBet || 0);
  
  const canCheck = amountToCall === 0;
  const chipStack = player.chips;
  
  if (chipStack === 0 || player.isEliminated || player.folded || player.allIn) {
    return { action: canCheck ? 'check' : 'fold', amount: 0 };
  }
  
  if (!player.holeCards || player.holeCards.length < 2) {
    return { action: canCheck ? 'check' : 'fold', amount: 0 };
  }
  
  const getSafeBetAmount = (desired: number) => {
    const minNeeded = amountToCall > 0 ? (amountToCall + minRaise) : minRaise;
    if (chipStack <= minNeeded) {
      return chipStack;
    }
    let safe = Math.min(Math.max(desired, minNeeded), chipStack);
    if (handState.smallBlind > 0 && safe < chipStack) {
      safe = Math.round(safe / handState.smallBlind) * handState.smallBlind;
      safe = Math.max(safe, minNeeded); // ensure it's still at least minNeeded
      safe = Math.min(safe, chipStack); // ensure it never exceeds chipStack
    }
    return Math.floor(safe);
  };
  
  const isPreflopRaised = currentStreet === 'preflop' && maxCurrentBet > handState.minRaise;
  const isMistake = Math.random() > (strength * 0.2); 
  
  if (currentStreet === 'preflop') {
    const tier = getHandTier(player.holeCards[0], player.holeCards[1]);
    const positionScore = (player.seatIndex + 1) / players.length; 
    
    let playableTier = 8 - Math.floor((100 - profile.vpip) / 12);
    if (profile.positionAwareness > 0.5 && positionScore > 0.6) playableTier += 1; 
    if (isMistake && strength < 3) playableTier += 2; 
    
    const raises = isPreflopRaised ? 1 : 0; 

    if (raises === 0) {
      const isSmallBlind = amountToCall > 0 && amountToCall <= handState.smallBlind;

      // Small Blind completing logic: 70% chance to complete / raise when unopened or limped
      if (isSmallBlind) {
        const pfrChance = profile.pfr / profile.vpip;
        if (tier <= 3 && Math.random() < (pfrChance * 1.2) && chipStack > minRaise) {
          const raiseAmt = getSafeBetAmount(handState.minRaise * (2.5 + Math.random()));
          return { action: 'raise', amount: raiseAmt };
        }
        // Complete the SB 70% of the time (unless bottom trash Tier 7 and random check fails)
        if (tier <= 5 || Math.random() < 0.70) {
          return { action: 'call', amount: amountToCall };
        }
      }

      if (tier <= playableTier) {
        const pfrChance = profile.pfr / profile.vpip;
        if (Math.random() < pfrChance && chipStack > minRaise) {
          const raiseAmt = getSafeBetAmount(handState.minRaise * (2.5 + Math.random()));
          return { action: 'raise', amount: raiseAmt };
        } else if (profile.style === 'calling_station' || Math.random() < 0.35) {
          return canCheck ? { action: 'check', amount: 0 } : { action: 'call', amount: amountToCall };
        } else if (canCheck) {
           return { action: 'check', amount: 0 };
        } else {
           return { action: 'fold', amount: 0 };
        }
      }
    } else {
      // Facing a raise preflop
      if (tier <= playableTier - 1) { 
        // 3-Bet logic: aggressive profiles 3-bet frequently with top tiers
        const threeBetThreshold = (profile.threeBetPercent / 28);
        if (Math.random() < threeBetThreshold && chipStack > minRaise) {
          const threeBetAmt = getSafeBetAmount(amountToCall * 3);
          return { action: 'raise', amount: threeBetAmt };
        }
        return { action: 'call', amount: amountToCall };
      } else if (tier <= playableTier) {
        if (Math.random() < (profile.foldTo3Bet * 0.7)) {
          return { action: canCheck ? 'check' : 'fold', amount: 0 };
        }
        return { action: 'call', amount: amountToCall };
      }
    }
    return { action: canCheck ? 'check' : 'fold', amount: 0 };
  }

  const evalStrength = evaluatePostflopStrength(player.holeCards, handState.communityCards);
  const isBluffing = Math.random() < profile.bluffFrequency && strength > 1;

  let handValue = evalStrength.madeHandStrength + (evalStrength.drawStrength * 0.5);
  if (isMistake) handValue *= (Math.random() * 0.5 + 0.75); 
  
  if (amountToCall === 0) {
    const wantsToBet = handValue > 0.4 || isBluffing;
    
    if (wantsToBet && chipStack > minRaise) {
      let betFraction = 0.5; 
      if (handValue > 0.65) betFraction = 0.66; 
      else if (handValue < 0.4 && isBluffing) betFraction = 0.50; 
      
      const betAmt = getSafeBetAmount(potSize * betFraction);
      return { action: 'bet', amount: betAmt };
    }
    return { action: 'check', amount: 0 };
  } else {
    const potOdds = amountToCall / (potSize + amountToCall);
    const hasOddsToCall = evalStrength.drawStrength > potOdds;
    
    // Facing a bet: Strong hands (>0.6) raise 75-90% of the time
    if (handValue > 0.6) {
      if (Math.random() < (profile.aggressionFactor / 3.8) && chipStack > minRaise) {
        return { action: 'raise', amount: getSafeBetAmount(amountToCall * 2.8) };
      }
      return { action: 'call', amount: amountToCall };
    } 
    // Medium hands or strong draws (0.4 - 0.6): Aggressive bots raise-bluff or check-raise 30-50% of the time
    else if (handValue > 0.4 || hasOddsToCall) {
      const raiseChance = (profile.aggressionFactor / 8.0);
      if (Math.random() < raiseChance && chipStack > minRaise) {
        return { action: 'raise', amount: getSafeBetAmount(amountToCall * 2.5) };
      }
      if (Math.random() < (profile.foldToCBet * 0.6) && !hasOddsToCall && profile.style !== 'calling_station') {
        return { action: 'fold', amount: 0 };
      }
      return { action: 'call', amount: amountToCall };
    } 
    // Weak hands: Bluff-raise 25% of the time for LAG / Shark
    else if (isBluffing && Math.random() < 0.35 && chipStack > minRaise) {
      return { action: 'raise', amount: getSafeBetAmount(amountToCall * 2.5) };
    }
    
    return { action: 'fold', amount: 0 };
  }
}
