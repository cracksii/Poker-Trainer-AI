import { TournamentHistory, HandSnapshot, DecisionRecord, AnalysisContext } from '../types/index';
import { evaluateDecision } from '../analysis/decisionEvaluator';

export function deduplicateTournament(tournament: TournamentHistory): TournamentHistory {
  if (!tournament) return tournament;
  
  // Deduplicate hands by handNumber
  const handsMap = new Map<number, HandSnapshot>();
  (tournament.hands || []).forEach(h => {
    if (h && typeof h.handNumber === 'number') {
      handsMap.set(h.handNumber, h);
    }
  });
  tournament.hands = Array.from(handsMap.values()).sort((a, b) => a.handNumber - b.handNumber);

  // Deduplicate decisions
  const decisionsMap = new Map<string, DecisionRecord>();
  (tournament.playerDecisions || []).forEach((d, idx) => {
    if (d && typeof d.handNumber === 'number') {
      const key = `${d.handNumber}_${d.street}_${d.action?.timestamp || idx}`;
      decisionsMap.set(key, d);
    }
  });
  tournament.playerDecisions = Array.from(decisionsMap.values());

  // Re-evaluate stored decision records to apply latest evaluator fixes (e.g. all-in opponent / short stack caps)
  (tournament.playerDecisions || []).forEach(d => {
    if (d && d.gameState && d.action && d.street) {
      const handSnap = (tournament.hands || []).find(h => h.handNumber === d.handNumber);
      const blindLevel = handSnap?.blindLevel || tournament.config?.blindLevels?.[0] || { smallBlind: 25, bigBlind: 50, ante: 0, duration: 10 };
      const opponentCount = d.gameState.activePlayers ? Math.max(1, d.gameState.activePlayers - 1) : 1;

      let canRaise: boolean | undefined = undefined;
      if (handSnap) {
        const activeOtherPlayers = (handSnap.players || []).filter(p => p.id !== 'human' && !p.isEliminated);
        const nonAllInOthers = activeOtherPlayers.filter(p => p.chips > 0);
        if (nonAllInOthers.length === 0) {
          canRaise = false;
        }
      }

      const context: AnalysisContext = {
        holeCards: d.gameState.holeCards || [],
        communityCards: d.gameState.communityCards || [],
        pot: d.gameState.pot || 0,
        toCall: d.gameState.toCall || 0,
        playerChips: d.gameState.playerChips || 0,
        opponentCount,
        position: d.gameState.position || 'CO',
        street: d.street,
        actions: handSnap?.actions || [[], [], [], []],
        blindLevel,
        canRaise,
        equity: d.analysis?.equity
      };

      try {
        d.analysis = evaluateDecision(context, {
          action: d.action.action,
          amount: d.action.amount || 0
        });
      } catch (err) {
        // Keep existing analysis if re-evaluation fails
      }
    }
  });

  // Auto-heal tournaments falsely marked as DNF when Hero actually busted with 0 chips
  if (tournament.finalPlacement === 'DNF' || tournament.isDNF) {
    const sortedHands = tournament.hands || [];
    if (sortedHands.length > 0) {
      const lastHand = sortedHands[sortedHands.length - 1];
      const hero = lastHand.players?.find(p => p.id === 'human');
      if (hero && hero.chips <= 0) {
        const remainingWithChips = (lastHand.players || []).filter(p => p.chips > 0 && p.id !== 'human').length;
        tournament.finalPlacement = remainingWithChips + 1;
        tournament.isDNF = false;
      }
    }
  }

  return tournament;
}

export function saveTournamentHistory(history: TournamentHistory): void {
  const cleanHistory = deduplicateTournament(history);
  const histories = loadTournamentHistories();
  const existingIndex = histories.findIndex(h => h.id === cleanHistory.id);
  
  if (existingIndex >= 0) {
    histories[existingIndex] = cleanHistory;
  } else {
    histories.push(cleanHistory);
  }
  
  localStorage.setItem('poker_trainer_histories', JSON.stringify(histories));
}

export function loadTournamentHistories(): TournamentHistory[] {
  try {
    const data = localStorage.getItem('poker_trainer_histories');
    if (data) {
      const parsed: TournamentHistory[] = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed.map(t => deduplicateTournament(t));
      }
    }
  } catch (error) {
    console.error('Failed to load tournament histories:', error);
  }
  return [];
}

export function deleteTournamentHistory(id: string): void {
  const histories = loadTournamentHistories();
  const updated = histories.filter(h => h.id !== id);
  localStorage.setItem('poker_trainer_histories', JSON.stringify(updated));
}

export function generateTournamentId(): string {
  return `tourney_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export function downloadJsonFile(data: unknown, filename: string): void {
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportTournamentToJson(tournament: TournamentHistory): void {
  const clean = deduplicateTournament(JSON.parse(JSON.stringify(tournament)));
  const dateStr = new Date(clean.date).toISOString().replace(/[:.]/g, '-');
  const filename = `turnier_${clean.id}_${dateStr}.json`;
  downloadJsonFile(clean, filename);
}

export function exportHandToJson(hand: HandSnapshot, tournament?: TournamentHistory): void {
  const handDecisions = tournament?.playerDecisions?.filter(d => d.handNumber === hand.handNumber) || [];
  const exportData = {
    hand,
    decisions: handDecisions,
    tournamentContext: {
      tournamentId: tournament?.id,
      date: tournament?.date,
      mode: tournament?.mode,
      config: tournament?.config
    }
  };
  const filename = `hand_${hand.handNumber}_turnier_${tournament?.id || 'export'}.json`;
  downloadJsonFile(exportData, filename);
}
