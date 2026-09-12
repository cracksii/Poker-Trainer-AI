import { calculateEquity } from './src/analysis/equity.ts';
console.time('10k sims');
calculateEquity([{rank: 'A', suit: 's'}, {rank: 'K', suit: 's'}], [], 8, 10000);
console.timeEnd('10k sims');
