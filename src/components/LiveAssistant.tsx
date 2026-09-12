import React, { useState } from 'react';
import { ActionType } from '../types';

interface LiveAssistantProps {
  tip: { 
    recommendedAction: ActionType; 
    recommendedAmount: number; 
    tip: string; 
    reasoning: string[] 
  } | null;
  onClose: () => void;
}

export const LiveAssistant: React.FC<any> = ({ tip, onClose }) => {
  const [isExpanded, setIsExpanded] = useState(true);

  if (!tip) return null;

  const analysis = tip.analysis;

  return (
    <div className="absolute top-24 right-4 z-40 w-96 bg-gray-900 border border-yellow-600/50 rounded-xl shadow-2xl overflow-hidden transition-all duration-300">
      {/* Header */}
      <div 
        className="bg-gradient-to-r from-yellow-900/40 to-gray-900 p-4 flex justify-between items-center cursor-pointer border-b border-yellow-700/30"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-2">
          <span className="text-xl">💡</span>
          <span className="font-bold text-yellow-500">Live Kontrollzentrale</span>
        </div>
        <div className="flex items-center gap-2">
          <button className="text-gray-400 hover:text-white transition-colors">
            {isExpanded ? '▼' : '▲'}
          </button>
          <button 
            className="text-gray-400 hover:text-red-400 ml-1 transition-colors"
            onClick={(e) => { e.stopPropagation(); onClose(); }}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Content */}
      {isExpanded && (
        <div className="p-5 flex flex-col gap-3.5 max-h-[80vh] overflow-y-auto">
          
          {/* Made Hand Header */}
          {analysis?.handStructure && (
            <div className="bg-purple-950/30 rounded-lg p-3 border border-purple-800/40">
              <span className="text-purple-400 text-[10px] uppercase font-bold tracking-wider block mb-0.5">Aktuelle Hand</span>
              <div className="text-sm font-bold text-white flex items-center justify-between">
                <span>🃏 {analysis.handStructure.madeHandTitle}</span>
                <span className="text-[10px] bg-purple-900/60 text-purple-300 px-2 py-0.5 rounded font-normal">
                  {analysis.handStructure.madeHandTier}
                </span>
              </div>
            </div>
          )}

          {/* Recommended Action */}
          <div className="bg-black/40 rounded-lg p-3 border border-gray-800 flex justify-between items-center">
            <div>
              <span className="text-gray-400 text-[10px] uppercase tracking-wider block">Empfohlene Aktion</span>
              <div className="text-lg font-bold text-white capitalize flex items-baseline gap-1.5">
                <span>{tip.recommendedAction.replace('_', ' ')}</span>
                {tip.recommendedAmount > 0 && (
                  <span className="text-green-400 text-sm font-mono">${tip.recommendedAmount}</span>
                )}
              </div>
            </div>
            {analysis?.handStructure?.totalOuts > 0 && (
              <div className="text-right">
                <span className="text-gray-400 text-[10px] uppercase block">Draw Outs</span>
                <span className="text-amber-400 font-bold font-mono text-base">
                  +{analysis.handStructure.totalOuts} Outs
                </span>
              </div>
            )}
          </div>

          {/* Outs & Rule of 4/2 */}
          {analysis?.handStructure && analysis.handStructure.totalOuts > 0 && (
            <div className="bg-black/40 rounded-lg p-3 border border-amber-900/30 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="text-amber-400 font-bold uppercase text-[10px]">Outs Aufschlüsselung</span>
                <span className="text-[10px] text-gray-400">
                  {analysis.handStructure.outCategories.map((c: any) => `${c.name}: +${c.outsCount}`).join(', ')}
                </span>
              </div>
              
              <div className="bg-slate-900/80 p-2 rounded text-[11px] font-mono text-purple-200 border border-slate-800">
                {analysis.handStructure.ruleOfThumbExplanation}
              </div>
            </div>
          )}
          
          {/* Equity vs Pot Odds */}
          {analysis && (
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="bg-black/40 rounded-lg p-2.5 border border-gray-800">
                <span className="text-gray-500 text-[10px] uppercase block mb-0.5">Simulierte Equity</span>
                <span className="text-blue-400 font-bold font-mono text-base">{(analysis.equity * 100).toFixed(1)}%</span>
              </div>
              <div className="bg-black/40 rounded-lg p-2.5 border border-gray-800">
                <span className="text-gray-500 text-[10px] uppercase block mb-0.5">Pot Odds</span>
                <span className="text-yellow-400 font-bold font-mono text-base">{(analysis.potOdds * 100).toFixed(1)}%</span>
              </div>
            </div>
          )}

          {/* Expected Value */}
          {analysis && (
            <div className="bg-black/40 rounded-lg p-2.5 border border-gray-800">
              <span className="text-gray-500 text-[10px] uppercase block mb-1 text-center font-bold">Erwartungswert (EV in Chips)</span>
              <div className="flex justify-between text-xs font-mono px-2">
                <span className={analysis.expectedValue.fold >= 0 ? 'text-green-400' : 'text-red-400'}>
                  F: {analysis.expectedValue.fold > 0 ? '+' : ''}{analysis.expectedValue.fold.toFixed(1)}
                </span>
                <span className={analysis.expectedValue.call >= 0 ? 'text-green-400' : 'text-red-400'}>
                  C: {analysis.expectedValue.call > 0 ? '+' : ''}{analysis.expectedValue.call.toFixed(1)}
                </span>
                <span className={analysis.expectedValue.raise >= 0 ? 'text-green-400' : 'text-red-400'}>
                  R: {analysis.expectedValue.raise > 0 ? '+' : ''}{analysis.expectedValue.raise.toFixed(1)}
                </span>
              </div>
            </div>
          )}

          {/* Bet Sizing Rationale */}
          {analysis?.betSizingRationale && (
            <div className="bg-blue-950/20 border border-blue-900/40 rounded-lg p-2.5 text-xs text-slate-300">
              <span className="text-blue-400 font-bold text-[10px] uppercase block mb-1">💡 Bet-Größen Begründung</span>
              {analysis.betSizingRationale}
            </div>
          )}

          {/* Reasoning / Explanation */}
          <div className="text-gray-300 text-xs leading-relaxed border-t border-gray-800 pt-2.5">
            {tip.reasoning || tip.tip}
          </div>
        </div>
      )}
    </div>
  );
};
