import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';
import { exportTournamentToJson, deleteTournamentHistory } from '../store/handHistory';

export const ReviewPage: React.FC = () => {
  const navigate = useNavigate();
  const store = useGameStore();

  useEffect(() => {
    store.loadSavedTournaments();
  }, []);

  const formatMode = (mode: string) => {
    switch(mode) {
      case 'standard': return '🎮 Standard';
      case 'interactive': return '📚 Interaktiv';
      case 'assisted': return '🤝 Unterstützt';
      default: return mode;
    }
  };

  const sortedTournaments = [...(store.savedTournaments || [])].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white !p-8">
      <div className="max-w-5xl mx-auto !space-y-8">
        
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 !pb-6 border-b border-gray-800">
          <div>
            <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-wider !mb-2 text-white">
              Turnier-Verlauf & Review
            </h1>
            <p className="text-gray-400 text-sm">
              Analysiere vergangene Turniere, Hände, Leaks und deine Entscheidungsqualität.
            </p>
          </div>
          <button 
            onClick={() => navigate('/')}
            className="!px-6 !py-2.5 bg-gray-800 hover:bg-gray-700 text-white font-bold rounded-xl transition-colors border border-gray-700 cursor-pointer shadow-md text-sm"
          >
            ← Hauptmenü
          </button>
        </div>

        {/* List */}
        {sortedTournaments.length > 0 ? (
          <div className="!space-y-4">
            {sortedTournaments.map(tournament => {
              const decisions = tournament.playerDecisions || [];
              const optimalCount = decisions.filter(d => ['optimal', 'good'].includes(d.analysis?.rating || '')).length;
              const accuracy = decisions.length > 0 ? Math.round((optimalCount / decisions.length) * 100) : null;

              return (
                <div 
                  key={tournament.id}
                  className="bg-gray-900/90 border border-gray-800 hover:border-blue-500/50 rounded-2xl !p-6 transition-all cursor-pointer flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 group hover:bg-gray-900 shadow-lg hover:shadow-blue-500/10"
                  onClick={() => navigate(`/review/${tournament.id}`)}
                >
                  <div className="flex-1 !space-y-2">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-sm text-gray-400 font-mono">
                        {new Date(tournament.date).toLocaleDateString('de-DE')} • {new Date(tournament.date).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="bg-gray-800 text-xs !px-2.5 !py-1 rounded-md text-gray-300 font-medium border border-gray-700/60">
                        {formatMode(tournament.mode)}
                      </span>
                      {accuracy !== null && (
                        <span className={`text-xs !px-2.5 !py-1 rounded-md font-bold ${
                          accuracy >= 80 ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60' :
                          accuracy >= 60 ? 'bg-amber-950/80 text-amber-400 border border-amber-800/60' :
                          'bg-red-950/80 text-red-400 border border-red-800/60'
                        }`}>
                          🎯 {accuracy}% Accuracy
                        </span>
                      )}
                    </div>

                    <h3 className="text-xl font-bold flex items-center gap-2 text-white">
                      {tournament.config.playerCount}-Spieler Turnier 
                      <span className="text-gray-500 font-normal text-sm">
                        ({tournament.hands.length} Hände, {decisions.length} Entscheidungen)
                      </span>
                    </h3>
                  </div>
                  
                  <div className="flex items-center gap-4 sm:gap-6 self-end sm:self-center">
                    <div className="text-right">
                      <span className="text-[11px] text-gray-500 uppercase tracking-widest block !mb-1 font-semibold">
                        Ergebnis
                      </span>
                      {tournament.finalPlacement === 'DNF' || tournament.isDNF ? (
                        <span className="text-xl font-black text-rose-400 bg-rose-500/10 border border-rose-500/30 px-3 py-0.5 rounded-lg inline-block">
                          DNF
                        </span>
                      ) : (
                        <span className={`text-2xl font-black ${
                          tournament.finalPlacement === 1 ? 'text-amber-400' : 
                          tournament.finalPlacement === 2 ? 'text-slate-300' : 
                          tournament.finalPlacement === 3 ? 'text-amber-600' : 'text-gray-400'
                        }`}>
                          {tournament.finalPlacement === 1 ? '🏆 1. Platz' : `${tournament.finalPlacement}. Platz`}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          exportTournamentToJson(tournament);
                        }}
                        className="!px-3 !py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 hover:text-white rounded-xl text-xs font-bold border border-gray-700 flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                        title="Gesamtes Turnier als JSON herunterladen"
                      >
                        📥 JSON
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm('Möchtest du diesen Turnier-Eintrag wirklich löschen?')) {
                            deleteTournamentHistory(tournament.id);
                            store.loadSavedTournaments();
                          }
                        }}
                        className="!px-2.5 !py-2 bg-gray-900 hover:bg-rose-950 text-gray-500 hover:text-rose-400 rounded-xl text-xs font-bold border border-gray-800 hover:border-rose-800 transition-colors cursor-pointer"
                        title="Turnier löschen"
                      >
                        🗑️
                      </button>

                      <div className="w-9 h-9 rounded-full bg-blue-900/30 text-blue-400 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity ml-1">
                        →
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center !py-20 bg-gray-900/50 rounded-2xl border border-gray-800 border-dashed !p-8">
            <div className="text-5xl !mb-4 opacity-50">📭</div>
            <h3 className="text-xl font-bold text-gray-300 !mb-2">Noch keine Turniere gespeichert</h3>
            <p className="text-gray-500 text-sm">Spiele ein Turnier, um deinen Verlauf und die Analyse hier zu sehen.</p>
          </div>
        )}

      </div>
    </div>
  );
};
