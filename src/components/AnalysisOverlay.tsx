import React, { useEffect } from 'react';
import { DecisionAnalysis } from '../types';

interface AnalysisOverlayProps {
  analysis: DecisionAnalysis;
  onContinue: () => void;
  onUndo?: () => void;
}

export const AnalysisOverlay: React.FC<AnalysisOverlayProps> = ({ analysis, onContinue, onUndo }) => {
  // Keyboard shortcut listener: Space/Enter = continue, Esc/ArrowLeft = undo decision
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing into an input or textarea
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      
      if (e.code === 'Space' || e.key === ' ' || e.code === 'Enter' || e.key === 'Enter') {
        e.preventDefault();
        onContinue();
      } else if (e.code === 'Escape' || e.key === 'Escape' || e.code === 'ArrowLeft' || e.key === 'ArrowLeft' || e.key === 'Left') {
        e.preventDefault();
        if (onUndo) {
          onUndo();
        } else {
          onContinue();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onContinue, onUndo]);

  const getRatingStyle = (rating: string) => {
    switch (rating) {
      case 'optimal': return 'text-green-400 border-green-500/30 bg-green-500/10';
      case 'good': return 'text-green-300 border-green-400/30 bg-green-400/10';
      case 'acceptable': return 'text-yellow-400 border-yellow-500/30 bg-yellow-500/10';
      case 'suboptimal': return 'text-orange-400 border-orange-500/30 bg-orange-500/10';
      case 'mistake': return 'text-red-400 border-red-500/30 bg-red-500/10';
      case 'blunder': return 'text-red-600 border-red-700/30 bg-red-700/10';
      default: return 'text-gray-400 border-gray-500/30 bg-gray-500/10';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm !p-2">
      <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl max-w-6xl w-full overflow-hidden flex flex-col lg:flex-row max-h-[96vh]">
        
        {/* Left Side: Stats and Analysis */}
        <div className="flex-1 min-w-0 flex flex-col border-b lg:border-b-0 lg:border-r border-gray-800">
          {/* Header — compact single row */}
          <div className="!px-5 !py-3 border-b border-gray-800 flex justify-between items-center bg-gray-900">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-white">Decision Analysis</h2>
              <div className={`inline-flex !px-2.5 !py-0.5 rounded-full border text-xs font-bold uppercase tracking-wider ${getRatingStyle(analysis.rating)}`}>
                {analysis.rating} ({analysis.ratingScore}/100)
              </div>
            </div>
            <div className="text-right flex items-center gap-2">
              <span className="text-gray-400 text-[10px] uppercase">Optimal:</span>
              <span className="text-base font-bold text-white capitalize">
                {analysis.optimalAction.replace('_', ' ')}
                {analysis.optimalAmount !== undefined && analysis.optimalAmount > 0 && ` to $${analysis.optimalAmount}`}
              </span>
            </div>
          </div>

          {/* Content — compact, no scroll */}
          <div className="!px-5 !py-3 flex-1 overflow-y-auto" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            
            {/* Stats Row — 3 columns side by side */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-black/30 !px-3 !py-2 rounded-lg border border-gray-800 flex flex-col justify-center shadow-inner relative group cursor-help">
                <span className="text-gray-500 text-[10px] font-semibold uppercase tracking-wider block !mb-1">Equity (MC)</span>
                <span className="text-blue-400 font-mono text-xl font-bold">{(analysis.equity * 100).toFixed(1)}%</span>
              </div>

              <div className="bg-black/30 !px-3 !py-2 rounded-lg border border-gray-800 flex flex-col justify-center shadow-inner">
                <span className="text-gray-500 text-[10px] font-semibold uppercase tracking-wider block !mb-1">Pot Odds</span>
                <span className="text-yellow-400 font-mono text-xl font-bold">{(analysis.potOdds * 100).toFixed(1)}%</span>
              </div>

              <div className="bg-black/30 !px-3 !py-2 rounded-lg border border-gray-800 flex flex-col justify-center shadow-inner">
                <span className="text-gray-500 text-[10px] font-semibold uppercase tracking-wider block !mb-1">EV (Chips)</span>
                <div className="flex gap-1.5 text-xs font-mono flex-wrap">
                  <span className={`!p-1 px-2 py-0.5 rounded border ${analysis.expectedValue.fold >= 0 ? 'bg-green-900/30 text-green-400 border-green-800' : 'bg-red-900/30 text-red-400 border-red-800'}`}>
                    F:{analysis.expectedValue.fold > 0 ? '+' : ''}{analysis.expectedValue.fold.toFixed(1)}
                  </span>
                  <span className={`!p-1 px-2 py-0.5 rounded border ${analysis.expectedValue.call >= 0 ? 'bg-green-900/30 text-green-400 border-green-800' : 'bg-red-900/30 text-red-400 border-red-800'}`}>
                    C:{analysis.expectedValue.call > 0 ? '+' : ''}{analysis.expectedValue.call.toFixed(1)}
                  </span>
                  <span className={`!p-1 px-2 py-0.5 rounded border ${analysis.expectedValue.raise >= 0 ? 'bg-green-900/30 text-green-400 border-green-800' : 'bg-red-900/30 text-red-400 border-red-800'}`}>
                    R:{analysis.expectedValue.raise > 0 ? '+' : ''}{analysis.expectedValue.raise.toFixed(1)}
                  </span>
                </div>
              </div>
            </div>

            {/* Hand Structure & Outs — compact */}
            {analysis.handStructure && (
              <div className="bg-purple-950/20 border border-purple-800/40 rounded-lg !px-4 !py-2.5" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {/* Header row */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-purple-400 text-[10px] font-bold uppercase tracking-wider">Hand-Struktur:</span>
                    <span className="text-sm font-bold text-white">🃏 {analysis.handStructure.madeHandTitle}</span>
                  </div>
                  <span className="text-[10px] bg-purple-900/60 text-purple-200 px-2 py-0.5 rounded-full border border-purple-500/30 font-medium">
                    {analysis.handStructure.madeHandTier}
                  </span>
                </div>

                {/* Outs & Rule of 2/4 side by side */}
                <div className="grid grid-cols-2 gap-3">
                  {/* Outs breakdown */}
                  <div className="bg-black/40 rounded-md !px-2.5 !py-2 border border-purple-900/40">
                    <div className="flex justify-between items-center !mb-1.5">
                      <span className="text-[10px] text-gray-400 font-bold uppercase">Outs & Draws</span>
                      <span className="text-xs font-mono font-bold text-amber-400">
                        {analysis.handStructure.totalOuts} Outs
                      </span>
                    </div>
                    
                    {analysis.handStructure.outCategories.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        {analysis.handStructure.outCategories.map((cat, i) => (
                          <div key={i} className="flex justify-between text-[11px] text-slate-300 bg-slate-900/60 px-2 py-0.5 rounded border border-slate-800">
                            <span>{cat.name}</span>
                            <span className="font-mono text-amber-300 font-bold">+{cat.outsCount}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-500 italic">Keine Draw-Outs.</span>
                    )}
                  </div>

                  {/* Mental Math */}
                  <div className="bg-black/40 rounded-md !px-2.5 !py-2 border border-purple-900/40 flex flex-col justify-between">
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase block !mb-1">Kopfrechnen (4er/2er-Regel)</span>
                      <p className="text-[11px] text-purple-200 leading-snug font-mono">
                        {analysis.handStructure.ruleOfThumbExplanation}
                      </p>
                    </div>
                    <div className="text-[10px] text-gray-400 !mt-1.5 border-t border-purple-950/60 !pt-1 flex justify-between">
                      <span>Faustformel:</span>
                      <span className="font-bold text-purple-300 font-mono">
                        {(analysis.handStructure.ruleOfThumbEquity * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Out Cards — collapsed row */}
                {analysis.handStructure.outCards.length > 0 && (
                  <div>
                    <span className="text-[10px] text-gray-400 block !mb-1 font-semibold uppercase">Outs im Deck:</span>
                    <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto !p-1.5 bg-black/50 rounded border border-gray-800">
                      {analysis.handStructure.outCards.map((out, i) => {
                        const isRed = out.card.suit === 'hearts' || out.card.suit === 'diamonds';
                        const symbol = out.card.suit === 'hearts' ? '♥' : out.card.suit === 'diamonds' ? '♦' : out.card.suit === 'clubs' ? '♣' : '♠';
                        return (
                          <span 
                            key={i} 
                            title={`Out für: ${out.reason}`}
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0 rounded font-mono text-[11px] font-bold border cursor-help ${
                              isRed ? 'bg-red-950/60 text-red-300 border-red-800/60' : 'bg-slate-900 text-slate-200 border-slate-700'
                            }`}
                          >
                            <span>{out.card.rank}</span>
                            <span>{symbol}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Explanation — compact */}
          <div>
            <h3 className="text-gray-400 text-[10px] font-bold uppercase tracking-widest !mb-1.5 border-b border-gray-800 !pb-1">Strategische Begründung</h3>
            <p className="text-slate-300 leading-snug bg-black/20 !px-3 !py-2 rounded-lg border border-gray-800 text-xs">
              {analysis.explanation}
            </p>
          </div>

            {/* Key Factors */}
            {analysis.detailedBreakdown.length > 0 && (
              <div>
                <h3 className="text-gray-400 text-[10px] font-bold uppercase tracking-widest !mb-1.5 border-b border-gray-800 !pb-1">Key Factors</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  {analysis.detailedBreakdown.map((point, i) => (
                    <div key={i} className="flex items-start gap-2 bg-black/20 !px-3 !py-1.5 rounded border border-gray-800/50">
                      <span className="text-blue-500 font-bold text-xs">•</span>
                      <span className="text-slate-300 text-xs leading-snug">{point}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer — slim */}
          <div className="!px-5 !py-2.5 border-t border-gray-800 bg-black/20 flex gap-3">
            {onUndo && (
              <button 
                onClick={onUndo}
                className="flex-1 !py-2 !px-4 bg-gray-800 hover:bg-gray-700 text-gray-200 font-bold rounded-lg transition-all shadow border border-gray-600 flex items-center justify-center gap-2 cursor-pointer text-sm active:scale-98"
              >
                <span>↩ Decision neu treffen</span>
                <span className="!p-1 text-[10px] bg-gray-900 px-2 py-0.5 rounded border border-gray-600 text-gray-300 font-mono">
                  ESC / ←
                </span>
              </button>
            )}
            <button 
              onClick={onContinue}
              className="flex-1 !py-2 !px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg transition-all shadow-lg flex items-center justify-center gap-3 cursor-pointer text-sm active:scale-98"
            >
              <span>Weiter spielen</span>
              <span className="!p-1 text-[10px] bg-blue-900/80 px-2 py-0.5 rounded border border-blue-400/40 text-blue-200 uppercase font-mono tracking-wider">
                Space / Enter ↵
              </span>
            </button>
          </div>
        </div>

        {/* Right Side: Coach Theory */}
        <div 
          className="w-full lg:w-[380px] flex flex-col bg-gray-950/90 relative border-t lg:border-t-0 border-gray-800"
          style={{ width: '380px', minWidth: '320px', flexShrink: 0 }}
        >
          <div className="!px-5 !py-3 border-b border-gray-800 bg-gray-900 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xl">🎓</span>
              <h2 className="text-base font-bold text-blue-400 uppercase tracking-wider">Poker Coach</h2>
            </div>
            <span className="text-[10px] bg-blue-900/40 text-blue-300 px-2 py-0.5 rounded border border-blue-500/30 font-mono">
              Theorie & GTO
            </span>
          </div>
          
          <div className="!px-5 !py-4 flex-1 overflow-y-auto" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            {/* Situations-Theorie */}
            <div>
              <h3 className="text-blue-400 text-xs font-bold uppercase tracking-widest !mb-2 flex items-center gap-1.5">
                <span>📖</span>
                <span>Theorie & Einordnung</span>
              </h3>
              <div className="bg-blue-950/30 border border-blue-800/50 !p-3.5 rounded-lg shadow-inner">
                <p className="text-slate-200 text-xs leading-relaxed">
                  {analysis.coachTheory || 'Analyse der Spielsituation: Range-Advantage und mathematische Einordnung.'}
                </p>
              </div>
            </div>
            
            {/* Sizing Strategie */}
            {analysis.betSizingRationale && (
              <div>
                <h3 className="text-blue-400 text-xs font-bold uppercase tracking-widest !mb-2 flex items-center gap-1.5">
                  <span>💡</span>
                  <span>Sizing-Strategie</span>
                </h3>
                <div className="bg-slate-900/80 border border-slate-800 !p-3.5 rounded-lg shadow-inner">
                  <p className="text-slate-300 text-xs leading-relaxed">{analysis.betSizingRationale}</p>
                </div>
              </div>
            )}

            {/* Coach Tipp */}
            <div className="bg-gradient-to-br from-indigo-950/40 to-black/40 border border-indigo-800/30 !p-3.5 rounded-lg">
              <span className="text-indigo-400 text-[10px] font-bold uppercase tracking-wider block !mb-1">🎯 Coach-Tipp</span>
              <p className="text-slate-300 text-xs leading-snug">
                Nutze den Informationsvorteil deiner Position und beachte, wie die Board-Textur die gegnerische Calling-Range trifft.
              </p>
            </div>
          </div>
        </div>
        
      </div>
    </div>
  );
};
