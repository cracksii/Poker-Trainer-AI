import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ActionType } from '../types';

interface ActionPanelProps {
  isPlayerTurn: boolean;
  toCall: number;
  minRaise: number;
  maxRaise: number;
  potSize: number;
  smallBlind: number;
  playerStack?: number;
  onAction: (action: ActionType, amount?: number) => void;
  onRequestTip?: () => void;
  showTipButton?: boolean;
}

export const ActionPanel: React.FC<ActionPanelProps> = ({
  isPlayerTurn,
  toCall,
  minRaise,
  maxRaise,
  potSize,
  smallBlind,
  playerStack,
  onAction,
  onRequestTip,
  showTipButton
}) => {
  const [raiseAmount, setRaiseAmount] = useState<number>(minRaise);
  const [digitBuffer, setDigitBuffer] = useState<string>('');
  const bufferTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Computed rounded bet amount (nearest multiple of smallBlind, or 0 if < SB/2)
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

  // Update raise amount when minRaise or player turn changes
  useEffect(() => {
    setRaiseAmount(minRaise);
    setDigitBuffer('');
  }, [minRaise, isPlayerTurn]);

  const canCheck = toCall === 0;
  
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
  const totalPotAfterCall = potSize + toCall;
  const potOdds = toCall > 0 ? (toCall / totalPotAfterCall) * 100 : 0;

  const submitBetAction = () => {
    if (currentRounded < minRaise && currentRounded < maxRaise) {
      return;
    }
    const finalAmount = Math.min(currentRounded, maxRaise);
    onAction(finalAmount >= maxRaise ? 'all_in' : (canCheck ? 'bet' : 'raise'), finalAmount);
  };

  // Keyboard shortcuts when it's player turn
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
        onAction(canCheck ? 'check' : 'call');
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
  }, [isPlayerTurn, canCheck, toCall, minRaise, maxRaise, currentRounded, digitBuffer, onAction]);

  const isRaiseDisabled = maxRaise <= toCall || ((currentRounded < minRaise && currentRounded < maxRaise) || currentRounded === 0);

  return (
    <div className={`fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-700 p-4 z-50 shadow-2xl transition-opacity duration-300 ${!isPlayerTurn ? 'opacity-50 pointer-events-none' : ''}`}>
      <div className="max-w-5xl mx-auto flex flex-col md:flex-row gap-6 items-center justify-between">
        
        {/* Info & Assistance & Exact Stack */}
        <div className="flex flex-col gap-1.5 min-w-[180px]">
          {playerStack !== undefined && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-gray-400 font-semibold uppercase tracking-wider">Stack:</span>
              <span className="text-emerald-400 font-mono font-bold text-base tracking-tight">
                ${playerStack.toLocaleString('en-US')}
              </span>
            </div>
          )}

          {toCall > 0 && showTipButton && (
            <div className="text-xs text-gray-300">
              <span className="text-gray-500">Pot Odds: </span>
              <span className="font-mono">{potOdds.toFixed(1)}%</span>
              <span className="text-gray-500 text-[10px] ml-1">({potOdds.toFixed(1)}% req)</span>
            </div>
          )}
          
          {showTipButton && onRequestTip && (
            <button 
              onClick={onRequestTip}
              className="flex items-center gap-1.5 text-yellow-400 hover:text-yellow-300 text-xs font-bold bg-yellow-900/30 px-2.5 py-1 rounded-lg border border-yellow-700/50 transition-colors w-max mt-0.5"
            >
              💡 Get Tip
            </button>
          )}
        </div>

        {/* Raise Slider & Presets & Direct Numeric Input */}
        {maxRaise > toCall && (
          <div className="flex-1 w-full flex flex-col gap-3 px-4">
            <div className="flex justify-between gap-1 text-xs font-bold text-gray-400">
              <button onClick={() => setPresetRaise(1, false)} className="hover:text-white px-2 py-1 bg-gray-800 rounded">Min</button>
              <button onClick={() => setPresetRaise(1/3)} className="hover:text-white px-2 py-1 bg-gray-800 rounded">1/3 Pot</button>
              <button onClick={() => setPresetRaise(1/2)} className="hover:text-white px-2 py-1 bg-gray-800 rounded">1/2 Pot</button>
              <button onClick={() => setPresetRaise(2/3)} className="hover:text-white px-2 py-1 bg-gray-800 rounded">2/3 Pot</button>
              <button onClick={() => setPresetRaise(1)} className="hover:text-white px-2 py-1 bg-gray-800 rounded">Pot</button>
              <button onClick={() => { setRaiseAmount(maxRaise); setDigitBuffer(''); }} className="hover:text-white px-2 py-1 bg-gray-800 rounded text-red-400">Max</button>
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

        {/* Main Action Buttons */}
        <div className="flex gap-3 min-w-max">
          <button 
            className="action-btn fold w-28 flex flex-col items-center justify-center relative group"
            onClick={() => onAction('fold')}
          >
            <span className="flex items-center gap-1.5">
              <span>Fold</span>
              <span className="!p-1 text-[10px] bg-red-900/80 border border-red-500/40 text-red-200 px-1.5 py-0.2 rounded font-mono">F</span>
            </span>
          </button>
          
          <button 
            className="action-btn check-call w-32 flex flex-col items-center justify-center relative group"
            onClick={() => onAction(canCheck ? 'check' : 'call')}
          >
            <span className="flex items-center gap-1.5">
              <span>{canCheck ? 'Check' : 'Call'}</span>
              <span className="!p-1 text-[10px] bg-blue-900/80 border border-blue-400/40 text-blue-200 px-1.5 py-0.2 rounded font-mono">C</span>
            </span>
            {!canCheck && <span className="text-sm font-normal text-blue-200">${toCall}</span>}
          </button>
          
          <button 
            className={`action-btn raise-bet w-40 flex flex-col items-center justify-center relative group ${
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
