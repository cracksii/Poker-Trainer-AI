import { AnalysisContext, DecisionAnalysis, ActionType } from '../types';
import { evaluateHand } from '../engine/handEvaluator';
import { classifyPreflopHand } from './preflopMatrix';

export function generateExplanation(
  context: AnalysisContext,
  analysis: DecisionAnalysis,
  playerAction: { action: ActionType; amount: number },
  verbose: boolean
): { summary: string; details: string[] } {
  const details: string[] = [];
  const isPreflop = context.street === 'preflop';

  if (isPreflop && context.holeCards.length === 2) {
    const preflopInfo = classifyPreflopHand(context.holeCards[0], context.holeCards[1]);
    details.push(`Starthand: ${preflopInfo.notation} (${preflopInfo.category} - Tier ${preflopInfo.tier}).`);
    details.push(preflopInfo.description);
    details.push(`Spielbare Positionen: ${preflopInfo.playableFrom.join(', ')}.`);
    details.push(`Equity vs. Feld: ${(analysis.equity * 100).toFixed(1)}%.`);
  } else {
    const currentHand = evaluateHand([...context.holeCards, ...context.communityCards]);
    details.push(`Made Hand: ${currentHand.rankName}.`);
    details.push(`Equity: ${(analysis.equity * 100).toFixed(1)}% gegen die gegnerischen Ranges.`);
  }

  // Pot odds
  if (context.toCall > 0) {
    details.push(`Pot Odds: ${(analysis.potOdds * 100).toFixed(1)}% Equity für einen Call benötigt.`);
    if (analysis.equity >= analysis.potOdds) {
      details.push(`Die direkten Pot Odds rechtfertigen einen Call mathematisch.`);
    } else {
      details.push(`Die Pot Odds allein rechtfertigen keinen Call.`);
    }
  }

  // Action comparison
  const isPlayerAggressive = ['bet', 'raise', 'all_in'].includes(playerAction.action);
  const isOptimalAggressive = ['bet', 'raise', 'all_in'].includes(analysis.optimalAction);

  if (isPlayerAggressive && isOptimalAggressive) {
    const amount = analysis.optimalAmount || 0;
    if (amount > 0 && Math.abs(playerAction.amount - amount) / amount > 0.4) {
      details.push(`Die optimale Bet-Größe lag bei $${amount} (${analysis.optimalAction}).`);
    }
  } else if (playerAction.action !== analysis.optimalAction) {
    const amount = analysis.optimalAmount || 0;
    const recStr = amount > 0 
      ? `Der optimale Spielzug war ${analysis.optimalAction} $${amount}.`
      : `Der optimale Spielzug war ${analysis.optimalAction}.`;
    details.push(recStr);
  }

  let summary = '';
  switch (analysis.rating) {
    case 'optimal':
      summary = 'Optimaler Spielzug - perfekte mathematische Ausführung.';
      break;
    case 'good':
      summary = 'Gute Entscheidung - solider Spielzug mit minimaler Abweichung beim Sizing.';
      break;
    case 'acceptable':
      summary = 'Akzeptabel, obwohl andere Wege einen höheren Erwartungswert haben.';
      break;
    case 'suboptimal':
      summary = 'Suboptimaler Spielzug - lässt Value liegen oder gibt zu günstige Odds.';
      break;
    case 'mistake':
      summary = 'Fehler - negativer Erwartungswert (EV) auf lange Sicht.';
      break;
    case 'blunder':
      summary = 'Blunder - massiver Verlust von Equity.';
      break;
  }

  if (!verbose) {
    return {
      summary,
      details: details.slice(0, 3)
    };
  }

  return { summary, details };
}
