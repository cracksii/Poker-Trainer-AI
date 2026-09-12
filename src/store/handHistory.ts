import { TournamentHistory, HandSnapshot, DecisionRecord } from '../types/index';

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
