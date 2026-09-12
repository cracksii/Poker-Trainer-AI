import { TournamentHistory } from '../types/index';

export function saveTournamentHistory(history: TournamentHistory): void {
  const histories = loadTournamentHistories();
  const existingIndex = histories.findIndex(h => h.id === history.id);
  
  if (existingIndex >= 0) {
    histories[existingIndex] = history;
  } else {
    histories.push(history);
  }
  
  localStorage.setItem('poker_trainer_histories', JSON.stringify(histories));
}

export function loadTournamentHistories(): TournamentHistory[] {
  try {
    const data = localStorage.getItem('poker_trainer_histories');
    if (data) {
      return JSON.parse(data);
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
