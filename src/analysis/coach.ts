import { AnalysisContext, DecisionAnalysis, HandRank } from '../types';

export function generateCoachTheory(context: AnalysisContext, analysisResult: DecisionAnalysis): string {
  const isPreflop = context.street === 'preflop';
  
  if (isPreflop) {
    if (analysisResult.optimalAction === 'raise' || analysisResult.optimalAction === 'bet') {
      return `Preflop Open-Raise / 3-Bet / Iso-Raise: Du hast eine sehr starke oder gut spielbare Hand für deine Position. Ein Raise übernimmt die Initiative, baut den Pot auf und reduziert die Anzahl der Gegner. Das ist elementar wichtig, da Multi-Way Pots (gegen viele Spieler) die eigene Gewinnwahrscheinlichkeit massiv senken.`;
    } else if (analysisResult.optimalAction === 'call') {
      return `Preflop Call (Flat Call): Deine Hand ist zu gut zum Aufgeben, aber nicht stark genug (oder die Position ist ungünstig), um gegen einen Raise nochmals zu erhöhen (3-Bet). Du callst, um den Flop billig zu sehen und deine implied Odds (implizite Pot Odds) zu nutzen.`;
    } else if (analysisResult.optimalAction === 'fold') {
      return `Preflop Fold: Diese Starthand ist mathematisch auf lange Sicht nicht profitabel (negativer Erwartungswert). Geduld ist beim Poker entscheidend. Du sparst Chips, indem du schlechte Hände frühzeitig aufgibst.`;
    }
    return `Preflop: Folge der Starthand-Matrix basierend auf deiner Position.`;
  }

  // Postflop Theory
  const handRank = analysisResult.handStructure?.madeHandRank || HandRank.HIGH_CARD;
  const commCards = context.communityCards;
  const isWetBoard = (analysisResult.handStructure?.outCategories?.find((c: any) => c.name.includes('Flush') || c.name.includes('Straight'))?.outsCount || 0) >= 4;
  const isDraw = analysisResult.handStructure?.hasDraw && (analysisResult.handStructure.totalOuts >= 8);
  
  // Specific Hand Context
  const boardStr = commCards.map((c: any) => c.rank).join('-');
  const holeStr = (context.holeCards || []).map((c: any) => c.rank).join('');
  const handTitle = analysisResult.handStructure?.madeHandTitle || 'High Card';

  // Detect paired board (e.g. A-A-5)
  const commRankCounts = new Map<string, number>();
  commCards.forEach(c => commRankCounts.set(c.rank, (commRankCounts.get(c.rank) || 0) + 1));
  const isPairedBoard = Array.from(commRankCounts.values()).some(count => count >= 2);
  const isMonotoneBoard = commCards.length >= 3 && new Set(commCards.map(c => c.suit)).size === 1;

  let theory = '';

  if (analysisResult.optimalAction === 'bet' || analysisResult.optimalAction === 'raise') {
    if (handRank >= HandRank.TWO_PAIR) {
      theory = `Value Bet / Raise: Dein ${holeStr} hat auf diesem ${boardStr} Board eine sehr starke Made-Hand getroffen (${handTitle}). Das primäre Ziel hier ist "Value" - also schlechtere Hände dazu zu bringen, dich auszubezahlen. `;
      if (isWetBoard && context.street !== 'river') {
        theory += `Das Board ist sehr "wet" (koordiniert). Du musst hier signifikant größer setzen (Protection Bet), um Draws unrentabel zu machen.`;
      } else if (isPairedBoard) {
        theory += `Auf einem gepaarten Board sind gegnerische Two-Pairs unwahrscheinlicher. Du extrahierst Value vor allem von schwächeren Paaren.`;
      } else if (context.street !== 'river') {
        theory += `Das ${boardStr} Board ist relativ "dry" (trocken). Du kannst eine etwas kleinere Standard-Bet setzen, um den Gegner mit schwächeren Händen im Spiel zu halten.`;
      }
    } else if (handRank === HandRank.PAIR) {
      const isOverpair = handTitle.includes('Overpair');
      const isTopPair = handTitle.includes('Top Pair');
      
      if (isOverpair) {
        theory = `Overpair: Dein ${holeStr} ist ein starkes Paar, das höher ist als alle Karten auf dem ${boardStr} Board. `;
        if (isWetBoard) {
          theory += `Auf diesem "wet" Board musst du dringend setzen, um dich gegen Draws abzusichern (Protection).`;
        } else {
          theory += `Auf dem trockenen ${boardStr} Board bist du meist sicher vorne. Du setzt für Value gegen Top-Pairs.`;
        }
      } else if (isTopPair) {
        theory = `Top Pair: Dein ${holeStr} trifft auf dem ${boardStr} Board ein Top Pair. Das ist gut, aber verletzlich. `;
        if (isWetBoard) {
          theory += `Das Board ist gefährlich ("wet"). Eine Bet schützt deine Hand gegen Overcards und Draws.`;
        } else {
          theory += `Auf diesem trockenen Board setzt du für Value gegen mittlere Paare oder schlechtere Kicker.`;
        }
      } else {
        theory = `Middle / Bottom Pair: Dein ${holeStr} hat auf ${boardStr} etwas Showdown-Value, ist aber extrem anfällig für Overcards. Wenn du hier setzt, dann als Probing Bet oder als Bluff/Deny-Equity gegen Hände wie AK/AQ.`;
      }
      
      if (context.street === 'river') {
        theory = `Thin Value (River): Du hast eine moderate Made-Hand (${handTitle}). Da es keine Draws mehr gibt, setzt du klein, in der Hoffnung, dass eine noch schlechtere Hand callt.`;
      }
    } else if (isDraw) {
      theory = `Semi-Bluff: Dein ${holeStr} hat auf ${boardStr} aktuell noch keine fertige Hand, aber einen starken Draw (${analysisResult.handStructure?.totalOuts} Outs). Eine Bet gibt dir Fold Equity ODER die Chance deinen Draw zu treffen.`;
    } else {
      theory = `Bluff: Dein ${holeStr} hat auf ${boardStr} keine Showdown-Value. Eine Bet hier basiert rein auf der Annahme, dass der Gegner oft genug foldet (Fold Equity > Pot Odds).`;
    }
  } else if (analysisResult.optimalAction === 'call') {
    if (isDraw && context.street !== 'river') {
      theory = `Draw Call: Dein ${holeStr} hat auf ${boardStr} einen Draw. Deine Pot Odds (${(analysisResult.potOdds * 100).toFixed(1)}%) sind geringer als deine Hit-Wahrscheinlichkeit oder du hast gute Implied Odds. Ein Call ist mathematisch korrekt.`;
    } else if (isPairedBoard && handRank === HandRank.HIGH_CARD) {
      theory = `Float / Bluff-Catcher (Gepaartes Board): Auf dem ${boardStr} Board bluffen Gegner oft. Dennoch ist mit ${holeStr} ohne eigene Outs gegen eine echte Bet Vorsicht geboten.`;
    } else {
      theory = `Bluff Catcher / Pot Control: Dein ${holeStr} callt auf ${boardStr}, weil du glaubst, oft genug vorne zu sein, aber ein Raise würde nur bessere Hände im Spiel halten.`;
    }
  } else if (analysisResult.optimalAction === 'fold') {
    if (isDraw) {
      theory = `Draw Fold: Dein ${holeStr} Draw bekommt auf ${boardStr} nicht die nötigen Pot Odds (${(analysisResult.potOdds * 100).toFixed(1)}%), um profitabel zu callen. Langfristig verbrennst du Chips.`;
    } else if (isPairedBoard) {
      theory = `Disziplinierter Fold: Auf dem gepaarten ${boardStr} Board signalisiert eine Bet oft Trips oder ein starkes Paar. Ohne eigene Made-Hand oder Draws mit ${holeStr} sparst du Chips durch einen Fold.`;
    } else {
      theory = `Fold: Dein ${holeStr} verfehlt das ${boardStr} Board komplett oder ist zu schwach (${handTitle}). Die Bet des Gegners signalisiert Stärke.`;
    }
  } else if (analysisResult.optimalAction === 'check') {
    if (handRank >= HandRank.PAIR) {
      if (isWetBoard) {
        theory = `Check / Pot Control: Dein ${holeStr} hat auf ${boardStr} Showdown-Value (${handTitle}), aber das Board ist sehr "wet" (koordiniert). Du checkst, um den Pot nicht unnötig aufzublähen.`;
      } else {
        theory = `Pot Control / Trap: Mit ${holeStr} auf dem ${boardStr} Board checkst du, um die Größe des Pots zu kontrollieren oder eine Falle (Trap) für einen aggressiven Gegner zu stellen.`;
      }
    } else {
      if (isDraw && analysisResult.handStructure!.totalOuts >= 4) {
         theory = `Check mit Draw: Dein ${holeStr} hat auf ${boardStr} einen Draw (${analysisResult.handStructure?.totalOuts} Outs), aber keine Initiative. Du checkst in der Hoffnung auf eine kostenlose Karte (Free Card).`;
      } else {
         theory = `Check / Give Up: Dein ${holeStr} ist auf dem ${boardStr} Board wertlos (Trash). Du checkst, um kostenlos die nächste Karte zu sehen. Falls der Gegner setzt, wirst du folden.`;
      }
    }
  }

  return theory;
}
