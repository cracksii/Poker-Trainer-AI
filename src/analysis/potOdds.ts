export function calculatePotOdds(potSize: number, toCall: number): number {
  if (toCall <= 0) return 0;
  return toCall / (potSize + toCall);
}

export function calculateImpliedOdds(
  potSize: number,
  toCall: number,
  effectiveStack: number,
  drawStrength: number
): number {
  if (toCall <= 0) return 0;
  // Estimate future bets we can extract if we hit our draw
  const expectedFutureWinnings = effectiveStack * drawStrength;
  const effectivePot = potSize + expectedFutureWinnings;
  return toCall / (effectivePot + toCall);
}

export function calculateReverseImpliedOdds(
  potSize: number,
  toCall: number,
  handStrength: number,
  boardDanger: number
): number {
  if (toCall <= 0) return 0;
  // Estimate future losses if opponent hits their draw and we pay off
  const expectedFutureLosses = potSize * boardDanger * handStrength;
  const effectivePot = Math.max(0, potSize - expectedFutureLosses);
  return toCall / (effectivePot + toCall);
}

export function calculateBreakEvenEquity(potSize: number, toCall: number): number {
  return calculatePotOdds(potSize, toCall);
}

export function calculateExpectedValue(
  equity: number,
  potSize: number,
  toCall: number
): number {
  // EV = (Probability of winning * Amount won) - (Probability of losing * Amount lost)
  // Amount won = potSize (current pot before call)
  // Amount lost = toCall
  return (equity * potSize) - ((1 - equity) * toCall);
}
