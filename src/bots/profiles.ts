import { BotStyle } from '../types';

export interface BotProfile {
  style: BotStyle;
  name: string;
  description: string;
  
  vpip: number;          
  pfr: number;           
  threeBetPercent: number; 
  foldTo3Bet: number;    
  
  aggressionFactor: number;  
  cBetFrequency: number;     
  foldToCBet: number;        
  bluffFrequency: number;    
  
  tiltFactor: number;        
  positionAwareness: number; 
}

export const BOT_PROFILES: Record<BotStyle, BotProfile> = {
  rock: {
    style: 'rock',
    name: 'The Rock',
    description: 'Tight player, but will value bet aggressively when hit.',
    vpip: 18,
    pfr: 14,
    threeBetPercent: 8,
    foldTo3Bet: 0.65,
    aggressionFactor: 2.0,
    cBetFrequency: 0.55,
    foldToCBet: 0.60,
    bluffFrequency: 0.12,
    tiltFactor: 0.1,
    positionAwareness: 0.6,
  },
  shark: {
    style: 'shark',
    name: 'The Shark',
    description: 'Solid TAG player, frequent C-bets and 3-bets, position-aware.',
    vpip: 26,
    pfr: 22,
    threeBetPercent: 16,
    foldTo3Bet: 0.45,
    aggressionFactor: 3.5,
    cBetFrequency: 0.75,
    foldToCBet: 0.40,
    bluffFrequency: 0.35,
    tiltFactor: 0.3,
    positionAwareness: 0.9,
  },
  lag: {
    style: 'lag',
    name: 'The LAG',
    description: 'Loose aggressive maniac, heavy 3-bets and raise-bluffs.',
    vpip: 40,
    pfr: 34,
    threeBetPercent: 22,
    foldTo3Bet: 0.35,
    aggressionFactor: 4.8,
    cBetFrequency: 0.85,
    foldToCBet: 0.35,
    bluffFrequency: 0.55,
    tiltFactor: 0.7,
    positionAwareness: 0.85,
  },
  calling_station: {
    style: 'calling_station',
    name: 'The Calling Station',
    description: 'Loose player, calls frequently and raises medium pairs.',
    vpip: 48,
    pfr: 14,
    threeBetPercent: 6,
    foldTo3Bet: 0.25,
    aggressionFactor: 1.2,
    cBetFrequency: 0.35,
    foldToCBet: 0.15,
    bluffFrequency: 0.18,
    tiltFactor: 0.2,
    positionAwareness: 0.3,
  },
  balanced: {
    style: 'balanced',
    name: 'The Balanced',
    description: 'GTO-oriented, aggressive 3-betting and raise-bluffing balance.',
    vpip: 28,
    pfr: 24,
    threeBetPercent: 15,
    foldTo3Bet: 0.45,
    aggressionFactor: 3.2,
    cBetFrequency: 0.70,
    foldToCBet: 0.45,
    bluffFrequency: 0.35,
    tiltFactor: 0.2,
    positionAwareness: 0.85,
  }
};

const POKER_NAMES = [
  'Johnny Blaze', 'Rounder Rick', 'Texas Dolly', 'All-in Alice', 
  'Foldin\' Frank', 'River Rat', 'Check-Raise Charlie', 'Bluffing Bob',
  'Suited Suzy', 'Cooler Craig', 'Tiltin\' Tim', 'Sharky Sam', 
  'GTO Greg', 'Nit Nancy', 'Calling Colin', 'Donk Dan', 'Value Vanessa'
];

export function getRandomBotNames(count: number = 1): string[] {
  const shuffled = [...POKER_NAMES].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
}
