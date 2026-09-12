import { Card, Suit, Rank } from './src/engine/types';
import { analyzeHandStructure } from './src/analysis/handStructure';

const holeCards: Card[] = [{ rank: 'K', suit: 'h' }, { rank: 'Q', suit: 'd' }];
const communityCards: Card[] = [{ rank: '5', suit: 's' }, { rank: '5', suit: 'c' }, { rank: 'J', suit: 'd' }];

const result = analyzeHandStructure(holeCards, communityCards, 'flop');
console.log(result.outCategories);
