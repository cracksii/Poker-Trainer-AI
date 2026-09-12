import React from 'react';
import { Card } from '../types';

interface CardDisplayProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const CardDisplay: React.FC<CardDisplayProps> = ({ card, faceDown = false, size = 'md' }) => {
  const getSuitSymbol = (suit?: string) => {
    switch (suit) {
      case 'hearts': return '♥';
      case 'diamonds': return '♦';
      case 'clubs': return '♣';
      case 'spades': return '♠';
      default: return '';
    }
  };

  const getSuitColor = (suit?: string) => {
    if (suit === 'hearts' || suit === 'diamonds') return 'red';
    return 'black';
  };

  const sizeClasses = {
    sm: 'w-8 h-12 text-xs',
    md: 'w-12 h-16 text-sm',
    lg: 'w-16 h-24 text-lg'
  };

  if (faceDown || !card) {
    return (
      <div className={`card face-down ${sizeClasses[size]} deal-animation flex items-center justify-center rounded-lg shadow-md border-2 border-blue-400 bg-blue-900`}>
        <div className="w-full h-full border-2 border-dashed border-blue-400 opacity-30 rounded-md"></div>
      </div>
    );
  }

  const colorClass = getSuitColor(card.suit);

  return (
    <div className={`card ${colorClass} ${sizeClasses[size]} deal-animation flex flex-col items-center rounded-lg shadow-md bg-white border border-gray-300 relative`}>
      <div className="absolute top-1 left-1 flex flex-col items-center leading-none">
        <span className="font-bold">{card.rank}</span>
        <span>{getSuitSymbol(card.suit)}</span>
      </div>
      <div className="text-3xl absolute left-1/2 -translate-x-1/2" style={{ top: '45%' }}>
        {getSuitSymbol(card.suit)}
      </div>
    </div>
  );
};
