import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ActionType } from '../types';

export interface ActionPanelProps {
  isPlayerTurn: boolean;
  toCall: number;
  rawToCall?: number;
  minRaise: number;
  maxRaise: number;
  potSize: number;
  smallBlind: number;
  playerStack?: number;
  activePlayerName?: string;
  isHeroFolded?: boolean;
  isHeroAllIn?: boolean;
  isHeroEliminated?: boolean;
  onAction: (action: ActionType, amount?: number) => void;
  onSkip?: () => void;
  onRequestTip?: () => void;
  showTipButton?: boolean;
}

export const ActionPanel: React.FC<ActionPanelProps> = ({
  isPlayerTurn,
  toCall,
  rawToCall,
  minRaise,
  maxRaise,
  potSize,
  smallBlind,
  playerStack = 0,
  activePlayerName,
  isHeroFolded = false,
  isHeroAllIn = false,
  isHeroEliminated = false,
  onAction,
  onSkip,
  onRequestTip,
  showTipButton
}) => {
  const [raiseAmount, setRaiseAmount] = useState<number>(minRaise);
  const [digitBuffer, setDigitBuffer] = useState<string>('');
  const bufferTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Computed rounded bet amount (nearest multiple of smallBlind, or clamped to maxRaise)
  const currentRounded = useMemo(() => {
    if (raiseAmount >= maxRaise) return maxRaise;
    if (raiseAmount <= 0) return 0;
    const rounded = Math.round(raiseAmount / smallBlind) * smallBlind;
    return Math.min(rounded, maxRaise);
  }, [raiseAmount, maxRaise, smallBlind]);

  const updateDigitBuffer = (newBuffer: string) => {
    setDigitBuffer(newBuffer);
    if (bufferTimerRef.current) {
      clearTimeout(bufferTimerRef.current);
    }
    bufferTimerRef.current = setTimeout(() => {
      setDigitBuffer('');
      setRaiseAmount(prev => {
        const rounded = Math.round(prev / smallBlind) * smallBlind;
        return rounded >= minRaise ? Math.min(rounded, maxRaise) : minRaise;
      });
    }, 3000);
  };

  // Only update raise amount when Hero's turn becomes active or legal minRaise changes for Hero
  useEffect(() => {
    if (isPlayerTurn) {
      setRaiseAmount(minRaise);
      setDigitBuffer('');
    }
  }, [minRaise, isPlayerTurn]);

  const canCheck = toCall === 0;
  const isAllInCall = playerStack <= toCall;
  const effectiveCallAmount = isAllInCall ? playerStack : toCall;
  
  const handleRaiseChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setRaiseAmount(val);
    setDigitBuffer('');
  };

  const setPresetRaise = (multiplier: number, isPotMultiple = true) => {
    let amount = 0;
    if (isPotMultiple) {
      amount = toCall + Math.floor(potSize * multiplier);
    } else {
      amount = minRaise; // 'min' preset
    }
    
    // Clamp & round to smallBlind
    if (amount < maxRaise) {
      amount = Math.round(amount / smallBlind) * smallBlind;
      amount = Math.max(minRaise, Math.min(amount, maxRaise));
    } else {
      amount = maxRaise;
    }
    setRaiseAmount(amount);
    setDigitBuffer('');
  };

  // Calculate pot odds for display
  const totalPotAfterCall = potSize + effectiveCallAmount;
  const potOdds = effectiveCallAmount > 0 && totalPotAfterCall > 0 
    ? (effectiveCallAmount / totalPotAfterCall) * 100 
    : 0;

  const submitBetAction = () => {
    if (currentRounded < minRaise && currentRounded < maxRaise) {
      return;
    }
    const finalAmount = Math.min(currentRounded, maxRaise);
    onAction(finalAmount >= maxRaise ? 'all_in' : (canCheck ? 'bet' : 'raise'), finalAmount);
  };

  // Keyboard shortcuts when it's Hero's turn
  useEffect(() => {
    if (!isPlayerTurn) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName;
      const isInputFocused = ['INPUT', 'TEXTAREA'].includes(targetTag);
      const key = e.key.toLowerCase();

      // If user is focused on numeric input and presses Enter or 'R'
      if (isInputFocused) {
        if (e.key === 'Enter' || key === 'r') {
          e.preventDefault();
          if (maxRaise > toCall) {
            submitBetAction();
          }
        }
        return;
      }

      // 0-9 Digit typing directly on screen
      if (e.key >= '0' && e.key <= '9' && maxRaise > toCall) {
        e.preventDefault();
        const nextBuffer = digitBuffer + e.key;
        updateDigitBuffer(nextBuffer);
        const numVal = parseInt(nextBuffer, 10);
        if (!isNaN(numVal)) {
          setRaiseAmount(numVal);
        }
        return;
      }

      // Backspace to edit typed number
      if (e.key === 'Backspace' && maxRaise > toCall && digitBuffer.length > 0) {
        e.preventDefault();
        const nextBuffer = digitBuffer.slice(0, -1);
        updateDigitBuffer(nextBuffer);
        if (nextBuffer.length === 0) {
          setRaiseAmount(0);
        } else {
          const numVal = parseInt(nextBuffer, 10);
          if (!isNaN(numVal)) {
            setRaiseAmount(numVal);
          }
        }
        return;
      }

      // Delete or Escape to clear digit buffer
      if ((e.key === 'Escape' || e.key === 'Delete') && maxRaise > toCall) {
        e.preventDefault();
        setDigitBuffer('');
        setRaiseAmount(minRaise);
        return;
      }

      // F = Fold
      if (key === 'f') {
        e.preventDefault();
        onAction('fold');
      } 
      // C or Space = Check / Call
      else if (key === 'c' || e.code === 'Space') {
        e.preventDefault();
        onAction(canCheck ? 'check' : (isAllInCall ? 'all_in' : 'call'), effectiveCallAmount);
      } 
      // R = Bet / Raise
      else if (key === 'r') {
        e.preventDefault();
        if (maxRaise > toCall) {
          submitBetAction();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlayerTurn, canCheck, toCall, isAllInCall, effectiveCallAmount, minRaise, maxRaise, currentRounded, digitBuffer, onAction]);

  // 1. Hero Eliminated View
  if (isHeroEliminated) {
    return (
      <div className="fixed bottom-0 left-0 right-0 bg-gray-900/95 border-t border-gray-800 p-4 z-50 shadow-2xl backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">💀</span>
            <div>
              <div className="text-sm font-bold text-rose-400">Ausgeschieden</div>
              <div className="text-xs text-gray-400">Du hast in diesem Turnier alle Chips verloren</div>
            </div>
          </div>
          <div className="text-xs font-mono text-gray-500">
            Zuschauer-Modus
          </div>
        </div>
      </div>
    );
  }

  // 2. Hero Folded View
  if (isHeroFolded) {
    return (
      <div className="fixed bottom-0 left-0 right-0 bg-gray-900/95 border-t border-gray-800 p-4 z-50 shadow-2xl backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row gap-4 items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex flex-col">
              <span className="text-[11px] text-gray-400 font-semibold uppercase tracking-wider">Dein Stack</span>
              <span className="text-emerald-400 font-mono font-bold text-lg tracking-tight">
                ${playerStack.toLocaleString('en-US')}
              </span>
            </div>
            <div className="h-8 w-px bg-gray-800 hidden sm:block" />
            <div className="flex items-center gap-2 bg-rose-950/40 border border-rose-800/50 rounded-xl px-3 py-1.5">
              <span className="text-sm">🚫</span>
              <div>
                <div className="text-xs font-bold text-rose-300">Ausgestiegen (Gefoldet)</div>
                <div className="text-[10px] text-rose-400/80">Warte auf das Ende dieser Hand</div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-xs text-gray-400 flex items-center gap-2 bg-black/40 px-3 py-1.5 rounded-lg border border-gray-800">
              <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-ping" />
              <span>{activePlayerName ? `${activePlayerName} ist am Zug...` : 'Hand läuft...'}</span>
            </div>
            {onSkip && (
              <button
                onClick={onSkip}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-blue-950/50 hover:scale-105 active:scale-95"
              >
                <span>⚡ Hand vorspulen</span>
                <kbd className="bg-blue-900 border border-blue-400/50 px-1.5 py-0.5 rounded text-[10px] font-mono">Space</kbd>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. Hero All-In View
  if (isHeroAllIn) {
    return (
      <div className="fixed bottom-0 left-0 right-0 bg-gray-900/95 border-t border-gray-800 p-4 z-50 shadow-2xl backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row gap-4 items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex flex-col">
              <span className="text-[11px] text-gray-400 font-semibold uppercase tracking-wider">Dein Stack</span>
              <span className="text-amber-400 font-mono font-bold text-lg tracking-tight">
                $0 <span className="text-xs font-semibold text-amber-500">(All-In)</span>
              </span>
            </div>
            <div className="h-8 w-px bg-gray-800 hidden sm:block" />
            <div className="flex items-center gap-2 bg-amber-950/40 border border-amber-800/50 rounded-xl px-3 py-1.5">
              <span className="text-sm">🔥</span>
              <div>
                <div className="text-xs font-bold text-amber-300">All-In!</div>
                <div className="text-[10px] text-amber-400/80">Alle deine Chips sind im Pot – Warte auf Showdown</div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-xs text-gray-400 flex items-center gap-2 bg-black/40 px-3 py-1.5 rounded-lg border border-gray-800">
              <span className="inline-block w-2 h-2 rounded-full bg-amber-500 animate-ping" />
              <span>{activePlayerName ? `${activePlayerName} ist am Zug...` : 'Showdown steht bevor...'}</span>
            </div>
            {onSkip && (
              <button
                onClick={onSkip}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-950/50 hover:scale-105 active:scale-95"
              >
                <span>⚡ Hand vorspulen</span>
                <kbd className="bg-amber-900 border border-amber-400/50 px-1.5 py-0.5 rounded text-[10px] font-mono">Space</kbd>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isRaiseDisabled = !isPlayerTurn || maxRaise <= toCall || (currentRounded < minRaise && currentRounded < maxRaise) || (currentRounded <= toCall && !canCheck);

  return (
    <div className={`fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-700 p-4 z-50 shadow-2xl transition-all duration-300 ${!isPlayerTurn ? 'bg-gray-950/90' : ''}`}>
      <div className="max-w-5xl mx-auto flex flex-col md:flex-row gap-6 items-center justify-between">
        
        {/* Left: Always Hero's personal stack & Pot context */}
        <div className="flex flex-col gap-1 min-w-[180px]">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-gray-400 font-semibold uppercase tracking-wider">Dein Stack:</span>
            <span className="text-emerald-400 font-mono font-bold text-base tracking-tight">
              ${playerStack.toLocaleString('en-US')}
            </span>
          </div>

          {isPlayerTurn && toCall > 0 && showTipButton && (
            <div className="text-xs text-gray-300">
              <span className="text-gray-500">Pot Odds: </span>
              <span className="font-mono">{potOdds.toFixed(1)}%</span>
              <span className="text-gray-500 text-[10px] ml-1">({potOdds.toFixed(1)}% req)</span>
            </div>
          )}

          {!isPlayerTurn && (
            <div className="text-[11px] text-gray-400 font-mono">
              Pot: <span className="text-white font-bold">${potSize.toLocaleString('en-US')}</span>
              {toCall > 0 && (
                <span className="ml-1 text-blue-400">
                  (zu callen: ${effectiveCallAmount})
                </span>
              )}
            </div>
          )}
          
          {isPlayerTurn && showTipButton && onRequestTip && (
            <button 
              onClick={onRequestTip}
              className="flex items-center gap-1.5 text-yellow-400 hover:text-yellow-300 text-xs font-bold bg-yellow-900/30 px-2.5 py-1 rounded-lg border border-yellow-700/50 transition-colors w-max mt-0.5 cursor-pointer"
            >
              💡 Get Tip
            </button>
          )}
        </div>

        {/* Center: When it is Bot's turn -> Calm "Waiting for Bot" status */}
        {!isPlayerTurn && (
          <div className="flex-1 w-full flex items-center justify-center px-4">
            <div className="flex items-center gap-2.5 bg-gray-800/80 border border-gray-700/60 rounded-xl px-4 py-2 text-sm text-gray-300 shadow-inner">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse" />
              <span className="font-bold text-white">{activePlayerName || 'Gegner'}</span>
              <span className="text-gray-400 text-xs">ist am Zug...</span>
            </div>
          </div>
        )}

        {/* Center: When it is Hero's turn -> Interactive Slider & Presets */}
        {isPlayerTurn && (
          <>
            {maxRaise > toCall && minRaise < maxRaise && (
              <div className="flex-1 w-full flex flex-col gap-3 px-4">
                <div className="flex justify-between gap-1 text-xs font-bold text-gray-400">
                  <button onClick={() => setPresetRaise(1, false)} className="hover:text-white px-2 py-1 bg-gray-800 rounded cursor-pointer">Min</button>
                  <button onClick={() => setPresetRaise(1/3)} className="hover:text-white px-2 py-1 bg-gray-800 rounded cursor-pointer">1/3 Pot</button>
                  <button onClick={() => setPresetRaise(1/2)} className="hover:text-white px-2 py-1 bg-gray-800 rounded cursor-pointer">1/2 Pot</button>
                  <button onClick={() => setPresetRaise(2/3)} className="hover:text-white px-2 py-1 bg-gray-800 rounded cursor-pointer">2/3 Pot</button>
                  <button onClick={() => setPresetRaise(1)} className="hover:text-white px-2 py-1 bg-gray-800 rounded cursor-pointer">Pot</button>
                  <button onClick={() => { setRaiseAmount(maxRaise); setDigitBuffer(''); }} className="hover:text-white px-2 py-1 bg-gray-800 rounded text-red-400 cursor-pointer">Max</button>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-gray-400 font-mono text-xs">${minRaise}</span>
                  <input 
                    type="range" 
                    min={minRaise} 
                    max={maxRaise} 
                    step={smallBlind}
                    value={currentRounded >= minRaise ? currentRounded : minRaise}
                    onChange={handleRaiseChange}
                    className="flex-1 accent-green-500 h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                  />
                  <span className="text-gray-400 font-mono text-xs">${maxRaise}</span>
                  
                  {/* Direct Numeric Input Box */}
                  <div className="flex items-center bg-gray-800 border border-gray-600 rounded-lg px-2 py-1 focus-within:border-green-400 focus-within:ring-1 focus-within:ring-green-400">
                    <span className="text-green-400 font-mono text-xs font-bold mr-1">$</span>
                    <input
                      type="number"
                      min={0}
                      max={maxRaise}
                      value={digitBuffer !== '' ? digitBuffer : (currentRounded > 0 ? currentRounded : minRaise)}
                      onChange={(e) => {
                        const str = e.target.value;
                        setDigitBuffer(str);
                        const val = Number(str);
                        setRaiseAmount(isNaN(val) ? 0 : val);
                      }}
                      onBlur={() => {
                        if (currentRounded >= minRaise) {
                          setRaiseAmount(currentRounded);
                          setDigitBuffer(currentRounded.toString());
                        } else {
                          setRaiseAmount(minRaise);
                          setDigitBuffer('');
                        }
                      }}
                      className="w-20 bg-transparent text-white font-mono text-sm font-bold focus:outline-none text-right"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* When stack is less than full minRaise, only All-In raise is available */}
            {maxRaise > toCall && minRaise >= maxRaise && (
              <div className="flex-1 w-full flex items-center justify-center px-4">
                <div className="bg-amber-900/30 border border-amber-700/50 rounded-xl px-4 py-2 text-center text-xs text-amber-300 font-semibold">
                  Rest-Stack (${maxRaise}) geht als All-In Raise in den Pot
                </div>
              </div>
            )}

            {/* When hero stack is less than or equal to call amount */}
            {maxRaise <= toCall && (
              <div className="flex-1 w-full flex items-center justify-center px-4">
                <div className="bg-blue-900/30 border border-blue-700/50 rounded-xl px-4 py-2 text-center text-xs text-blue-300 font-semibold">
                  Call (${effectiveCallAmount}) setzt deinen gesamten verbleibenden Stack All-In
                </div>
              </div>
            )}
          </>
        )}

        {/* Right: Main Action Buttons */}
        <div className={`flex gap-3 min-w-max transition-opacity duration-200 ${!isPlayerTurn ? 'opacity-40 pointer-events-none' : ''}`}>
          <button 
            className="action-btn fold w-28 flex flex-col items-center justify-center relative group cursor-pointer"
            onClick={() => onAction('fold')}
            disabled={!isPlayerTurn}
          >
            <span className="flex items-center gap-1.5">
              <span>Fold</span>
              <span className="!p-1 text-[10px] bg-red-900/80 border border-red-500/40 text-red-200 px-1.5 py-0.2 rounded font-mono">F</span>
            </span>
          </button>
          
          <button 
            className="action-btn check-call w-36 flex flex-col items-center justify-center relative group cursor-pointer"
            onClick={() => onAction(canCheck ? 'check' : (isAllInCall ? 'all_in' : 'call'), effectiveCallAmount)}
            disabled={!isPlayerTurn}
          >
            <span className="flex items-center gap-1.5">
              <span>{canCheck ? 'Check' : (isAllInCall ? 'All-In Call' : 'Call')}</span>
              <span className="!p-1 text-[10px] bg-blue-900/80 border border-blue-400/40 text-blue-200 px-1.5 py-0.2 rounded font-mono">C</span>
            </span>
            {!canCheck && (
              <span className="text-sm font-normal text-blue-200">
                ${effectiveCallAmount}
                {isAllInCall && <span className="text-[10px] text-amber-300 ml-1">(All-In)</span>}
              </span>
            )}
          </button>
          
          <button 
            className={`action-btn raise-bet w-40 flex flex-col items-center justify-center relative group cursor-pointer ${
              isRaiseDisabled ? 'opacity-50 cursor-not-allowed' : ''
            }`}
            onClick={submitBetAction}
            disabled={isRaiseDisabled}
          >
            <span className="flex items-center gap-1.5">
              <span>{currentRounded >= maxRaise ? 'All-In' : (canCheck ? 'Bet' : 'Raise To')}</span>
              <span className="!p-1 text-[10px] bg-green-900/80 border border-green-500/40 text-green-200 px-1.5 py-0.2 rounded font-mono">R</span>
            </span>
            {maxRaise > toCall && (
              <span className="text-sm font-normal text-green-200">
                ${currentRounded}
              </span>
            )}
          </button>
        </div>

      </div>
    </div>
  );
};
