import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';

export const ReviewPage: React.FC = () => {
  const navigate = useNavigate();
  const store = useGameStore();

  useEffect(() => {
    store.loadSavedTournaments();
  }, []);

  const formatMode = (mode: string) => {
    switch(mode) {
      case 'standard': return '🎮 Standard';
      case 'interactive': return '📚 Interactive';
      case 'assisted': return '🤝 Assisted';
      default: return mode;
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white p-8">
      <div className="max-w-4xl mx-auto">
        
        {/* Header */}
        <div className="flex justify-between items-center mb-12">
          <div>
            <h1 className="text-4xl font-black uppercase tracking-wider mb-2">Tournament History</h1>
            <p className="text-gray-400">Review your past tournaments and analyze your decisions.</p>
          </div>
          <button 
            onClick={() => navigate('/')}
            className="px-6 py-2 bg-gray-800 hover:bg-gray-700 text-white font-bold rounded-lg transition-colors border border-gray-700"
          >
            Back to Home
          </button>
        </div>

        {/* List */}
        {store.savedTournaments && store.savedTournaments.length > 0 ? (
          <div className="grid gap-4">
            {store.savedTournaments.map(tournament => (
              <div 
                key={tournament.id}
                className="bg-gray-900 border border-gray-800 hover:border-gray-600 rounded-xl p-6 transition-all cursor-pointer flex flex-col sm:flex-row justify-between items-center gap-4 group"
                onClick={() => navigate(`/review/${tournament.id}`)}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <span className="text-sm text-gray-500">{new Date(tournament.date).toLocaleDateString()} {new Date(tournament.date).toLocaleTimeString()}</span>
                    <span className="bg-gray-800 text-xs px-2 py-1 rounded text-gray-300">{formatMode(tournament.mode)}</span>
                  </div>
                  <h3 className="text-xl font-bold">
                    {tournament.config.playerCount}-Max Turbo 
                    <span className="text-gray-500 font-normal ml-2">({tournament.hands.length} hands)</span>
                  </h3>
                </div>
                
                <div className="flex items-center gap-6">
                  <div className="text-right">
                    <span className="text-xs text-gray-500 uppercase tracking-widest block mb-1">Finish</span>
                    <span className={`text-2xl font-black ${tournament.finalPlacement === 1 ? 'text-yellow-500' : 'text-white'}`}>
                      {tournament.finalPlacement}{tournament.finalPlacement === 1 ? 'st' : tournament.finalPlacement === 2 ? 'nd' : tournament.finalPlacement === 3 ? 'rd' : 'th'}
                    </span>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-blue-900/30 text-blue-400 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    →
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-20 bg-gray-900/50 rounded-2xl border border-gray-800 border-dashed">
            <div className="text-5xl mb-4 opacity-50">📭</div>
            <h3 className="text-xl font-bold text-gray-300 mb-2">No Tournaments Saved</h3>
            <p className="text-gray-500">Play a tournament to see your review history here.</p>
          </div>
        )}

      </div>
    </div>
  );
};
