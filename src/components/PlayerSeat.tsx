import React from 'react';
import { Player } from '../types';
import { CardDisplay } from './CardDisplay';

interface PlayerSeatProps {
  player: Player;
  isDealer: boolean;
  isActive: boolean;
  showCards: boolean;
  position: { top: string; left: string };
  wonAmount?: number;
  betOffset?: { x: number; y: number };
}

export const PlayerSeat: React.FC<PlayerSeatProps> = ({ player, isDealer, isActive, showCards, position, wonAmount, betOffset }) => {
  const getBotStyleIcon = (style?: string) => {
    switch (style) {
      case 'rock': return '🪨';
      case 'shark': return '🦈';
      case 'lag': return '🔥';
      case 'calling_station': return '🛡️';
      case 'balanced': return '⚖️';
      default: return '🤖';
    }
  };

  const formatChips = (chips: number) => {
    if (chips >= 1000) return `${(chips / 1000).toFixed(1)}k`;
    return chips.toString();
  };

  let seatStatusClass = '';
  if (player.isEliminated) seatStatusClass = 'eliminated pointer-events-none !opacity-100';
  else if (player.folded) seatStatusClass = 'folded opacity-60';
  else if (wonAmount) seatStatusClass = 'z-30 scale-105';
  else if (isActive) seatStatusClass = 'active';
  else if (player.allIn && !player.isEliminated) seatStatusClass = 'ring-2 ring-red-500 animate-pulse';

  return (
    <div 
      className={`player-seat absolute min-w-[8rem] flex flex-col items-center -translate-x-1/2 -translate-y-1/2 ${seatStatusClass}`}
      style={{ top: position.top, left: position.left }}
    >
      {/* Current Bet (in front of player towards center) */}
      {player.currentBet > 0 && !wonAmount && (
        <div 
          className="absolute flex flex-col items-center z-20 pointer-events-none transition-transform duration-150 ease-out"
          style={{ 
            transform: `translate3d(${betOffset?.x ?? 0}px, ${betOffset?.y ?? -48}px, 0)`,
          }}
        >
          <div className="chip-animation flex flex-col items-center">
            <div className="bg-yellow-600 border-2 border-yellow-400 rounded-full w-7 h-7 flex items-center justify-center text-[15px] font-bold text-white shadow-lg leading-none">
              $
            </div>
            <span className="text-xs font-bold text-yellow-400 bg-black/60 px-1.5 rounded mt-0.5 whitespace-nowrap">
              {formatChips(player.currentBet)}
            </span>
          </div>
        </div>
      )}

      {/* Won Amount Animation */}
      {wonAmount && (
        <div className="absolute -top-16 flex flex-col items-center z-40 animate-bounce">
          <div className="!p-1 bg-yellow-400 border-2 border-white rounded-full px-3 py-1 shadow-[0_0_15px_rgba(250,204,21,0.8)]">
            <span className="text-black font-black text-sm whitespace-nowrap">+${formatChips(wonAmount)}</span>
          </div>
        </div>
      )}

      {/* Cards */}
      {!player.folded && !player.isEliminated && player.holeCards && player.holeCards.length > 0 && (
        <div className="flex -space-x-2 mb-2 z-10">
          {player.holeCards.map((card, i) => (
            <div key={i} className={i > 0 ? 'transform rotate-3 mt-1' : 'transform -rotate-3'}>
              <CardDisplay card={card} faceDown={!showCards && !wonAmount} size="sm" />
            </div>
          ))}
        </div>
      )}

      {/* Player Info Box */}
      <div className={`player-info-box bg-gray-900 border-2 ${wonAmount ? 'border-yellow-400 ring-2 ring-yellow-400/80 shadow-[0_0_20px_rgba(250,204,21,0.6)]' : isActive ? 'border-green-500 active-glow' : 'border-gray-700'} rounded-lg shadow-xl relative flex flex-col gap-2 w-full`}>
        {isDealer && (
          <div className="absolute -right-3 -top-3 w-6 h-6 bg-white rounded-full flex items-center justify-center text-black font-bold text-xs border border-gray-300 shadow-md">
            D
          </div>
        )}
        
        <div className="flex justify-between items-center gap-3">
          <span className="text-white font-bold text-sm whitespace-nowrap">{player.name}</span>
          {player.type === 'bot' && (
            <span className="text-sm" title={player.botStyle}>{getBotStyleIcon(player.botStyle)}</span>
          )}
        </div>
        
        <div className="flex justify-between items-center text-xs gap-3">
          <span className="text-gray-400">Chips:</span>
          <span className="text-yellow-400 font-mono font-bold">{formatChips(player.chips)}</span>
        </div>

        {player.isEliminated && (
          <div className="absolute inset-0 bg-black/30 rounded-md flex items-center justify-center pointer-events-none">
            <span className="text-white font-black tracking-widest uppercase text-xs rotate-[-6deg] bg-red-600 px-2.5 py-0.5 rounded border border-red-400 shadow-xl">
              Out
            </span>
          </div>
        )}

        {player.allIn && !player.isEliminated && !wonAmount && (
          <div className="absolute inset-0 bg-red-900/40 rounded-md flex items-center justify-center backdrop-blur-[1px]">
            <span className="text-white font-bold tracking-widest uppercase text-xs rotate-[-10deg]">All-In</span>
          </div>
        )}
        
        {wonAmount && (
          <div className="absolute inset-0 bg-yellow-500/20 rounded-md flex items-center justify-center backdrop-blur-[1px]">
            <span className="text-yellow-400 font-black tracking-widest uppercase text-xs rotate-[-10deg] drop-shadow-md">Winner!</span>
          </div>
        )}
      </div>
    </div>
  );
};
