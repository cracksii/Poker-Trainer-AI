import React, { useMemo } from 'react';
import { Player, Card, Pot } from '../types';
import { PlayerSeat } from './PlayerSeat';
import { CardDisplay } from './CardDisplay';

import { useGameStore } from '../store/gameStore';

export interface BetOffset { dx: number; dy: number; }

// Hardcoded absolute pixel offsets (dx, dy) from the center of each player seat, tuned per position
const BET_OFFSET_PRESETS: Record<number, BetOffset[]> = {
  2: [
    { dx: 0, dy: -55 },
    { dx: 0, dy: 139 }
  ],
  3: [
    { dx: 0, dy: -55 },
    { dx: 156, dy: 81 },
    { dx: -147, dy: 81 }
  ],
  4: [
    { dx: 0, dy: -55 },
    { dx: 130, dy: 30 },
    { dx: 0, dy: 150 },
    { dx: -119, dy: 30 }
  ],
  5: [
    { dx: 0, dy: -55 },
    { dx: 124, dy: 20 },
    { dx: 15, dy: 145 },
    { dx: -13, dy: 145 },
    { dx: -105, dy: 20 }
  ],
  6: [
    { dx: 0, dy: -52 },
    { dx: 131, dy: 25 },
    { dx: 142, dy: 97 },
    { dx: 0, dy: 140 },
    { dx: -130, dy: 98 },
    { dx: -121, dy: 25 }
  ],
  7: [
    { dx: 0, dy: -55 },
    { dx: 102, dy: -12 },
    { dx: 107, dy: 49 },
    { dx: 17, dy: 143 },
    { dx: -17, dy: 143 },
    { dx: -111, dy: 52 },
    { dx: -102, dy: -12 }
  ],
  8: [
    { dx: 0, dy: -55 },
    { dx: 88, dy: -9 },
    { dx: 129, dy: 44 },
    { dx: 106, dy: 129 },
    { dx: 0, dy: 142 },
    { dx: -106, dy: 129 },
    { dx: -116, dy: 46 },
    { dx: -88, dy: -9 }
  ],
  9: [
    { dx: 0, dy: -58 },
    { dx: 87, dy: -45 },
    { dx: 108, dy: 28 },
    { dx: 104, dy: 76 },
    { dx: 17, dy: 144 },
    { dx: -17, dy: 144 },
    { dx: -104, dy: 76 },
    { dx: -108, dy: 28 },
    { dx: -87, dy: -45 }
  ]
};

/** Returns absolute per-player bet offsets. Uses tuned presets, or falls back to max 9 players. */
export function getDefaultBetOffsetScales(numPlayers: number): BetOffset[] {
  if (BET_OFFSET_PRESETS[numPlayers]) return BET_OFFSET_PRESETS[numPlayers];
  // Fallback to 9-player configuration if somehow larger
  return BET_OFFSET_PRESETS[9];
}

interface PokerTableProps {
  players: Player[];
  communityCards: Card[];
  pots: Pot[];
  dealerIndex: number;
  activePlayerIndex: number;
  showAllCards?: boolean;
  betOffsetScales?: BetOffset[];
  overrideShowdownResults?: { playerId: string; amount: number; handEval?: any }[] | null;
  className?: string;
}

