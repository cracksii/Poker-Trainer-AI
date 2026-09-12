import React, { useState } from 'react';
import { TournamentState, Player } from '../types';

interface TournamentInfoProps {
  tournamentState: TournamentState | null;
  players: Player[];
  handNumber: number;
}

export const TournamentInfo: React.FC<TournamentInfoProps> = ({ tournamentState, players, handNumber }) => {
  const [expanded, setExpanded] = useState(false);

  if (!tournamentState || !tournamentState.config) return null;

  const { config, currentLevelIndex, handsPlayedInLevel } = tournamentState;
  const currentLevel = config.blindLevels[currentLevelIndex];
  const activePlayers = players.filter(p => !p.isEliminated);
  
  // Sort for leaderboard
  const sortedPlayers = [...players].sort((a, b) => b.chips - a.chips);

  const formatChips = (chips: number) => {
    if (chips >= 1000) return `${(chips / 1000).toFixed(1)}k`;
    return chips.toString();
  };

  const progressPercent = Math.min(100, Math.max(0, (handsPlayedInLevel / config.handsPerLevel) * 100));

  return (
    <div className="fixed top-0 left-0 right-0 z-30 flex justify-center">
      <div className="bg-gray-900 border-b border-x border-gray-700 rounded-b-xl shadow-xl w-full max-w-3xl flex flex-col overflow-hidden transition-all duration-300 relative">
        
        {/* Main Bar */}
        <div 
          className="flex items-center justify-between !p-5 md:!px-8 md:!py-4 cursor-pointer hover:bg-gray-800/50 transition-colors"
          onClick={() => setExpanded(!expanded)}
        >
          {/* Level Info */}
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-gray-400 text-xs font-bold uppercase">Level {currentLevelIndex + 1}</span>
              <span className="text-white font-mono text-lg font-bold">
                {currentLevel.smallBlind}/{currentLevel.bigBlind}
              </span>
              {currentLevel.ante > 0 && (
                <span className="text-gray-400 text-xs">(+{currentLevel.ante})</span>
              )}
            </div>
            
            {/* Progress Bar */}
            <div className="w-full h-1.5 bg-gray-800 rounded-full mt-1 overflow-hidden flex relative group" title={`${config.handsPerLevel - handsPlayedInLevel} hands until next level`}>
              <div 
                className="h-full bg-blue-500 transition-all duration-500 ease-out" 
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Center Info */}
          <div className="text-center">
            <span className="text-gray-500 text-xs font-bold uppercase block">Players</span>
            <span className="text-white font-bold text-lg">{activePlayers.length}<span className="text-gray-500 text-sm">/{config.playerCount}</span></span>
          </div>

          <div className="text-center">
            <span className="text-gray-500 text-xs font-bold uppercase block">Hand</span>
            <span className="text-white font-bold text-lg">#{handNumber}</span>
          </div>

          {/* Toggle Icon */}
          <div className="text-gray-500">
            {expanded ? '▲' : '▼'}
          </div>
        </div>

        {/* Expanded Leaderboard */}
        {expanded && (
          <div className="bg-black/50 !p-6 border-t border-gray-800 max-h-60 overflow-y-auto">
            <h3 className="text-xs font-bold text-gray-500 uppercase mb-4">Chip Leaderboard</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {sortedPlayers.map((player, i) => (
                <div 
                  key={player.id} 
                  className={`flex justify-between items-center !p-3 rounded-lg ${
                    player.id === 'player' ? 'bg-blue-900/30 border border-blue-800/50' : 'bg-gray-800'
                  } ${player.isEliminated ? 'opacity-40 grayscale' : ''}`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-gray-500 font-mono w-4">{i + 1}</span>
                    <span className={`font-bold ${player.id === 'player' ? 'text-blue-300' : 'text-gray-300'} truncate max-w-[100px]`}>
                      {player.name}
                    </span>
                  </div>
                  <div className="flex flex-col items-end">
                    <span className="text-yellow-400 font-mono font-bold">{formatChips(player.chips)}</span>
                    {player.isEliminated && <span className="text-[10px] text-red-400 uppercase">Eliminated</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