export const PokerTable: React.FC<PokerTableProps> = ({ 
  players, 
  communityCards, 
  pots, 
  dealerIndex, 
  activePlayerIndex,
  showAllCards = false,
  betOffsetScales,
  overrideShowdownResults,
  className
}) => {
  const liveShowdownResults = useGameStore(state => state.showdownResults);
  const showdownResults = overrideShowdownResults !== undefined ? overrideShowdownResults : liveShowdownResults;

  // Calculate positions around the ellipse
  const positions = useMemo(() => {
    const numPlayers = players.length;
    return players.map((_, index) => {
      // Start from bottom (user usually at bottom) and go clockwise
      // Subtracting PI/2 starts us at the bottom (270 degrees)
      const angle = (index / numPlayers) * 2 * Math.PI + Math.PI / 2;
      
      // Ellipse formula: x = a * cos(t), y = b * sin(t)
      // Using percentages for positioning
      const a = 50; // x radius %
      const b = 50; // y radius %
      
      const left = 50 + a * Math.cos(angle);
      const top = 50 + b * Math.sin(angle);
      
      return { top: `${top}%`, left: `${left}%` };
    });
  }, [players.length]);

  const totalPot = pots.reduce((sum, pot) => sum + pot.amount, 0) + players.reduce((sum, p) => sum + (p.currentBet || 0), 0);

  const formatChips = (chips: number) => {
    if (chips >= 1000) return `${(chips / 1000).toFixed(1)}k`;
    return chips.toString();
  };

  return (
    <div className={`w-full max-w-5xl mx-auto aspect-[2/1] relative ${className || 'my-16'}`}>
      {/* Table Surface */}
      <div className="absolute inset-0 poker-table flex flex-col items-center justify-center">
        
        {/* Table Logo / Center Design */}
        <div className="absolute inset-0 flex items-center justify-center opacity-10 pointer-events-none">
          <div className="w-64 h-64 border-[12px] border-white rounded-full flex items-center justify-center">
            <span className="text-white text-4xl font-bold tracking-widest uppercase transform -rotate-12">Poker Trainer</span>
          </div>
        </div>

        {/* Community Cards */}
        <div className="flex gap-2 z-10 bg-black/20 p-4 rounded-2xl backdrop-blur-sm">
          {/* Always show 5 slots, fill with cards or empty spaces */}
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="w-12 h-16 sm:w-16 sm:h-24 rounded-lg border border-white/10 bg-black/30 shadow-inner flex items-center justify-center">
              {communityCards[i] && (
                <CardDisplay card={communityCards[i]} size="lg" />
              )}
            </div>
          ))}
        </div>

        {/* Pot Info / Winner Display */}
        {showdownResults && showdownResults.length > 0 ? (
          <div className="!p-5 mt-5 flex flex-col items-center bg-black/85 px-7 py-3 rounded-2xl border-2 border-yellow-400 shadow-[0_0_35px_rgba(250,204,21,0.5)] backdrop-blur-md z-20 animate-fade-in">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl animate-bounce">🏆</span>
              <span className="text-yellow-400 font-black text-lg tracking-wide uppercase">
                {showdownResults.map(r => {
                  const p = players.find(pl => pl.id === r.playerId);
                  return `${p?.name || 'Spieler'} gewinnt $${formatChips(r.amount)}`;
                }).join(' & ')}
              </span>
            </div>
            {showdownResults[0]?.handEval ? (
              <span className="text-xs font-semibold text-purple-200 mt-1 bg-purple-950/80 px-3 py-0.5 rounded-full border border-purple-600/50">
                🃏 {showdownResults[0].handEval.rankName}
              </span>
            ) : (
              <span className="text-xs text-gray-400 mt-1 italic">
                (Alle anderen Spieler haben gefoldet)
              </span>
            )}
          </div>
        ) : (
          <div className="!px-3 !py-2 !my-2 mt-6 flex flex-col items-center bg-black/40 px-6 py-2 rounded-full border border-yellow-600/30 backdrop-blur-md z-10">
            <div className="flex items-center gap-2">
              <div className="bg-yellow-600 border-2 border-yellow-400 rounded-full w-8 h-8 flex items-center justify-center text-[18px] font-bold text-white shadow-lg leading-none">
                $
              </div>
              <span className="text-yellow-400 font-mono font-bold text-2xl">{formatChips(totalPot)}</span>
            </div>
            {pots.length > 1 && (
              <div className="flex gap-2 mt-2 text-xs text-gray-400">
                {pots.map((pot, i) => (
                  <span key={i}>Side {i+1}: {formatChips(pot.amount)}</span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Player Seats */}
      {players.map((player, index) => {
        const win = showdownResults?.find(r => r.playerId === player.id);
        
        // Retrieve absolute bet offsets
        const defaults = getDefaultBetOffsetScales(players.length);
        const scale = betOffsetScales?.[index] ?? defaults[index] ?? { dx: 0, dy: 0 };
        const betOffsetX = scale.dx;
        const betOffsetY = scale.dy;
        
        return (
          <PlayerSeat
            key={player.id}
            player={player}
            isDealer={index === dealerIndex}
            isActive={index === activePlayerIndex}
            showCards={showAllCards || player.type === 'human' || player.id === 'player'}
            position={positions[index]}
            wonAmount={win?.amount}
            betOffset={{ x: betOffsetX, y: betOffsetY }}
          />
        );
      })}
    </div>
  );
};
